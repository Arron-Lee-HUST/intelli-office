import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { IsBoolean, IsString, MinLength } from "class-validator";
import { CurrentEmployee } from "../common/current-employee.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { NotificationService } from "./notification.service";
class BindWeChatDto { @IsString() @MinLength(1) code!: string; }
class SubscriptionDto { @IsBoolean() accepted!: boolean; }
@UseGuards(JwtAuthGuard)
@Controller("notifications")
export class NotificationController {
  constructor(private service: NotificationService) {}
  @Get() list(@CurrentEmployee("id") id: string) { return this.service.list(id); }
  @Get("unread-count") unreadCount(@CurrentEmployee("id") id: string) { return this.service.unreadCount(id); }
  @Get("wechat/config") wechatConfig() { return this.service.wechatConfig(); }
  @Post("wechat/bind") bindWeChat(@CurrentEmployee("id") id: string, @Body() body: BindWeChatDto) { return this.service.bindWeChat(id, body.code); }
  @Post("wechat/subscription") subscribe(@CurrentEmployee("id") id: string, @Body() body: SubscriptionDto) { return this.service.setWeChatSubscription(id, body.accepted); }
  @Patch(":id/read") markRead(@CurrentEmployee("id") id: string, @Param("id") notificationId: string) { return this.service.markRead(id, notificationId); }
  @Post("read-all") markAllRead(@CurrentEmployee("id") id: string) { return this.service.markAllRead(id); }
}
