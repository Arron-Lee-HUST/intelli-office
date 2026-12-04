import { Module } from "@nestjs/common";
import { WorkflowController } from "./workflow.controller";
import { WorkflowService } from "./workflow.service";
import { ApprovalEngineService } from "./approval-engine.service";
@Module({ controllers: [WorkflowController], providers: [WorkflowService, ApprovalEngineService], exports: [ApprovalEngineService] })
export class WorkflowModule {}
