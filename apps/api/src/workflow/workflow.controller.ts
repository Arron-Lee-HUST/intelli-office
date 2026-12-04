import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { IsArray, IsEnum, IsIn, IsOptional, IsString, MinLength } from "class-validator";
import { BusinessType } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { ApprovalEngineService } from "./approval-engine.service";
import { WorkflowService } from "./workflow.service";
class CreateWorkflowDto {
  @IsEnum(BusinessType) businessType!: BusinessType;
  @IsString() @MinLength(2) name!: string;
  @IsArray() nodes!: Array<{key:string;name:string;approverType:string;approverValue?:string;mode?:"SERIAL"|"ALL"|"ANY";when?:{field:string;operator?:string;value:string|number|string[]};ccEmployeeIds?:string[]}>;
}
class ActTaskDto { @IsIn(["APPROVE","REJECT"]) decision!: "APPROVE"|"REJECT"; @IsString() comment!: string; }
class TransferTaskDto { @IsString() toEmployeeId!: string; @IsString() @MinLength(2) comment!: string; }
@UseGuards(JwtAuthGuard)
@Controller("workflows")
export class WorkflowController {
  constructor(private service:WorkflowService,private engine:ApprovalEngineService) {}
  @Get() list(@CurrentEmployee() user:{organizationId:string}) { return this.service.list(user.organizationId); }
  @Post() create(@CurrentEmployee() user:{id:string;organizationId:string},@Body() body:CreateWorkflowDto) { return this.service.create(user.id,user.organizationId,body); }
  @Post(":id/publish") publish(@CurrentEmployee() user:{id:string;organizationId:string},@Param("id") id:string) { return this.service.publish(user.id,user.organizationId,id); }
  @Get("tasks/mine") tasks(@CurrentEmployee("id") id:string) { return this.engine.listMyTasks(id); }
  @Get("cc/mine") cc(@CurrentEmployee("id") id:string) { return this.engine.listMyCc(id); }
  @Post("tasks/:id/act") act(@CurrentEmployee("id") id:string,@Param("id") taskId:string,@Body() body:ActTaskDto) { return this.engine.actTask(taskId,id,body.decision,body.comment); }
  @Post("tasks/:id/transfer") transfer(@CurrentEmployee("id") id:string,@Param("id") taskId:string,@Body() body:TransferTaskDto) { return this.engine.transferTask(taskId,id,body.toEmployeeId,body.comment); }
}
