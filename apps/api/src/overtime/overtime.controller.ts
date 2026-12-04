import { Body, Controller, Get, Param, Post, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Type } from "class-transformer";
import { IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min, MinLength } from "class-validator";
import { memoryStorage } from "multer";
import { OvertimeDayType } from "@prisma/client";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { OvertimeService } from "./overtime.service";
class CreateOvertimeDto { @IsDateString() startAt!:string; @IsDateString() endAt!:string; @IsString() reason!:string; @IsOptional() @IsString() project?:string; @IsOptional() @IsString() location?:string; @IsOptional() @IsEnum(OvertimeDayType) dayType?:OvertimeDayType; }
class PunchDto { @Type(()=>Number) @IsNumber() latitude!:number; @Type(()=>Number) @IsNumber() longitude!:number; @Type(()=>Number) @IsNumber() @Min(0) accuracyMeters!:number; @IsOptional() @IsString() deviceInfo?:string; }
class RejectDto { @IsString() @MinLength(2) comment!:string; }
@UseGuards(JwtAuthGuard)
@Controller("overtime")
export class OvertimeController {
  constructor(private service:OvertimeService) {}
  @Post() create(@CurrentEmployee("id") id:string,@Body() body:CreateOvertimeDto) { return this.service.create(id,body); }
  @Get() managed(@CurrentEmployee() user:{id:string;organizationId:string}) { return this.service.listManaged(user.id,user.organizationId); }
  @Get("mine") mine(@CurrentEmployee("id") id:string) { return this.service.listMine(id); }
  @Post(":id/approve") approve(@CurrentEmployee("id") actor:string,@Param("id") id:string) { return this.service.approve(id,actor); }
  @Post(":id/reject") reject(@CurrentEmployee("id") actor:string,@Param("id") id:string,@Body() body:RejectDto) { return this.service.reject(id,actor,body.comment); }
  @Post(":id/withdraw") withdraw(@CurrentEmployee("id") actor:string,@Param("id") id:string) { return this.service.withdraw(id,actor); }
  @Post(":id/punch-in") @UseInterceptors(FileInterceptor("photo",{storage:memoryStorage(),limits:{fileSize:8*1024*1024}}))
  punchIn(@CurrentEmployee("id") actor:string,@Param("id") id:string,@Body() body:PunchDto,@UploadedFile() photo:Express.Multer.File) { return this.service.punch(id,actor,"CHECK_IN",body,photo); }
  @Post(":id/punch-out") @UseInterceptors(FileInterceptor("photo",{storage:memoryStorage(),limits:{fileSize:8*1024*1024}}))
  punchOut(@CurrentEmployee("id") actor:string,@Param("id") id:string,@Body() body:PunchDto,@UploadedFile() photo:Express.Multer.File) { return this.service.punch(id,actor,"CHECK_OUT",body,photo); }
  @Get(":id/punches/:punchId/photo")
  async photo(@CurrentEmployee("id") actor:string,@Param("id") id:string,@Param("punchId") punchId:string) {
    return new StreamableFile(await this.service.getWatermarkedPhoto(id,punchId,actor),{type:"image/jpeg",disposition:"inline"});
  }
}
