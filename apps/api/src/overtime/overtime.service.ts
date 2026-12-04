import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { PhotoWatermarkService } from "./photo-watermark.service";
@Injectable()
export class OvertimeService {
  constructor(private prisma:PrismaService,private photos:PhotoWatermarkService) {}
  async create(employeeId:string,body:{startAt:string;endAt:string;reason:string;project?:string;location?:string}) {
    const startAt=new Date(body.startAt),endAt=new Date(body.endAt),expectedMinutes=Math.floor((endAt.getTime()-startAt.getTime())/60000);
    if(!Number.isFinite(expectedMinutes)||expectedMinutes<=0||expectedMinutes>1440) throw new BadRequestException("加班时间范围无效，单次最多 24 小时");
    if(!body.reason.trim()) throw new BadRequestException("请填写加班事由");
    const overlap=await this.prisma.overtimeApplication.findFirst({where:{employeeId,status:{in:["PENDING","APPROVED","REVIEW_REQUIRED"]},startAt:{lt:endAt},endAt:{gt:startAt}}});
    if(overlap) throw new BadRequestException("该时间段与已有加班申请重叠");
    return this.prisma.overtimeApplication.create({data:{employeeId,startAt,endAt,expectedMinutes,reason:body.reason,project:body.project,location:body.location}});
  }
  listMine(employeeId:string) { return this.prisma.overtimeApplication.findMany({where:{employeeId},include:{punches:{select:{id:true,type:true,serverAt:true,latitude:true,longitude:true,accuracyMeters:true}}},orderBy:{createdAt:"desc"},take:100}); }
  async approve(id:string,actorId:string) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id},include:{employee:true}});
    if(!item) throw new NotFoundException("加班申请不存在");
    if(item.status!=="PENDING") throw new BadRequestException("当前申请状态不能审批");
    await this.assertApprover(item.employeeId,item.employee.managerId,actorId);
    return this.prisma.overtimeApplication.update({where:{id},data:{status:"APPROVED"}});
  }
  async punch(id:string,employeeId:string,type:"CHECK_IN"|"CHECK_OUT",geo:{latitude:number;longitude:number;accuracyMeters:number;deviceInfo?:string},file:Express.Multer.File) {
    const item=await this.prisma.overtimeApplication.findUnique({where:{id},include:{punches:true}});
    if(!item||item.employeeId!==employeeId) throw new NotFoundException("加班申请不存在");
    if(item.status!=="APPROVED") throw new BadRequestException("只有审批通过的申请可以签到/签退");
    if(!Number.isFinite(geo.latitude)||Math.abs(geo.latitude)>90||!Number.isFinite(geo.longitude)||Math.abs(geo.longitude)>180) throw new BadRequestException("定位坐标无效");
    if(geo.accuracyMeters>100) throw new BadRequestException("定位精度不足，请重新定位");
    if(item.punches.some(p=>p.type===type)) throw new BadRequestException("该申请已完成此项打卡");
    const now=new Date();
    if(type==="CHECK_IN"&&now.getTime()<item.startAt.getTime()-30*60000) throw new BadRequestException("尚未到允许签到时间");
    const checkIn=item.punches.find(p=>p.type==="CHECK_IN");
    if(type==="CHECK_OUT"&&!checkIn) throw new BadRequestException("请先完成开始签到");
    if(type==="CHECK_OUT"&&now.getTime()<=checkIn!.serverAt.getTime()) throw new BadRequestException("签退时间必须晚于签到时间");
    const saved=await this.photos.save(file,{employeeId,overtimeId:id,type,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,serverAt:now});
    if(type==="CHECK_IN") return this.prisma.attendancePunch.create({data:{overtimeId:id,employeeId,type,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,deviceInfo:geo.deviceInfo,...saved}});
    const actualMinutes=Math.min(Math.floor((now.getTime()-checkIn!.serverAt.getTime())/60000),item.expectedMinutes);
    return this.prisma.$transaction(async tx=>{
      const punch=await tx.attendancePunch.create({data:{overtimeId:id,employeeId,type,serverAt:now,latitude:geo.latitude,longitude:geo.longitude,accuracyMeters:geo.accuracyMeters,deviceInfo:geo.deviceInfo,...saved}});
      await tx.overtimeApplication.update({where:{id},data:{status:"COMPLETED",actualMinutes,creditedMinutes:actualMinutes}});
      if(actualMinutes>0) await tx.compTimeLot.create({data:{employeeId,sourceOvertimeId:id,totalMinutes:actualMinutes}});
      return punch;
    });
  }
  private async assertApprover(ownerId:string,managerId:string|null,actorId:string) {
    if(ownerId===actorId) throw new ForbiddenException("不能审批自己的申请");
    const actor=await this.prisma.employee.findUnique({where:{id:actorId},include:{roles:{include:{role:true}}}});
    const admin=actor?.roles.some(x=>["ADMIN","HR"].includes(x.role.name));
    if(!admin&&managerId!==actorId) throw new ForbiddenException("无权审批此申请");
  }
}
