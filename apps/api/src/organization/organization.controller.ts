import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { IsEmail, IsEnum, IsOptional, IsString, MinLength } from "class-validator";
import { EmployeeStatus } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { OrganizationService } from "./organization.service";
class CreateDepartmentDto { @IsString() @MinLength(2) name!:string; @IsOptional() @IsString() parentId?:string; @IsOptional() @IsString() managerEmployeeId?:string; }
class CreateEmployeeDto { @IsString() employeeNo!:string; @IsString() name!:string; @IsEmail() email!:string; @IsString() @MinLength(8) password!:string; @IsString() departmentId!:string; @IsOptional() @IsString() managerId?:string; @IsOptional() @IsString() phone?:string; }
class StatusDto { @IsEnum(EmployeeStatus) status!:EmployeeStatus; }
@UseGuards(JwtAuthGuard)
@Controller("organization")
export class OrganizationController {
  constructor(private service:OrganizationService) {}
  @Get("tree") tree(@CurrentEmployee() user:{organizationId:string}) { return this.service.departmentTree(user.organizationId); }
  @Get("departments") departments(@CurrentEmployee() user:{organizationId:string}) { return this.service.listDepartments(user.organizationId); }
  @Get("employees") employees(@CurrentEmployee() user:{organizationId:string}) { return this.service.listEmployees(user.organizationId); }
  @Post("departments") createDepartment(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:CreateDepartmentDto) { return this.service.createDepartment(actor,user.organizationId,body); }
  @Post("employees") createEmployee(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:CreateEmployeeDto) { return this.service.createEmployee(actor,user.organizationId,body); }
  @Patch("employees/:id/status") status(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Param("id") id:string,@Body() body:StatusDto) { return this.service.updateEmployeeStatus(actor,user.organizationId,id,body.status); }
}
