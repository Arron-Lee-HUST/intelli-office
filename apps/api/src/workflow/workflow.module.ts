import { Module } from "@nestjs/common";
import { NotificationModule } from "../notifications/notification.module";
import { WorkflowController } from "./workflow.controller";
import { WorkflowService } from "./workflow.service";
import { ApprovalEngineService } from "./approval-engine.service";
@Module({ imports: [NotificationModule], controllers: [WorkflowController], providers: [WorkflowService, ApprovalEngineService], exports: [ApprovalEngineService] })
export class WorkflowModule {}
