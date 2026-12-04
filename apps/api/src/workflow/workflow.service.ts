import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
@Injectable()
export class WorkflowService {
  constructor(private prisma:PrismaService) {}
  list(orgId:string) { return this.prisma.workflowDefinition.findMany({where:{organizationId:orgId},orderBy:[{businessType:"asc"},{version:"desc"}]}); }
  async create(actorId:string,orgId:string,body:{businessType:"OVERTIME"|"LEAVE";name:string;nodes:Array<{key:string;name:string;approverType:string;approverValue?:string;mode?:string}>}) {
    await this.assertAdmin(actorId,orgId);
    const allowed=["DIRECT_MANAGER","DEPARTMENT_MANAGER","EMPLOYEE","ROLE"];
    if(!body.nodes.length||body.nodes.some(n=>!n.key||!n.name||!allowed.includes(n.approverType))) throw new BadRequestException("审批节点配置无效");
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
