import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BusinessType, OvertimeDayType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ApprovalEngineService } from "../workflow/approval-engine.service";
import { PhotoWatermarkService } from "./photo-watermark.service";
import { calculateOvertimeMinutes, isWithinGeofence } from "./calculation";

function dateKeyInTimeZone(date:Date,timeZone:string):string {
  const parts=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return values.year+"-"+values.month+"-"+values.day;
}
@Injectable()
export class OvertimeService {
  constructor(private prisma:PrismaService,private photos:PhotoWatermarkService,private engine:ApprovalEngineService) {}
  async create(employeeId:string,body:{startAt:string;endAt:string;reason:string;project?:string;location?:string}) {
    const startAt=new Date(body.startAt),endAt=new Date(body.endAt),expectedMinutes=Math.floor((endAt.getTime()-startAt.getTime())/60000);
    if(!Number.isFinite(expectedMinutes)||expectedMinutes<=0||expectedMinutes>1440) throw new BadRequestException("加班时间范围无效，单次最多 24 小时");
    if(!body.reason.trim()) throw new BadRequestException("请填写加班事由");
    const employee=await this.prisma.employee.findUnique({where:{id:employeeId},include:{organization:{select:{timeZone:true}}}});
    if(!employee) throw new NotFoundException("员工不存在");
    const timeZone=employee.organization.timeZone||"Asia/Shanghai";
    let startDateKey:string,endDateKey:string;
    try { startDateKey=dateKeyInTimeZone(startAt,timeZone); endDateKey=dateKeyInTimeZone(endAt,timeZone); }
    catch { throw new BadRequestException("组织时区配置无效"); }
    if(startDateKey!==endDateKey) throw new BadRequestException("V1 暂不支持跨自然日加班，请按日期拆分申请");
    const date=new Date(startDateKey+"T00:00:00.000Z");
    const calendarDay=await this.prisma.workCalendarDay.findUnique({where:{organizationId_date:{organizationId:employee.organizationId,date}}});
    const weekday=new Date(startDateKey+"T00:00:00.000Z").getUTCDay();
    const dayType=calendarDay?.dayType||((weekday===0||weekday===6)?"REST_DAY":"WORKDAY");
    const overlap=await this.prisma.overtimeApplication.findFirst({where:{employeeId,status:{in:["PENDING","APPROVED","REVIEW_REQUIRED"]},startAt:{lt:endAt},endAt:{gt:startAt}}});
    if(overlap) throw new BadRequestException("该时间段与已有加班申请重叠");
    return this.prisma.$transaction(async tx=>{
      const application=await tx.overtimeApplication.create({data:{employeeId,startAt,endAt,expectedMinutes,dayType,reason:body.reason,project:body.project,location:body.location}});
      await this.engine.start(tx,employee.organizationId,employeeId,BusinessType.OVERTIME,application.id);
      await tx.auditLog.create({data:{actorId:employeeId,action:"OVERTIME_SUBMITTED",entityType:"OvertimeApplication",entityId:application.id,detail:{startAt,endAt,expectedMinutes,dayType:application.dayType}}});
      return application;
    });
  }
  listMine(employeeId:string) { return this.prisma.overtimeApplication.findMany({where:{employeeId},include:{punches:{select:{id:true,type:true,serverAt:true,latitude:true,longitude:true,accuracyMeters:true}}},orderBy:{createdAt:"desc"},take:100}); }
  async listManaged(actorId:string,orgId:string) {
    const actor=await this.prisma.employee.findUnique({where:{id:actorId},include:{roles:{include:{role:true}}}});
    if(!actor) throw new ForbiddenException();
    const admin=actor.roles.some(x=>["ADMIN","HR"].includes(x.role.name));
    const where=admin
      ? { employee: { is: { organizationId: orgId } } }
      : { employee: { is: { organizationId: orgId, OR: [
          { managerId: actorId },
          { department: { is: { managerEmployeeId: actorId } } }
        ] } } };
    return this.prisma.overtimeApplication.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true, employeeNo: true, department: { select: { id: true, name: true } } } },
        punches: { select: { id: true, type: true, serverAt: true, latitude: true, longitude: true, accuracyMeters: true } }
      },
      orderBy: { createdAt: "desc" }, take: 500
    });
  }
  async approve(id:string,actorId:string) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id}});
    if(!item) throw new NotFoundException("加班申请不存在");
    if(item.status!=="PENDING") throw new BadRequestException("当前申请状态不能审批");
    return this.engine.actForBusiness(BusinessType.OVERTIME,id,undefined,actorId,"APPROVE","");
  }
  async reject(id:string,actorId:string,comment:string) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id}});
    if(!item) throw new NotFoundException("加班申请不存在");
    if(item.status!=="PENDING") throw new BadRequestException("当前申请状态不能审批");
    return this.engine.actForBusiness(BusinessType.OVERTIME,id,undefined,actorId,"REJECT",comment);
  }
  async withdraw(id:string,employeeId:string) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id}});
    if(!item||item.employeeId!==employeeId) throw new NotFoundException("加班申请不存在");
    if(item.status!=="PENDING") throw new BadRequestException("只有审批中的申请可以撤回");
    return this.prisma.$transaction(async tx=>{
      await this.engine.withdraw(tx,BusinessType.OVERTIME,id);
      const current=await tx.overtimeApplication.findUnique({where:{id}});
      if(!current||current.employeeId!==employeeId) throw new NotFoundException("加班申请不存在");
      if(current.status!=="PENDING") throw new BadRequestException("申请已被审批，不能撤回");
      await tx.auditLog.create({data:{actorId:employeeId,action:"OVERTIME_WITHDRAWN",entityType:"OvertimeApplication",entityId:id}});
      return tx.overtimeApplication.update({where:{id},data:{status:"WITHDRAWN"}});
    });
  }
  async punch(id:string,employeeId:string,type:"CHECK_IN"|"CHECK_OUT",geo:{latitude:number;longitude:number;accuracyMeters:number;deviceInfo?:string},file:Express.Multer.File) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id},include:{punches:true,employee:true}});
    if(!item||item.employeeId!==employeeId) throw new NotFoundException("加班申请不存在");
    if(item.status!=="APPROVED") throw new BadRequestException("只有审批通过的申请可以签到/签退");
    if(!Number.isFinite(geo.latitude)||Math.abs(geo.latitude)>90||!Number.isFinite(geo.longitude)||Math.abs(geo.longitude)>180) throw new BadRequestException("定位坐标无效");
    const policy=await this.prisma.attendancePolicy.findUnique({where:{organizationId:item.employee.organizationId}});
    const minAccuracy=policy?.minAccuracyMeters??100;
    if(!Number.isFinite(geo.accuracyMeters)||geo.accuracyMeters>minAccuracy) throw new BadRequestException("定位精度不足，请重新定位");
    if(policy?.geofenceEnabled) {
      if(policy.geofenceLatitude===null||policy.geofenceLongitude===null||policy.geofenceRadiusMeters===null||!isWithinGeofence(geo.latitude,geo.longitude,policy.geofenceLatitude,policy.geofenceLongitude,policy.geofenceRadiusMeters)) throw new BadRequestException("当前位置不在允许的加班考勤范围内");
    }
    if(item.punches.some(p=>p.type===type)) throw new BadRequestException("该申请已完成此项打卡");
    const now=new Date();
    const earlyMinutes=policy?.earlyCheckInMinutes??30;
    if(type==="CHECK_IN"&&(now.getTime()<item.startAt.getTime()-earlyMinutes*60000||now.getTime()>item.endAt.getTime())) throw new BadRequestException("当前时间不在允许签到范围");
    const checkIn=item.punches.find(p=>p.type==="CHECK_IN");
    if(type==="CHECK_OUT"&&!checkIn) throw new BadRequestException("请先完成开始签到");
    if(type==="CHECK_OUT"&&now.getTime()<=checkIn!.serverAt.getTime()) throw new BadRequestException("签退时间必须晚于签到时间");
    const saved=await this.photos.save(file,{employeeId,overtimeId:id,type,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,serverAt:now});
    if(type==="CHECK_IN") return this.prisma.$transaction(async tx=>{
      const punch=await tx.attendancePunch.create({data:{overtimeId:id,employeeId,type,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,deviceInfo:geo.deviceInfo,...saved}});
      await tx.auditLog.create({data:{actorId:employeeId,action:"OVERTIME_CHECK_IN",entityType:"OvertimeApplication",entityId:id,detail:{punchId:punch.id,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters}}});
      return punch;
    });
    const multiplier= item.dayType==="HOLIDAY"?(policy?.holidayMultiplier??2):item.dayType==="REST_DAY"?(policy?.restDayMultiplier??1.5):(policy?.workdayMultiplier??1);
    const result=calculateOvertimeMinutes({
      checkInAt:checkIn!.serverAt,checkOutAt:now,approvedStartAt:item.startAt,approvedEndAt:item.endAt,
      expectedMinutes:item.expectedMinutes,breakDeductionMinutes:policy?.breakDeductionMinutes??0,
      roundingUnitMinutes:policy?.roundingUnitMinutes??1,multiplier
    });
    return this.prisma.$transaction(async tx=>{
      const punch=await tx.attendancePunch.create({data:{overtimeId:id,employeeId,type,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,deviceInfo:geo.deviceInfo,...saved}});
      await tx.auditLog.create({data:{actorId:employeeId,action:"OVERTIME_CHECK_OUT",entityType:"OvertimeApplication",entityId:id,detail:{punchId:punch.id,serverAt:now,rawMinutes:result.rawMinutes,actualMinutes:result.actualMinutes,creditedMinutes:result.creditedMinutes,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters}}});
      await tx.overtimeApplication.update({where:{id},data:{status:result.creditedMinutes>0?"COMPLETED":"REVIEW_REQUIRED",rawMinutes:result.rawMinutes,actualMinutes:result.actualMinutes,creditedMinutes:result.creditedMinutes}});
      if(result.creditedMinutes>0) {
        const expiresAt=policy?.compTimeValidityDays?new Date(now.getTime()+policy.compTimeValidityDays*86400000):null;
        const lot=await tx.compTimeLot.create({data:{employeeId,sourceOvertimeId:id,totalMinutes:result.creditedMinutes,expiresAt}});
        await tx.compTimeLedger.create({data:{employeeId,lotId:lot.id,overtimeId:id,type:"CREDIT",minutes:result.creditedMinutes,note:"加班签退核算入账；原始分钟 "+result.rawMinutes+"，扣休后 "+result.actualMinutes}});
      }
      return punch;
    });
  }
  async getWatermarkedPhoto(overtimeId:string,punchId:string,actorId:string) {
    const punch=await this.prisma.attendancePunch.findFirst({where:{id:punchId,overtimeId},include:{overtime:{include:{employee:{include:{department:true}}}}}});
    if(!punch) throw new NotFoundException("照片记录不存在");
    const actor=await this.prisma.employee.findUnique({where:{id:actorId},include:{roles:{include:{role:true}}}});
    const admin=actor?.roles.some(x=>["ADMIN","HR"].includes(x.role.name));
    const owner=punch.employeeId===actorId;
    const manager=punch.overtime.employee.managerId===actorId;
    const departmentManager=punch.overtime.employee.department.managerEmployeeId===actorId;
    if(!owner&&!manager&&!departmentManager&&!admin) throw new ForbiddenException("无权查看此考勤照片");
    const image=await this.photos.read(punch.watermarkedPhotoKey);
    await this.prisma.auditLog.create({data:{actorId,action:"ATTENDANCE_PHOTO_VIEWED",entityType:"AttendancePunch",entityId:punch.id,detail:{overtimeId,punchId}}});
    return image;
  }
}
