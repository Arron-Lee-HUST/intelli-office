import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength } from "class-validator";
import { LeaveType } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { LeaveService } from "./leave.service";
class CreateLeaveDto { @IsEnum(LeaveType) leaveType!:LeaveType; @IsDateString() startAt!:string; @IsDateString() endAt!:string; @IsString() @MinLength(2) reason!:string; }
class PreviewLeaveDto { @IsDateString() startAt!:string; @IsDateString() endAt!:string; }
class DecideDto { @IsIn(["APPROVE","REJECT"]) decision!:"APPROVE"|"REJECT"; @IsString() comment!:string; }
class AnnualBalanceDto { @IsInt() @Min(2000) @Max(2200) year!:number; @IsInt() @Min(0) @Max(1000000) totalMinutes!:number; @IsOptional() @IsString() note?:string; }
@UseGuards(JwtAuthGuard)
@Controller("leave")
export class LeaveController {
  constructor(private service:LeaveService) {}
  @Post("preview") preview(@CurrentEmployee("id") id:string,@Body() body:PreviewLeaveDto) { return this.service.preview(id,body); }
  @Post() create(@CurrentEmployee("id") id:string,@Body() body:CreateLeaveDto) { return this.service.create(id,body); }
  @Get() managed(@CurrentEmployee() user:{id:string;organizationId:string}) { return this.service.listManaged(user.id,user.organizationId); }
  @Get("mine") mine(@CurrentEmployee("id") id:string) { return this.service.listMine(id); }
  @Get("balance") balance(@CurrentEmployee("id") id:string) { return this.service.balance(id); }
  @Get("annual-balance") annualBalance(@CurrentEmployee("id") id:string,@Query("year") year?:string) { return this.service.annualBalance(id,year?Number(year):undefined); }
  @Get("annual-balances") annualBalances(@CurrentEmployee() user:{id:string;organizationId:string},@Query("year") year?:string) { return this.service.annualBalances(user.id,user.organizationId,year?Number(year):new Date().getFullYear()); }
  @Put("annual-balances/:employeeId") setAnnualBalance(@CurrentEmployee() user:{id:string;organizationId:string},@Param("employeeId") employeeId:string,@Body() body:AnnualBalanceDto) { return this.service.setAnnualBalance(user.id,user.organizationId,employeeId,body); }
  @Get("ledger") ledger(@CurrentEmployee("id") id:string) { return this.service.ledger(id); }
  @Get("ledger/managed") managedLedger(@CurrentEmployee() user:{id:string;organizationId:string}) { return this.service.managedLedger(user.id,user.organizationId); }
  @Post(":id/decide") decide(@CurrentEmployee("id") actor:string,@Param("id") id:string,@Body() body:DecideDto) { return this.service.decide(id,actor,body.decision,body.comment); }
  @Post(":id/withdraw") withdraw(@CurrentEmployee("id") id:string,@Param("id") leaveId:string) { return this.service.withdraw(leaveId,id); }
}
