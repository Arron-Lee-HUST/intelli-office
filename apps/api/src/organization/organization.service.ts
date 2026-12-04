import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EmployeeStatus, OvertimeDayType } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
type LeavePolicyInput = { morningStartMinute:number; morningEndMinute:number; afternoonStartMinute:number; afternoonEndMinute:number };
const DEFAULT_LEAVE_POLICY: LeavePolicyInput = { morningStartMinute:540, morningEndMinute:720, afternoonStartMinute:780, afternoonEndMinute:1080 };
type AttendancePolicyInput = {
  minAccuracyMeters: number; geofenceEnabled: boolean; geofenceLatitude: number | null; geofenceLongitude: number | null;
  geofenceRadiusMeters: number | null; earlyCheckInMinutes: number; breakDeductionMinutes: number;
  roundingUnitMinutes: number; workdayMultiplier: number; restDayMultiplier: number; holidayMultiplier: number;
  compTimeValidityDays: number | null;
};
const DEFAULT_OVERTIME_POLICY: AttendancePolicyInput = {
  minAccuracyMeters: 100, geofenceEnabled: false, geofenceLatitude: null, geofenceLongitude: null,
  geofenceRadiusMeters: null, earlyCheckInMinutes: 30, breakDeductionMinutes: 0,
  roundingUnitMinutes: 1, workdayMultiplier: 1, restDayMultiplier: 1.5,
  holidayMultiplier: 2, compTimeValidityDays: null
};
@Injectable()
export class OrganizationService {
  constructor(private prisma:PrismaService) {}
  async departmentTree(orgId:string) {
    const departments=await this.prisma.department.findMany({where:{organizationId:orgId},include:{employees:{select:{id:true,name:true,employeeNo:true,status:true}}},orderBy:{name:"asc"}});
    const build=(parentId:string|null):any[]=>departments.filter(d=>d.parentId===parentId).map(d=>({...d,children:build(d.id)}));
    return build(null);
  }
  listDepartments(orgId:string) { return this.prisma.department.findMany({where:{organizationId:orgId},orderBy:{name:"asc"}}); }
  async listEmployees(actorId:string,orgId:string) {
    await this.assertHr(actorId,orgId);
    return this.prisma.employee.findMany({where:{organizationId:orgId},select:{id:true,organizationId:true,departmentId:true,managerId:true,employeeNo:true,name:true,email:true,phone:true,status:true,createdAt:true,updatedAt:true,department:true,manager:{select:{id:true,name:true,employeeNo:true}},roles:{include:{role:true}}},orderBy:{employeeNo:"asc"}});
  }
  async listCalendarDays(orgId:string) {
    return this.prisma.workCalendarDay.findMany({where:{organizationId:orgId},orderBy:{date:"asc"},take:1000});
  }
  async upsertCalendarDay(actorId:string,orgId:string,body:{date:string;dayType:OvertimeDayType;note?:string}) {
    await this.assertHr(actorId,orgId);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw new BadRequestException("日期必须使用 YYYY-MM-DD 格式");
    const date=new Date(body.date+"T00:00:00.000Z");
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==body.date) throw new BadRequestException("工作日历日期无效");
    const record=await this.prisma.workCalendarDay.upsert({
      where:{organizationId_date:{organizationId:orgId,date}},
      create:{organizationId:orgId,date,dayType:body.dayType,note:body.note?.trim()||null},
      update:{dayType:body.dayType,note:body.note?.trim()||null}
    });
    await this.prisma.auditLog.create({data:{actorId,action:"WORK_CALENDAR_UPDATED",entityType:"WorkCalendarDay",entityId:record.id,detail:{date:body.date,dayType:body.dayType,note:body.note}}});
    return record;
  }
  async deleteCalendarDay(actorId:string,orgId:string,dateValue:string) {
    await this.assertHr(actorId,orgId);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) throw new BadRequestException("日期必须使用 YYYY-MM-DD 格式");
    const date=new Date(dateValue+"T00:00:00.000Z");
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==dateValue) throw new BadRequestException("工作日历日期无效");
    const record=await this.prisma.workCalendarDay.findUnique({where:{organizationId_date:{organizationId:orgId,date}}});
    if(!record) throw new NotFoundException("日历记录不存在");
    await this.prisma.workCalendarDay.delete({where:{id:record.id}});
    await this.prisma.auditLog.create({data:{actorId,action:"WORK_CALENDAR_DELETED",entityType:"WorkCalendarDay",entityId:record.id,detail:{date:dateValue}}});
    return {success:true};
  }
  async getLeavePolicy(orgId:string) {
    return (await this.prisma.leavePolicy.findUnique({where:{organizationId:orgId}})) || DEFAULT_LEAVE_POLICY;
  }
  async updateLeavePolicy(actorId:string,orgId:string,body:LeavePolicyInput) {
    await this.assertHr(actorId,orgId);
    const values=[body.morningStartMinute,body.morningEndMinute,body.afternoonStartMinute,body.afternoonEndMinute];
    if(values.some(value=>!Number.isInteger(value)||value<0||value>1439)||
      !(body.morningStartMinute<body.morningEndMinute&&body.morningEndMinute<=body.afternoonStartMinute&&body.afternoonStartMinute<body.afternoonEndMinute)) {
      throw new BadRequestException("工作时段顺序无效：上午开始 < 上午结束 <= 下午开始 < 下午结束，所有字段须在 0 至 1439 分钟之间");
    }
    const result=await this.prisma.leavePolicy.upsert({where:{organizationId:orgId},create:{organizationId:orgId,...body},update:body});
    await this.prisma.auditLog.create({data:{actorId,action:"LEAVE_POLICY_UPDATED",entityType:"Organization",entityId:orgId,detail:body}});
    return result;
  }
  async getAttendancePolicy(orgId:string) {
    return (await this.prisma.attendancePolicy.findUnique({where:{organizationId:orgId}})) || DEFAULT_OVERTIME_POLICY;
  }
  async updateAttendancePolicy(actorId:string,orgId:string,body:AttendancePolicyInput) {
    await this.assertHr(actorId,orgId);
    if(body.minAccuracyMeters<1||body.minAccuracyMeters>1000) throw new BadRequestException("定位精度阈值应在 1 至 1000 米之间");
    if(body.roundingUnitMinutes<1||body.roundingUnitMinutes>240) throw new BadRequestException("取整单位应在 1 至 240 分钟之间");
    if(body.breakDeductionMinutes<0||body.breakDeductionMinutes>600||body.earlyCheckInMinutes<0||body.earlyCheckInMinutes>240) throw new BadRequestException("考勤时间规则超出允许范围");
    for(const value of [body.workdayMultiplier,body.restDayMultiplier,body.holidayMultiplier]) if(!Number.isFinite(value)||value<=0||value>5) throw new BadRequestException("加班倍率必须大于 0 且不超过 5");
    if(body.compTimeValidityDays!==null&&(!Number.isInteger(body.compTimeValidityDays)||body.compTimeValidityDays<1||body.compTimeValidityDays>3650)) throw new BadRequestException("额度有效期必须在 1 至 3650 天之间");
    if(body.geofenceEnabled&&(body.geofenceLatitude===null||body.geofenceLongitude===null||body.geofenceRadiusMeters===null||!Number.isFinite(body.geofenceLatitude)||Math.abs(body.geofenceLatitude)>90||!Number.isFinite(body.geofenceLongitude)||Math.abs(body.geofenceLongitude)>180||!Number.isFinite(body.geofenceRadiusMeters)||body.geofenceRadiusMeters<20)) throw new BadRequestException("启用围栏时必须提供有效中心坐标和不少于 20 米的半径");
    const result=await this.prisma.attendancePolicy.upsert({where:{organizationId:orgId},create:{organizationId:orgId,...body},update:body});
    await this.prisma.auditLog.create({data:{actorId,action:"OVERTIME_POLICY_UPDATED",entityType:"Organization",entityId:orgId,detail:body}});
    return result;
  }
  async createDepartment(actorId:string,orgId:string,body:{name:string;parentId?:string;managerEmployeeId?:string}) {
    await this.assertHr(actorId,orgId);
    if(body.parentId&&!(await this.prisma.department.findFirst({where:{id:body.parentId,organizationId:orgId}}))) throw new BadRequestException("上级部门不属于当前组织");
    if(body.managerEmployeeId&&!(await this.prisma.employee.findFirst({where:{id:body.managerEmployeeId,organizationId:orgId,status:"ACTIVE"}}))) throw new BadRequestException("部门负责人不存在或已停用");
    return this.prisma.$transaction(async tx=>{
      const department=await tx.department.create({data:{organizationId:orgId,name:body.name,parentId:body.parentId||undefined,managerEmployeeId:body.managerEmployeeId||undefined}});
      await tx.auditLog.create({data:{actorId,action:"DEPARTMENT_CREATED",entityType:"Department",entityId:department.id,detail:{name:department.name,parentId:department.parentId,managerEmployeeId:department.managerEmployeeId}}});
      return department;
    });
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
      const {passwordHash: _passwordHash, ...safeEmployee} = employee;
      return safeEmployee;
    });
  }
  async updateEmployeeStatus(actorId:string,orgId:string,id:string,status:EmployeeStatus) {
    await this.assertHr(actorId,orgId);
    const employee=await this.prisma.employee.findFirst({where:{id,organizationId:orgId}});
    if(!employee) throw new NotFoundException("员工不存在");
    const result=await this.prisma.employee.update({where:{id},data:{status},select:{id:true,organizationId:true,departmentId:true,managerId:true,employeeNo:true,name:true,email:true,phone:true,status:true,createdAt:true,updatedAt:true}});
    await this.prisma.auditLog.create({data:{actorId,action:"EMPLOYEE_STATUS_CHANGED",entityType:"Employee",entityId:id,detail:{from:employee.status,to:status}}});
    return result;
  }
  async listRoles(actorId:string,orgId:string) {
    await this.assertHr(actorId,orgId);
    return this.prisma.role.findMany({include:{_count:{select:{employees:true}}},orderBy:{name:"asc"}});
  }
  async createRole(actorId:string,orgId:string,body:{name:string;description?:string}) {
    await this.assertHr(actorId,orgId);
    const name=body.name.trim().toUpperCase();
    if(!/^[A-Z][A-Z0-9_]{1,31}$/.test(name)) throw new BadRequestException("角色编码仅允许 2-32 位大写字母、数字和下划线");
    const role=await this.prisma.role.create({data:{name,description:body.description}});
    await this.prisma.auditLog.create({data:{actorId,action:"ROLE_CREATED",entityType:"Role",entityId:role.id,detail:{name}}});
    return role;
  }
  async updateEmployeeRoles(actorId:string,orgId:string,employeeId:string,roleIds:string[]) {
    await this.assertHr(actorId,orgId);
    const employee=await this.prisma.employee.findFirst({where:{id:employeeId,organizationId:orgId}});
    if(!employee) throw new NotFoundException("员工不存在");
    const defaultRole=await this.prisma.role.upsert({where:{name:"EMPLOYEE"},update:{},create:{name:"EMPLOYEE",description:"普通员工"}});
    const uniqueIds=[...new Set([...roleIds,defaultRole.id])];
    const valid=await this.prisma.role.findMany({where:{id:{in:uniqueIds}},select:{id:true}});
    if(valid.length!==uniqueIds.length) throw new BadRequestException("包含不存在的角色");
    return this.prisma.$transaction(async tx=>{
      await tx.employeeRole.deleteMany({where:{employeeId}});
      await tx.employeeRole.createMany({data:uniqueIds.map(roleId=>({employeeId,roleId}))});
      await tx.auditLog.create({data:{actorId,action:"EMPLOYEE_ROLES_UPDATED",entityType:"Employee",entityId:employeeId,detail:{roleIds:uniqueIds}}});
      return tx.employee.findUnique({where:{id:employeeId},select:{id:true,employeeNo:true,name:true,roles:{include:{role:true}}}});
    });
  }
  async listAuditLogs(actorId:string,orgId:string) {
    await this.assertHr(actorId,orgId);
    const people=await this.prisma.employee.findMany({where:{organizationId:orgId},select:{id:true}});
    const actorIds=people.map(item=>item.id);
    return this.prisma.auditLog.findMany({
      where:{OR:[{actorId:{in:actorIds}},{entityType:"Organization",entityId:orgId}]},
      orderBy:{createdAt:"desc"},take:300
    });
  }
  private async assertHr(actorId:string,orgId:string) {
    const employee=await this.prisma.employee.findFirst({where:{id:actorId,organizationId:orgId},include:{roles:{include:{role:true}}}});
    if(!employee?.roles.some(x=>["ADMIN","HR"].includes(x.role.name))) throw new ForbiddenException("需要当前组织的 HR 或系统管理员权限");
  }
}
