import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BusinessType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ApprovalEngineService } from "../workflow/approval-engine.service";
@Injectable()
export class LeaveService {
  constructor(private prisma:PrismaService,private engine:ApprovalEngineService) {}
  async create(employeeId:string,body:{leaveType:"ANNUAL"|"SICK"|"PERSONAL"|"COMP_TIME";startAt:string;endAt:string;reason:string}) {
    const startAt=new Date(body.startAt),endAt=new Date(body.endAt),requestedMinutes=Math.floor((endAt.getTime()-startAt.getTime())/60000);
    if(!Number.isFinite(requestedMinutes)||requestedMinutes<=0) throw new BadRequestException("请假时间范围无效");
    const employee=await this.prisma.employee.findUnique({where:{id:employeeId}});
    if(!employee) throw new NotFoundException("员工不存在");
    return this.prisma.$transaction(async tx=>{
      const leave=await tx.leaveApplication.create({data:{employeeId,leaveType:body.leaveType,startAt,endAt,requestedMinutes,reason:body.reason}});
      if(body.leaveType==="COMP_TIME") {
        const sql='SELECT "id","totalMinutes","reservedMinutes","consumedMinutes" FROM "CompTimeLot" WHERE "employeeId"=$1 AND ("expiresAt" IS NULL OR "expiresAt">NOW()) AND "totalMinutes">"reservedMinutes"+"consumedMinutes" ORDER BY "expiresAt" ASC NULLS LAST,"createdAt" ASC FOR UPDATE';
        const lots=await tx.$queryRawUnsafe<Array<{id:string;totalMinutes:number;reservedMinutes:number;consumedMinutes:number}>>(sql,employeeId);
        let remaining=requestedMinutes;
        for(const lot of lots) {
          const free=lot.totalMinutes-lot.reservedMinutes-lot.consumedMinutes,take=Math.min(free,remaining);
          if(take<=0) continue;
          await tx.compTimeLot.update({where:{id:lot.id},data:{reservedMinutes:{increment:take}}});
          await tx.compTimeAllocation.create({data:{leaveId:leave.id,lotId:lot.id,minutes:take}});
          await tx.compTimeLedger.create({data:{employeeId,lotId:lot.id,leaveId:leave.id,type:"RESERVE",minutes:take,note:"调休申请冻结额度"}});
          remaining-=take; if(remaining===0) break;
        }
        if(remaining>0) throw new BadRequestException("加班调休额度不足，可用额度不足");
      }
      await this.engine.start(tx,employee.organizationId,employeeId,BusinessType.LEAVE,leave.id);
      await tx.auditLog.create({data:{actorId:employeeId,action:"LEAVE_SUBMITTED",entityType:"LeaveApplication",entityId:leave.id,detail:{leaveType:body.leaveType,requestedMinutes}}});
      return leave;
    });
  }
  listMine(employeeId:string) { return this.prisma.leaveApplication.findMany({where:{employeeId},include:{allocations:true},orderBy:{createdAt:"desc"},take:100}); }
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
    return this.prisma.leaveApplication.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true, employeeNo: true, department: { select: { id: true, name: true } } } },
        allocations: true
      },
      orderBy: { createdAt: "desc" }, take: 500
    });
  }
  balance(employeeId:string) {
    return this.prisma.compTimeLot.aggregate({where:{employeeId,OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},_sum:{totalMinutes:true,reservedMinutes:true,consumedMinutes:true}}).then(r=>{
      const totalMinutes=r._sum.totalMinutes||0,reservedMinutes=r._sum.reservedMinutes||0,consumedMinutes=r._sum.consumedMinutes||0;
      return {totalMinutes,reservedMinutes,consumedMinutes,availableMinutes:totalMinutes-reservedMinutes-consumedMinutes};
    });
  }
  ledger(employeeId:string) { return this.prisma.compTimeLedger.findMany({where:{employeeId},orderBy:{createdAt:"desc"},take:200}); }
  async managedLedger(actorId:string,orgId:string) {
    const actor=await this.prisma.employee.findUnique({where:{id:actorId},include:{roles:{include:{role:true}}}});
    if(!actor) throw new ForbiddenException();
    const admin=actor.roles.some(x=>["ADMIN","HR"].includes(x.role.name));
    const people=await this.prisma.employee.findMany({
      where: admin ? { organizationId: orgId } : { organizationId: orgId, OR: [
        { managerId: actorId },
        { department: { is: { managerEmployeeId: actorId } } }
      ] },
      select: { id: true, name: true, employeeNo: true }
    });
    const ids=people.map(p=>p.id);
    if(!ids.length) return [];
    const records=await this.prisma.compTimeLedger.findMany({where:{employeeId:{in:ids}},orderBy:{createdAt:"desc"},take:1000});
    const byId=new Map(people.map(p=>[p.id,p]));
    return records.map(record=>({...record,employee:byId.get(record.employeeId)}));
  }
  decide(id:string,actorId:string,decision:"APPROVE"|"REJECT",comment:string) { return this.engine.actForBusiness(BusinessType.LEAVE,id,undefined,actorId,decision,comment); }
  async withdraw(id:string,employeeId:string) {
    const leave=await this.prisma.leaveApplication.findUnique({where:{id}});
    if(!leave||leave.employeeId!==employeeId) throw new NotFoundException("请假申请不存在");
    if(leave.status!=="PENDING") throw new BadRequestException("只有审批中的申请可以撤回");
    return this.prisma.$transaction(async tx=>{
      await this.engine.withdraw(tx,BusinessType.LEAVE,id);
      const current=await tx.leaveApplication.findUnique({where:{id}});
      if(!current||current.employeeId!==employeeId) throw new NotFoundException("请假申请不存在");
      if(current.status!=="PENDING") throw new BadRequestException("申请已被审批，不能撤回");
      const allocations=await tx.compTimeAllocation.findMany({where:{leaveId:id,status:"RESERVED"},include:{lot:true}});
      for(const a of allocations) {
        await tx.compTimeLot.update({where:{id:a.lotId},data:{reservedMinutes:{decrement:a.minutes}}});
        await tx.compTimeAllocation.update({where:{id:a.id},data:{status:"RELEASED"}});
        await tx.compTimeLedger.create({data:{employeeId,lotId:a.lotId,leaveId:id,type:"RELEASE",minutes:a.minutes,note:"员工撤回调休申请，释放冻结额度"}});
      }
      await tx.auditLog.create({data:{actorId:employeeId,action:"LEAVE_WITHDRAWN",entityType:"LeaveApplication",entityId:id,detail:{releasedAllocationCount:allocations.length}}});
      return tx.leaveApplication.update({where:{id},data:{status:"WITHDRAWN"}});
    });
  }
}
