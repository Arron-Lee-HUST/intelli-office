import { Module } from "@nestjs/common";
import { OvertimeController } from "./overtime.controller";
import { OvertimeService } from "./overtime.service";
import { PhotoWatermarkService } from "./photo-watermark.service";
@Module({controllers:[OvertimeController],providers:[OvertimeService,PhotoWatermarkService]})
export class OvertimeModule {}
