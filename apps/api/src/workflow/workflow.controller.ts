import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { IsArray, IsEnum, IsIn, IsString, MinLength } from "class-validator";
import { BusinessType } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { ApprovalEngineService } from "./approval-engine.service";
import { WorkflowService } from "./workflow.service";
class CreateWorkflowDto { @IsEnum(BusinessType) businessType!: BusinessType; @IsString() @MinLength(2) name!: string; @IsArray() nodes!: Array<{key:string;name:string;approverType:string;approverValue?:string;mode?:string}>; }
class ActTaskDto { @IsIn(["APPROVE","REJECT"]) decision!: "APPROVE"|"REJECT"; @IsString() comment!: string; }
@UseGuards(JwtAuthGuard)
@Controller("workflows")
export class WorkflowController {
  constructor(private service:WorkflowService,private engine:ApprovalEngineService) {}
  @Get() list(@CurrentEmployee() user:{organizationId:string}) { return this.service.list(user.organizationId); }
  @Post() create(@CurrentEmployee() user:{id:string;organizationId:string},@Body() body:CreateWorkflowDto) { return this.service.create(user.id,user.organizationId,body); }
  @Post(":id/publish") publish(@CurrentEmployee() user:{id:string;organizationId:string},@Param("id") id:string) { return this.service.publish(user.id,user.organizationId,id); }
  @Get("tasks/mine") tasks(@CurrentEmployee("id") employeeId:string) { return this.engine.listMyTasks(employeeId); }
  @Post("tasks/:id/act") act(@CurrentEmployee("id") employeeId:string,@Param("id") id:string,@Body() body:ActTaskDto) { return this.engine.actTask(id,employeeId,body.decision,body.comment); }
}
