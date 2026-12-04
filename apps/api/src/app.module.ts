import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { OvertimeModule } from "./overtime/overtime.module";
import { LeaveModule } from "./leave/leave.module";
import { WorkflowModule } from "./workflow/workflow.module";
import { OrganizationModule } from "./organization/organization.module";
import { NotificationModule } from "./notifications/notification.module";
@Module({imports:[ConfigModule.forRoot({isGlobal:true}),PrismaModule,AuthModule,OvertimeModule,LeaveModule,WorkflowModule,OrganizationModule,NotificationModule]})
export class AppModule {}
