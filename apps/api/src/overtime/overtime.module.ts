import { Module } from "@nestjs/common";
import { WorkflowModule } from "../workflow/workflow.module";
import { OvertimeController } from "./overtime.controller";
import { OvertimeService } from "./overtime.service";
import { PhotoWatermarkService } from "./photo-watermark.service";
@Module({ imports:[WorkflowModule], controllers:[OvertimeController], providers:[OvertimeService,PhotoWatermarkService] })
export class OvertimeModule {}
