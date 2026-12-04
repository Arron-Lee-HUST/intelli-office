import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BusinessType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ApprovalEngineService } from "../workflow/approval-engine.service";
import { PhotoWatermarkService } from "./photo-watermark.service";
@Injectable()
export class OvertimeService {
  constructor(private prisma:PrismaService,private photos:PhotoWatermarkService,private engine:ApprovalEngineService) {}
  async create(employeeId:string,body:{startAt:string;endAt:string;reason:string;project?:string;location?:string}) {
    const startAt=new Date(body.startAt),endAt=new Date(body.endAt),expectedMinutes=Math.floor((endAt.getTime()-startAt.getTime())/60000);
    if(!Number.isFinite(expectedMinutes)||expectedMinutes<=0||expectedMinutes>1440) throw new BadRequestException("加班时间范围无效，单次最多 24 小时");
    if(!body.reason.trim()) throw new BadRequestException("请填写加班事由");
    const employee=await this.prisma.employee.findUnique({where:{id:employeeId}});
    if(!employee) throw new NotFoundException("员工不存在");
    const overlap=await this.prisma.overtimeApplication.findFirst({where:{employeeId,status:{in:["PENDING","APPROVED","REVIEW_REQUIRED"]},startAt:{lt:endAt},endAt:{gt:startAt}}});
    if(overlap) throw new BadRequestException("该时间段与已有加班申请重叠");
    return this.prisma.$transaction(async tx=>{
      const application=await tx.overtimeApplication.create({data:{employeeId,startAt,endAt,expectedMinutes,reason:body.reason,project:body.project,location:body.location}});
      await this.engine.start(tx,employee.organizationId,employeeId,BusinessType.OVERTIME,application.id);
      return application;
    });
  }
  listMine(employeeId:string) { return this.prisma.overtimeApplication.findMany({where:{employeeId},include:{punches:{select:{id:true,type:true,serverAt:true,latitude:true,longitude:true,accuracyMeters:true}}},orderBy:{createdAt:"desc"},take:100}); }
  async listManaged(actorId:string,orgId:string) {
    const actor=await this.prisma.employee.findUnique({where:{id:actorId},include:{roles:{include:{role:true}}}});
    if(!actor) throw new ForbiddenException();
    const admin=actor.roles.some(x=>["ADMIN","HR"].includes(x.role.name));
    const where=admin?{employee:{is:{organizationId:orgId}}}:{employee:{is:{organizationId:orgId,managerId:actorId}}};
    return this.prisma.overtimeApplication.findMany({where,include:{employee:{include:{department:true}},punches:true},orderBy:{createdAt:"desc"},take:500});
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
      return tx.overtimeApplication.update({where:{id},data:{status:"WITHDRAWN"}});
    });
  }
  async punch(id:string,employeeId:string,type:"CHECK_IN"|"CHECK_OUT",geo:{latitude:number;longitude:number;accuracyMeters:number;deviceInfo?:string},file:Express.Multer.File) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id},include:{punches:true}});
    if(!item||item.employeeId!==employeeId) throw new NotFoundException("加班申请不存在");
    if(item.status!=="APPROVED") throw new BadRequestException("只有审批通过的申请可以签到/签退");
    if(!Number.isFinite(geo.latitude)||Math.abs(geo.latitude)>90||!Number.isFinite(geo.longitude)||Math.abs(geo.longitude)>180) throw new BadRequestException("定位坐标无效");
    if(!Number.isFinite(geo.accuracyMeters)||geo.accuracyMeters>100) throw new BadRequestException("定位精度不足，请重新定位");
    if(item.punches.some(p=>p.type===type)) throw new BadRequestException("该申请已完成此项打卡");
    const now=new Date();
    if(type==="CHECK_IN"&&(now.getTime()<item.startAt.getTime()-30*60000||now.getTime()>item.endAt.getTime())) throw new BadRequestException("当前时间不在允许签到范围");
    const checkIn=item.punches.find(p=>p.type==="CHECK_IN");
    if(type==="CHECK_OUT"&&!checkIn) throw new BadRequestException("请先完成开始签到");
    if(type==="CHECK_OUT"&&now.getTime()<=checkIn!.serverAt.getTime()) throw new BadRequestException("签退时间必须晚于签到时间");
    const saved=await this.photos.save(file,{employeeId,overtimeId:id,type,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,serverAt:now});
    if(type==="CHECK_IN") return this.prisma.attendancePunch.create({data:{overtimeId:id,employeeId,type,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,deviceInfo:geo.deviceInfo,...saved}});
    const clippedStart=Math.max(checkIn!.serverAt.getTime(),item.startAt.getTime()),clippedEnd=Math.min(now.getTime(),item.endAt.getTime());
    const actualMinutes=Math.min(item.expectedMinutes,Math.max(0,Math.floor((clippedEnd-clippedStart)/60000)));
    return this.prisma.$transaction(async tx=>{
      const punch=await tx.attendancePunch.create({data:{overtimeId:id,employeeId,type,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,deviceInfo:geo.deviceInfo,...saved}});
      await tx.overtimeApplication.update({where:{id},data:{status:actualMinutes>0?"COMPLETED":"REVIEW_REQUIRED",actualMinutes,creditedMinutes:actualMinutes}});
      if(actualMinutes>0) {
        const lot=await tx.compTimeLot.create({data:{employeeId,sourceOvertimeId:id,totalMinutes:actualMinutes}});
        await tx.compTimeLedger.create({data:{employeeId,lotId:lot.id,overtimeId:id,type:"CREDIT",minutes:actualMinutes,note:"加班签退核算入账"}});
      }
      return punch;
    });
  }
  async getWatermarkedPhoto(overtimeId:string,punchId:string,actorId:string) {
    const punch=await this.prisma.attendancePunch.findFirst({where:{id:punchId,overtimeId},include:{overtime:{include:{employee:true}}}});
    if(!punch) throw new NotFoundException("照片记录不存在");
    const actor=await this.prisma.employee.findUnique({where:{id:actorId},include:{roles:{include:{role:true}}}});
    const admin=actor?.roles.some(x=>["ADMIN","HR"].includes(x.role.name));
    const owner=punch.employeeId===actorId,manager=punch.overtime.employee.managerId===actorId;
    if(!owner&&!manager&&!admin) throw new ForbiddenException("无权查看此考勤照片");
    return this.photos.read(punch.watermarkedPhotoKey);
  }
}
