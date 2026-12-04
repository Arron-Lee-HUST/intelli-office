import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EmployeeStatus } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
@Injectable()
export class OrganizationService {
  constructor(private prisma:PrismaService) {}
  async departmentTree(orgId:string) {
    const departments=await this.prisma.department.findMany({where:{organizationId:orgId},include:{employees:{select:{id:true,name:true,employeeNo:true,status:true}}},orderBy:{name:"asc"}});
    const build=(parentId:string|null):any[]=>departments.filter(d=>d.parentId===parentId).map(d=>({...d,children:build(d.id)}));
    return build(null);
  }
  listDepartments(orgId:string) { return this.prisma.department.findMany({where:{organizationId:orgId},orderBy:{name:"asc"}}); }
  listEmployees(orgId:string) { return this.prisma.employee.findMany({where:{organizationId:orgId},include:{department:true,manager:{select:{id:true,name:true,employeeNo:true}},roles:{include:{role:true}}},orderBy:{employeeNo:"asc"}}); }
  async createDepartment(actorId:string,orgId:string,body:{name:string;parentId?:string;managerEmployeeId?:string}) {
    await this.assertHr(actorId,orgId);
    if(body.parentId&&!(await this.prisma.department.findFirst({where:{id:body.parentId,organizationId:orgId}}))) throw new BadRequestException("上级部门不属于当前组织");
    if(body.managerEmployeeId&&!(await this.prisma.employee.findFirst({where:{id:body.managerEmployeeId,organizationId:orgId,status:"ACTIVE"}}))) throw new BadRequestException("部门负责人不存在或已停用");
    return this.prisma.department.create({data:{organizationId:orgId,name:body.name,parentId:body.parentId||undefined,managerEmployeeId:body.managerEmployeeId||undefined}});
  }
  async createEmployee(actorId:string,orgId:string,body:{employeeNo:string;name:string;email:string;password:string;departmentId:string;managerId?:string;phone?:string}) {
    await this.assertHr(actorId,orgId);
    if(!(await this.prisma.department.findFirst({where:{id:body.departmentId,organizationId:orgId}}))) throw new BadRequestException("部门不属于当前组织");
    if(body.managerId&&!(await this.prisma.employee.findFirst({where:{id:body.managerId,organizationId:orgId,status:"ACTIVE"}}))) throw new BadRequestException("直属主管不存在或已停用");
    return this.prisma.$transaction(async tx=>{
      const employee=await tx.employee.create({data:{organizationId:orgId,departmentId:body.departmentId,managerId:body.managerId||undefined,employeeNo:body.employeeNo,name:body.name,email:body.email,phone:body.phone||undefined,passwordHash:await bcrypt.hash(body.password,12)}});
      const role=await tx.role.upsert({where:{name:"EMPLOYEE"},update:{},create:{name:"EMPLOYEE",description:"普通员工"}});
      await tx.employeeRole.create({data:{employeeId:employee.id,roleId:role.id}});
      await tx.auditLog.create({data:{actorId,action:"EMPLOYEE_CREATED",entityType:"Employee",entityId:employee.id,detail:{employeeNo:body.employeeNo,email:body.email}}});
      return employee;
    });
  }
  async updateEmployeeStatus(actorId:string,orgId:string,id:string,status:EmployeeStatus) {
    await this.assertHr(actorId,orgId);
    const employee=await this.prisma.employee.findFirst({where:{id,organizationId:orgId}});
    if(!employee) throw new NotFoundException("员工不存在");
    const result=await this.prisma.employee.update({where:{id},data:{status}});
    await this.prisma.auditLog.create({data:{actorId,action:"EMPLOYEE_STATUS_CHANGED",entityType:"Employee",entityId:id,detail:{from:employee.status,to:status}}});
    return result;
  }
  private async assertHr(actorId:string,orgId:string) {
    const employee=await this.prisma.employee.findFirst({where:{id:actorId,organizationId:orgId},include:{roles:{include:{role:true}}}});
    if(!employee?.roles.some(x=>["ADMIN","HR"].includes(x.role.name))) throw new ForbiddenException("需要当前组织的 HR 或系统管理员权限");
  }
}
