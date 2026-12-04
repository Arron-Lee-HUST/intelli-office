import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { IsDateString, IsEnum, IsIn, IsString, MinLength } from "class-validator";
import { LeaveType } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { LeaveService } from "./leave.service";
class CreateLeaveDto { @IsEnum(LeaveType) leaveType!:LeaveType; @IsDateString() startAt!:string; @IsDateString() endAt!:string; @IsString() @MinLength(2) reason!:string; }
class DecideDto { @IsIn(["APPROVE","REJECT"]) decision!:"APPROVE"|"REJECT"; @IsString() comment!:string; }
@UseGuards(JwtAuthGuard)
@Controller("leave")
export class LeaveController {
  constructor(private service:LeaveService) {}
  @Post() create(@CurrentEmployee("id") id:string,@Body() body:CreateLeaveDto) { return this.service.create(id,body); }
  @Get() managed(@CurrentEmployee() user:{id:string;organizationId:string}) { return this.service.listManaged(user.id,user.organizationId); }
  @Get("mine") mine(@CurrentEmployee("id") id:string) { return this.service.listMine(id); }
  @Get("balance") balance(@CurrentEmployee("id") id:string) { return this.service.balance(id); }
  @Get("ledger") ledger(@CurrentEmployee("id") id:string) { return this.service.ledger(id); }
  @Get("ledger/managed") managedLedger(@CurrentEmployee() user:{id:string;organizationId:string}) { return this.service.managedLedger(user.id,user.organizationId); }
  @Post(":id/decide") decide(@CurrentEmployee("id") actor:string,@Param("id") id:string,@Body() body:DecideDto) { return this.service.decide(id,actor,body.decision,body.comment); }
  @Post(":id/withdraw") withdraw(@CurrentEmployee("id") id:string,@Param("id") leaveId:string) { return this.service.withdraw(leaveId,id); }
}
