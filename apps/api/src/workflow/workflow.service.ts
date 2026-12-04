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
    if(!Array.isArray(body.nodes)||!body.nodes.length) throw new BadRequestException("流程至少需要一个审批节点");
    for(const node of body.nodes) {
      if(!node||typeof node.key!=="string"||!node.key.trim()||typeof node.name!=="string"||!node.name.trim()||!approvers.includes(node.approverType)||!["SERIAL","ALL","ANY"].includes(node.mode||"SERIAL")) throw new BadRequestException("审批节点配置无效");
      if(node.approverValue!==undefined&&typeof node.approverValue!=="string") throw new BadRequestException("审批人配置必须为字符串");
      if(["EMPLOYEE","ROLE"].includes(node.approverType)&&!node.approverValue?.trim()) throw new BadRequestException("指定员工或角色审批节点必须配置审批对象");
      if(node.when!==undefined) {
        if(!node.when||typeof node.when!=="object"||typeof node.when.field!=="string"||!conditionFields.includes(node.when.field)||!operators.includes(node.when.operator||"EQ")) throw new BadRequestException("流程条件字段或操作符不支持");
        const value=node.when.value;
        if(!(typeof value==="string"||typeof value==="number"||Array.isArray(value)&&value.every(item=>typeof item==="string"))) throw new BadRequestException("流程条件值类型无效");
      }
      if(node.ccEmployeeIds!==undefined&&(!Array.isArray(node.ccEmployeeIds)||node.ccEmployeeIds.some(id=>typeof id!=="string"||!id.trim()))) throw new BadRequestException("抄送员工 ID 列表无效");
    }
    const keys=body.nodes.map(node=>node.key);
    if(new Set(keys).size!==keys.length) throw new BadRequestException("流程节点 key 不能重复");
    for(const node of body.nodes) {
      if(node.approverType==="EMPLOYEE"&&node.approverValue) {
        const ids=[...new Set(node.approverValue.split(",").map(value=>value.trim()).filter(Boolean))];
        const people=await this.prisma.employee.findMany({where:{id:{in:ids},organizationId:orgId,status:"ACTIVE"},select:{id:true}});
        if(people.length!==ids.length) throw new BadRequestException("节点 "+node.name+" 包含不存在或非在职的指定审批人");
      }
      if(node.approverType==="ROLE"&&node.approverValue) {
        const role=await this.prisma.role.findUnique({where:{name:node.approverValue}});
        if(!role) throw new BadRequestException("节点 "+node.name+" 指定的角色不存在");
      }
    }
    const ccIds=[...new Set(body.nodes.flatMap(node=>node.ccEmployeeIds||[]))];
    if(ccIds.length) {
      const ccPeople=await this.prisma.employee.findMany({where:{id:{in:ccIds},organizationId:orgId,status:"ACTIVE"},select:{id:true}});
      if(ccPeople.length!==ccIds.length) throw new BadRequestException("抄送列表包含不存在或非在职的员工");
    }
    const max=(await this.prisma.workflowDefinition.aggregate({where:{organizationId:orgId,businessType:body.businessType},_max:{version:true}}))._max.version||0;
    const definition=await this.prisma.workflowDefinition.create({data:{organizationId:orgId,businessType:body.businessType,name:body.name,version:max+1,nodes:body.nodes,enabled:false}});
    await this.prisma.auditLog.create({data:{actorId,action:"WORKFLOW_DRAFT_CREATED",entityType:"WorkflowDefinition",entityId:definition.id,detail:{businessType:body.businessType,version:definition.version,nodeCount:body.nodes.length}}});
    return definition;
  }
  async publish(actorId:string,orgId:string,id:string) {
    await this.assertAdmin(actorId,orgId);
    const current=await this.prisma.workflowDefinition.findFirst({where:{id,organizationId:orgId}});
    if(!current) throw new NotFoundException("流程定义不存在");
    return this.prisma.$transaction(async tx=>{
      await tx.workflowDefinition.updateMany({where:{organizationId:orgId,businessType:current.businessType,enabled:true},data:{enabled:false}});
      const published=await tx.workflowDefinition.update({where:{id},data:{enabled:true}});
      await tx.auditLog.create({data:{actorId,action:"WORKFLOW_PUBLISHED",entityType:"WorkflowDefinition",entityId:id,detail:{businessType:current.businessType,version:current.version}}});
      return published;
    });
  }
  private async assertAdmin(id:string,orgId:string) {
    const employee=await this.prisma.employee.findFirst({where:{id,organizationId:orgId},include:{roles:{include:{role:true}}}});
    if(!employee?.roles.some(x=>["ADMIN","HR"].includes(x.role.name))) throw new ForbiddenException("需要当前组织的 HR 或系统管理员权限");
  }
}
