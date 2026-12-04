import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
@Injectable()
export class WorkflowService {
  constructor(private prisma:PrismaService) {}
  list(orgId:string) { return this.prisma.workflowDefinition.findMany({where:{organizationId:orgId},orderBy:[{businessType:"asc"},{version:"desc"}]}); }
  async create(actorId:string,orgId:string,body:{businessType:"OVERTIME"|"LEAVE";name:string;nodes:Array<{key:string;name:string;approverType:string;approverValue?:string;mode?:"SERIAL"|"ALL"|"ANY";when?:{field:string;operator?:string;value:string|number|string[]};ccEmployeeIds?:string[]}>}) {
    await this.assertAdmin(actorId,orgId);
    const approvers=["DIRECT_MANAGER","DEPARTMENT_MANAGER","EMPLOYEE","ROLE"];
    const conditionFields=["expectedMinutes","requestedMinutes","dayType","leaveType","project","departmentId","organizationId"];
    const operators=["EQ","NE","GT","GTE","LT","LTE","IN"];
    if(!body.nodes.length) throw new BadRequestException("流程至少需要一个审批节点");
    if(body.nodes.some(node=>!node.key||!node.name||!approvers.includes(node.approverType)||!["SERIAL","ALL","ANY"].includes(node.mode||"SERIAL"))) throw new BadRequestException("审批节点配置无效");
    for(const node of body.nodes) {
      if(node.when && (!conditionFields.includes(node.when.field)||!operators.includes(node.when.operator||"EQ"))) throw new BadRequestException("流程条件字段或操作符不支持");
      if(node.approverType==="EMPLOYEE"&&!node.approverValue) throw new BadRequestException("指定员工审批节点必须配置员工 ID");
    }
    const max=(await this.prisma.workflowDefinition.aggregate({where:{organizationId:orgId,businessType:body.businessType},_max:{version:true}}))._max.version||0;
    return this.prisma.workflowDefinition.create({data:{organizationId:orgId,businessType:body.businessType,name:body.name,version:max+1,nodes:body.nodes,enabled:false}});
  }
  async publish(actorId:string,orgId:string,id:string) {
    await this.assertAdmin(actorId,orgId);
    const current=await this.prisma.workflowDefinition.findFirst({where:{id,organizationId:orgId}});
    if(!current) throw new NotFoundException("流程定义不存在");
    return this.prisma.$transaction(async tx=>{
      await tx.workflowDefinition.updateMany({where:{organizationId:orgId,businessType:current.businessType,enabled:true},data:{enabled:false}});
      return tx.workflowDefinition.update({where:{id},data:{enabled:true}});
    });
  }
  private async assertAdmin(id:string,orgId:string) {
    const employee=await this.prisma.employee.findFirst({where:{id,organizationId:orgId},include:{roles:{include:{role:true}}}});
    if(!employee?.roles.some(x=>["ADMIN","HR"].includes(x.role.name))) throw new ForbiddenException("需要当前组织的 HR 或系统管理员权限");
  }
}
