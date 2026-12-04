import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { OvertimeModule } from "./overtime/overtime.module";
import { LeaveModule } from "./leave/leave.module";
import { WorkflowModule } from "./workflow/workflow.module";
@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule, OvertimeModule, LeaveModule, WorkflowModule] })
export class AppModule {}
