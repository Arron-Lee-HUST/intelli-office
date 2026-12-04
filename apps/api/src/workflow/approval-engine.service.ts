import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BusinessType, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
type WorkflowNode={key:string;name:string;approverType:"DIRECT_MANAGER"|"DEPARTMENT_MANAGER"|"EMPLOYEE"|"ROLE";approverValue?:string;mode?:string};
@Injectable()
export class ApprovalEngineService {
  constructor(private prisma:PrismaService) {}
  async start(tx:Prisma.TransactionClient,organizationId:string,employeeId:string,businessType:BusinessType,businessId:string) {
    const definition=await tx.workflowDefinition.findFirst({where:{organizationId,businessType,enabled:true},orderBy:{version:"desc"}});
    const nodes=(definition?.nodes as unknown as WorkflowNode[]|undefined)||[{key:"manager",name:"直属主管",approverType:"DIRECT_MANAGER",mode:"SERIAL"}];
    if(!nodes.length) throw new BadRequestException("审批流程没有审批节点");
    const instance=await tx.workflowInstance.create({data:{businessType,businessId,definitionId:definition?.id,definitionVersion:definition?.version,snapshot:nodes as unknown as Prisma.InputJsonValue,currentNodeIndex:0}});
    const assigneeId=await this.resolveApprover(tx,organizationId,employeeId,nodes[0]);
    await tx.approvalTask.create({data:{instanceId:instance.id,nodeKey:nodes[0].key,nodeName:nodes[0].name,assigneeId}});
    return instance;
  }
  async listMyTasks(employeeId:string) {
    const tasks=await this.prisma.approvalTask.findMany({where:{assigneeId:employeeId,status:"PENDING",instance:{status:"PENDING"}},include:{instance:true},orderBy:{createdAt:"asc"}});
    return Promise.all(tasks.map(async task=>{
      const application=task.instance.businessType==="OVERTIME"
        ? await this.prisma.overtimeApplication.findUnique({where:{id:task.instance.businessId},include:{employee:{include:{department:true}}}})
        : await this.prisma.leaveApplication.findUnique({where:{id:task.instance.businessId},include:{employee:{include:{department:true}}}});
      return {...task,application};
    }));
  }
  async actForBusiness(type:BusinessType,businessId:string,taskId:string|undefined,actorId:string,decision:"APPROVE"|"REJECT",comment:string) {
    const instance=await this.prisma.workflowInstance.findFirst({where:{businessType:type,businessId,status:"PENDING"},include:{tasks:{where:{status:"PENDING"}}}});
    if(!instance) throw new NotFoundException("未找到待审批流程");
    const task=taskId?instance.tasks.find(x=>x.id===taskId):instance.tasks.find(x=>x.assigneeId===actorId);
    if(!task) throw new ForbiddenException("当前账号没有此申请的待办审批任务");
    return this.actTask(task.id,actorId,decision,comment);
  }
  async actTask(taskId:string,actorId:string,decision:"APPROVE"|"REJECT",comment:string) {
    if(decision==="REJECT"&&!comment.trim()) throw new BadRequestException("驳回时必须填写原因");
    return this.prisma.$transaction(async tx=>{
      const initial=await tx.approvalTask.findUnique({where:{id:taskId},include:{instance:true}});
      if(!initial) throw new NotFoundException("审批任务不存在");
      await tx.$queryRawUnsafe('SELECT "id" FROM "WorkflowInstance" WHERE "id" = $1 FOR UPDATE',initial.instanceId);
      const task=await tx.approvalTask.findUnique({where:{id:taskId},include:{instance:true}});
      if(!task||task.status!=="PENDING"||task.instance.status!=="PENDING") throw new BadRequestException("该审批任务已处理");
      if(task.assigneeId!==actorId) throw new ForbiddenException("只有当前审批人可以处理该任务");
      const nodes=task.instance.snapshot as unknown as WorkflowNode[],nextIndex=task.instance.currentNodeIndex+1;
      await tx.approvalTask.update({where:{id:taskId},data:{status:decision==="APPROVE"?"APPROVED":"REJECTED",comment,actedAt:new Date()}});
      if(decision==="REJECT") {
        await tx.workflowInstance.update({where:{id:task.instanceId},data:{status:"REJECTED",completedAt:new Date()}});
        await this.updateBusinessStatus(tx,task.instance.businessType,task.instance.businessId,"REJECTED",comment);
        if(task.instance.businessType==="LEAVE") await this.releaseLeaveAllocations(tx,task.instance.businessId);
      } else if(nextIndex<nodes.length) {
        const applicantId=await this.getApplicantId(tx,task.instance.businessType,task.instance.businessId);
        const employee=await tx.employee.findUnique({where:{id:applicantId}});
        if(!employee) throw new NotFoundException("申请员工不存在");
        const assigneeId=await this.resolveApprover(tx,employee.organizationId,applicantId,nodes[nextIndex]);
        await tx.approvalTask.create({data:{instanceId:task.instanceId,nodeKey:nodes[nextIndex].key,nodeName:nodes[nextIndex].name,assigneeId}});
        await tx.workflowInstance.update({where:{id:task.instanceId},data:{currentNodeIndex:nextIndex}});
      } else {
        await tx.workflowInstance.update({where:{id:task.instanceId},data:{status:"APPROVED",completedAt:new Date()}});
        await this.updateBusinessStatus(tx,task.instance.businessType,task.instance.businessId,"APPROVED",comment);
        if(task.instance.businessType==="LEAVE") await this.consumeLeaveAllocations(tx,task.instance.businessId);
      }
      await tx.auditLog.create({data:{actorId,action:"WORKFLOW_"+decision,entityType:task.instance.businessType,entityId:task.instance.businessId,detail:{taskId,comment}}});
      return {success:true,decision,nextNodeIndex:decision==="APPROVE"&&nextIndex<nodes.length?nextIndex:null};
    });
  }
  async withdraw(tx:Prisma.TransactionClient,type:BusinessType,businessId:string) {
    const instance=await tx.workflowInstance.findFirst({where:{businessType:type,businessId,status:"PENDING"}});
    if(!instance) return;
    await tx.approvalTask.updateMany({where:{instanceId:instance.id,status:"PENDING"},data:{status:"CANCELLED"}});
    await tx.workflowInstance.update({where:{id:instance.id},data:{status:"WITHDRAWN",completedAt:new Date()}});
  }
  private async resolveApprover(tx:Prisma.TransactionClient,orgId:string,employeeId:string,node:WorkflowNode) {
    const applicant=await tx.employee.findUnique({where:{id:employeeId},include:{department:true}});
    if(!applicant) throw new NotFoundException("申请员工不存在");
    let assigneeId:string|null|undefined;
    if(node.approverType==="DIRECT_MANAGER") assigneeId=applicant.managerId;
    if(node.approverType==="DEPARTMENT_MANAGER") assigneeId=applicant.department.managerEmployeeId;
    if(node.approverType==="EMPLOYEE") assigneeId=node.approverValue;
    if(node.approverType==="ROLE"&&node.approverValue) {
      const holder=await tx.employee.findFirst({where:{organizationId:orgId,status:"ACTIVE",id:{not:employeeId},roles:{some:{role:{name:node.approverValue}}}},orderBy:{createdAt:"asc"},select:{id:true}});
      assigneeId=holder?.id;
    }
    if(!assigneeId||assigneeId===employeeId) throw new BadRequestException("审批节点 "+node.name+" 未配置有效审批人");
    const assignee=await tx.employee.findFirst({where:{id:assigneeId,organizationId:orgId,status:"ACTIVE"},select:{id:true}});
    if(!assignee) throw new BadRequestException("审批节点 "+node.name+" 的审批人不存在或已停用");
    return assignee.id;
  }
  private async getApplicantId(tx:Prisma.TransactionClient,type:BusinessType,id:string) {
    if(type==="OVERTIME") { const row=await tx.overtimeApplication.findUnique({where:{id},select:{employeeId:true}}); if(!row) throw new NotFoundException("加班申请不存在"); return row.employeeId; }
    const row=await tx.leaveApplication.findUnique({where:{id},select:{employeeId:true}}); if(!row) throw new NotFoundException("请假申请不存在"); return row.employeeId;
  }
  private async updateBusinessStatus(tx:Prisma.TransactionClient,type:BusinessType,id:string,status:"APPROVED"|"REJECTED",comment:string) {
    if(type==="OVERTIME") await tx.overtimeApplication.update({where:{id},data:{status,approvalComment:comment}});
    else await tx.leaveApplication.update({where:{id},data:{status,decisionComment:comment}});
  }
  private async releaseLeaveAllocations(tx:Prisma.TransactionClient,leaveId:string) {
    const allocations=await tx.compTimeAllocation.findMany({where:{leaveId,status:"RESERVED"},include:{lot:true}});
    for(const a of allocations) {
      await tx.compTimeLot.update({where:{id:a.lotId},data:{reservedMinutes:{decrement:a.minutes}}});
      await tx.compTimeAllocation.update({where:{id:a.id},data:{status:"RELEASED"}});
      await tx.compTimeLedger.create({data:{employeeId:a.lot.employeeId,lotId:a.lotId,leaveId,type:"RELEASE",minutes:a.minutes,note:"请假被驳回，释放冻结额度"}});
    }
  }
  private async consumeLeaveAllocations(tx:Prisma.TransactionClient,leaveId:string) {
    const allocations=await tx.compTimeAllocation.findMany({where:{leaveId,status:"RESERVED"},include:{lot:true}});
    for(const a of allocations) {
      await tx.compTimeLot.update({where:{id:a.lotId},data:{reservedMinutes:{decrement:a.minutes},consumedMinutes:{increment:a.minutes}}});
      await tx.compTimeAllocation.update({where:{id:a.id},data:{status:"CONSUMED"}});
      await tx.compTimeLedger.create({data:{employeeId:a.lot.employeeId,lotId:a.lotId,leaveId,type:"DEBIT",minutes:a.minutes,note:"调休审批通过，扣减加班额度"}});
    }
  }
}
