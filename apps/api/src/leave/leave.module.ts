import { Module } from "@nestjs/common";
import { WorkflowModule } from "../workflow/workflow.module";
import { LeaveController } from "./leave.controller";
import { LeaveService } from "./leave.service";
@Module({imports:[WorkflowModule],controllers:[LeaveController],providers:[LeaveService]})
export class LeaveModule {}
