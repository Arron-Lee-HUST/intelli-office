import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from "@nestjs/common";
import { Transform, Type } from "class-transformer";
import { ArrayUnique, IsArray, IsBoolean, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, Matches, Max, Min, MinLength } from "class-validator";
import { EmployeeStatus, OvertimeDayType } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { OrganizationService } from "./organization.service";
class CreateDepartmentDto { @IsString() @MinLength(2) name!:string; @IsOptional() @IsString() parentId?:string; @IsOptional() @IsString() managerEmployeeId?:string; }
class CreateEmployeeDto { @IsString() employeeNo!:string; @IsString() name!:string; @IsEmail() email!:string; @IsString() @MinLength(8) password!:string; @IsString() departmentId!:string; @IsOptional() @IsString() managerId?:string; @IsOptional() @IsString() phone?:string; }
class StatusDto { @IsEnum(EmployeeStatus) status!:EmployeeStatus; }
class CreateRoleDto { @IsString() @MinLength(2) name!:string; @IsOptional() @IsString() description?:string; }
class WorkCalendarDayDto { @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date!:string; @IsEnum(OvertimeDayType) dayType!:OvertimeDayType; @IsOptional() @IsString() note?:string; }
class EmployeeRolesDto { @IsArray() @ArrayUnique() @IsString({each:true}) roleIds!:string[]; }
class LeavePolicyDto {
  @Type(()=>Number) @IsInt() @Min(0) @Max(1439) morningStartMinute!:number;
  @Type(()=>Number) @IsInt() @Min(0) @Max(1439) morningEndMinute!:number;
  @Type(()=>Number) @IsInt() @Min(0) @Max(1439) afternoonStartMinute!:number;
  @Type(()=>Number) @IsInt() @Min(0) @Max(1439) afternoonEndMinute!:number;
}
class AttendancePolicyDto {
  @Type(()=>Number) @IsNumber() minAccuracyMeters!:number;
  @IsBoolean() geofenceEnabled!:boolean;
  @IsOptional() @Transform(({value})=>value===null||value===""?null:Number(value)) @IsNumber() geofenceLatitude!:number|null;
  @IsOptional() @Transform(({value})=>value===null||value===""?null:Number(value)) @IsNumber() geofenceLongitude!:number|null;
  @IsOptional() @Transform(({value})=>value===null||value===""?null:Number(value)) @IsNumber() geofenceRadiusMeters!:number|null;
  @Type(()=>Number) @IsNumber() earlyCheckInMinutes!:number;
  @Type(()=>Number) @IsNumber() breakDeductionMinutes!:number;
  @Type(()=>Number) @IsNumber() roundingUnitMinutes!:number;
  @Type(()=>Number) @IsNumber() workdayMultiplier!:number;
  @Type(()=>Number) @IsNumber() restDayMultiplier!:number;
  @Type(()=>Number) @IsNumber() holidayMultiplier!:number;
  @IsOptional() @Transform(({value})=>value===null||value===""?null:Number(value)) @IsNumber() compTimeValidityDays!:number|null;
}
@UseGuards(JwtAuthGuard)
@Controller("organization")
export class OrganizationController {
  constructor(private service:OrganizationService) {}
  @Get("tree") tree(@CurrentEmployee() user:{organizationId:string}) { return this.service.departmentTree(user.organizationId); }
  @Get("departments") departments(@CurrentEmployee() user:{organizationId:string}) { return this.service.listDepartments(user.organizationId); }
  @Get("employees") employees(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string}) { return this.service.listEmployees(actor,user.organizationId); }
  @Get("roles") roles(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string}) { return this.service.listRoles(actor,user.organizationId); }
  @Post("roles") createRole(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:CreateRoleDto) { return this.service.createRole(actor,user.organizationId,body); }
  @Patch("employees/:id/roles") updateRoles(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Param("id") id:string,@Body() body:EmployeeRolesDto) { return this.service.updateEmployeeRoles(actor,user.organizationId,id,body.roleIds); }
  @Get("audit-logs") auditLogs(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string}) { return this.service.listAuditLogs(actor,user.organizationId); }
  @Get("calendar") calendar(@CurrentEmployee() user:{organizationId:string}) { return this.service.listCalendarDays(user.organizationId); }
  @Put("calendar") upsertCalendar(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:WorkCalendarDayDto) { return this.service.upsertCalendarDay(actor,user.organizationId,body); }
  @Delete("calendar/:date") deleteCalendar(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Param("date") date:string) { return this.service.deleteCalendarDay(actor,user.organizationId,date); }
  @Get("overtime-policy") policy(@CurrentEmployee() user:{organizationId:string}) { return this.service.getAttendancePolicy(user.organizationId); }
  @Get("leave-policy") leavePolicy(@CurrentEmployee() user:{organizationId:string}) { return this.service.getLeavePolicy(user.organizationId); }
  @Put("leave-policy") updateLeavePolicy(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:LeavePolicyDto) { return this.service.updateLeavePolicy(actor,user.organizationId,body); }
  @Put("overtime-policy") updatePolicy(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:AttendancePolicyDto) { return this.service.updateAttendancePolicy(actor,user.organizationId,body as any); }
  @Post("departments") createDepartment(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:CreateDepartmentDto) { return this.service.createDepartment(actor,user.organizationId,body); }
  @Post("employees") createEmployee(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Body() body:CreateEmployeeDto) { return this.service.createEmployee(actor,user.organizationId,body); }
  @Patch("employees/:id/status") status(@CurrentEmployee("id") actor:string,@CurrentEmployee() user:{organizationId:string},@Param("id") id:string,@Body() body:StatusDto) { return this.service.updateEmployeeStatus(actor,user.organizationId,id,body.status); }
}
