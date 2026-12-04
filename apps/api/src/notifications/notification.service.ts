import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { BusinessType, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

export type NotificationInput = {
  type: string; title: string; content: string;
  businessType?: BusinessType; businessId?: string; metadata?: Prisma.InputJsonValue;
};

@Injectable()
export class NotificationService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private polling = false;
  private cachedToken?: { value: string; expiresAt: number };
  constructor(private prisma: PrismaService, private config: ConfigService) {}

  onModuleInit() {
    if (this.wechatEnabled()) {
      this.timer = setInterval(() => { void this.dispatchPendingWeChat(); }, 5000);
      this.timer.unref?.();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async create(tx: Prisma.TransactionClient, employeeId: string, input: NotificationInput) {
    const notification = await tx.notification.create({ data: {
      employeeId, type: input.type, title: input.title.slice(0, 100), content: input.content.slice(0, 2000),
      businessType: input.businessType, businessId: input.businessId, metadata: input.metadata
    } });
    const employee = await tx.employee.findUnique({ where: { id: employeeId }, select: { wechatOpenId: true, wechatSubscribeGrantedAt: true } });
    if (this.wechatEnabled() && employee?.wechatOpenId && employee.wechatSubscribeGrantedAt) {
      await tx.notificationDelivery.create({ data: { notificationId: notification.id } });
    }
    return notification;
  }
  async createMany(tx: Prisma.TransactionClient, employeeIds: string[], input: NotificationInput) {
    for (const employeeId of [...new Set(employeeIds)].filter(Boolean)) await this.create(tx, employeeId, input);
  }

  list(employeeId: string) { return this.prisma.notification.findMany({ where: { employeeId }, orderBy: { createdAt: "desc" }, take: 100 }); }
  unreadCount(employeeId: string) { return this.prisma.notification.count({ where: { employeeId, readAt: null } }); }
  async markRead(employeeId: string, id: string) {
    const notification = await this.prisma.notification.findFirst({ where: { id, employeeId }, select: { id: true, readAt: true } });
    if (!notification) throw new NotFoundException("消息不存在");
    if (!notification.readAt) await this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    return { success: true };
  }
  async markAllRead(employeeId: string) {
    const result = await this.prisma.notification.updateMany({ where: { employeeId, readAt: null }, data: { readAt: new Date() } });
    return { success: true, updatedCount: result.count };
  }
  wechatConfig() {
    return { enabled: this.wechatEnabled(), templateId: this.config.get<string>("WECHAT_SUBSCRIBE_TEMPLATE_ID") || "",
      page: this.config.get<string>("WECHAT_SUBSCRIBE_PAGE") || "pages/notifications/index" };
  }

  async bindWeChat(employeeId: string, code: string) {
    const appId = this.config.get<string>("WECHAT_MINI_APP_ID"), secret = this.config.get<string>("WECHAT_MINI_APP_SECRET");
    if (!appId || !secret) throw new BadRequestException("服务端尚未配置微信小程序 AppID/AppSecret");
    if (!code.trim()) throw new BadRequestException("微信登录 code 不能为空");
    const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
    url.searchParams.set("appid", appId); url.searchParams.set("secret", secret);
    url.searchParams.set("js_code", code); url.searchParams.set("grant_type", "authorization_code");
    const response = await fetch(url);
    if (!response.ok) throw new BadRequestException("微信身份绑定服务暂不可用");
    const result = await response.json() as { openid?: string; errcode?: number; errmsg?: string };
    if (!result.openid) throw new BadRequestException("微信登录校验失败：" + (result.errmsg || result.errcode || "未知错误"));
    try {
      await this.prisma.employee.update({ where: { id: employeeId }, data: { wechatOpenId: result.openid, wechatSubscribeGrantedAt: null } });
    } catch { throw new BadRequestException("该微信已绑定其他员工账号，请联系管理员"); }
    return { success: true };
  }

  async setWeChatSubscription(employeeId: string, accepted: boolean) {
    if (!this.wechatEnabled()) throw new BadRequestException("服务端尚未配置微信订阅消息");
    await this.prisma.employee.update({ where: { id: employeeId }, data: { wechatSubscribeGrantedAt: accepted ? new Date() : null } });
    return { success: true, accepted };
  }

  private wechatEnabled() {
    return Boolean(this.config.get<string>("WECHAT_MINI_APP_ID") && this.config.get<string>("WECHAT_MINI_APP_SECRET") &&
      this.config.get<string>("WECHAT_SUBSCRIBE_TEMPLATE_ID"));
  }

  private async dispatchPendingWeChat() {
    if (this.polling || !this.wechatEnabled()) return;
    this.polling = true;
    try {
      const now = new Date(), reclaimBefore = new Date(now.getTime() - 5 * 60000);
      const rows = await this.prisma.notificationDelivery.findMany({
        where: { OR: [
          { status: "PENDING", nextAttemptAt: { lte: now } },
          { status: "PROCESSING", processingAt: { lt: reclaimBefore } }
        ] },
        include: { notification: { include: { employee: { select: { id: true, wechatOpenId: true, wechatSubscribeGrantedAt: true } } } } },
        orderBy: { createdAt: "asc" }, take: 20
      });
      for (const row of rows) {
        const claim = await this.prisma.notificationDelivery.updateMany({
          where: row.status === "PENDING"
            ? { id: row.id, status: "PENDING", nextAttemptAt: { lte: now } }
            : { id: row.id, status: "PROCESSING", processingAt: { lt: reclaimBefore } },
          data: { status: "PROCESSING", processingAt: now, attempts: { increment: 1 } }
        });
        if (!claim.count) continue;
        const attempt = row.attempts + 1, employee = row.notification.employee;
        if (!employee.wechatOpenId || !employee.wechatSubscribeGrantedAt) {
          await this.prisma.notificationDelivery.update({ where: { id: row.id }, data: { status: "SKIPPED", processingAt: null, lastError: "用户未绑定微信或未授权订阅消息" } });
          continue;
        }
        try {
          await this.sendWeChat(employee.wechatOpenId, row.notification.title, row.notification.content);
          await this.prisma.notificationDelivery.update({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date(), processingAt: null, lastError: null } });
          await this.prisma.employee.update({ where: { id: employee.id }, data: { wechatSubscribeGrantedAt: null } });
        } catch (error) {
          const message = error instanceof Error ? error.message : "微信订阅消息发送失败";
          this.cachedToken = undefined;
          if (message.includes("43101")) {
            await this.prisma.notificationDelivery.update({ where: { id: row.id }, data: { status: "SKIPPED", processingAt: null, lastError: message.slice(0, 500) } });
            await this.prisma.employee.update({ where: { id: employee.id }, data: { wechatSubscribeGrantedAt: null } });
          } else {
            await this.prisma.notificationDelivery.update({ where: { id: row.id }, data: {
              status: attempt >= 3 ? "FAILED" : "PENDING", processingAt: null,
              nextAttemptAt: new Date(Date.now() + (attempt === 1 ? 30000 : 120000)), lastError: message.slice(0, 500)
            } });
          }
        }
      }
    } catch {
      // Notification delivery errors must never break business transactions or the API process.
    } finally { this.polling = false; }
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now()) return this.cachedToken.value;
    const url = new URL("https://api.weixin.qq.com/cgi-bin/token");
    url.searchParams.set("grant_type", "client_credential");
    url.searchParams.set("appid", this.config.get<string>("WECHAT_MINI_APP_ID")!);
    url.searchParams.set("secret", this.config.get<string>("WECHAT_MINI_APP_SECRET")!);
    const response = await fetch(url);
    if (!response.ok) throw new Error("获取微信 access_token 失败");
    const result = await response.json() as { access_token?: string; expires_in?: number; errcode?: number; errmsg?: string };
    if (!result.access_token) throw new Error("获取微信 access_token 失败：" + (result.errmsg || result.errcode || "未知错误"));
    this.cachedToken = { value: result.access_token, expiresAt: Date.now() + Math.max(60, (result.expires_in || 7200) - 180) * 1000 };
    return result.access_token;
  }

  private async sendWeChat(openId: string, title: string, content: string) {
    const token = await this.getAccessToken();
    const url = "https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=" + encodeURIComponent(token);
    const data: Record<string, { value: string }> = {};
    const titleKey = this.config.get<string>("WECHAT_TEMPLATE_TITLE_FIELD") || "thing1";
    const contentKey = this.config.get<string>("WECHAT_TEMPLATE_CONTENT_FIELD") || "thing2";
    const timeKey = this.config.get<string>("WECHAT_TEMPLATE_TIME_FIELD") || "time3";
    data[titleKey] = { value: title.slice(0, 20) };
    data[contentKey] = { value: content.slice(0, 20) };
    data[timeKey] = { value: new Date().toISOString().replace("T", " ").slice(0, 16) };
    const payload = { touser: openId, template_id: this.config.get<string>("WECHAT_SUBSCRIBE_TEMPLATE_ID"),
      page: this.config.get<string>("WECHAT_SUBSCRIBE_PAGE") || "pages/notifications/index", data };
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    if (!response.ok) throw new Error("微信订阅消息发送请求失败");
    const result = await response.json() as { errcode?: number; errmsg?: string };
    if (result.errcode !== 0) throw new Error("微信订阅消息发送失败：" + (result.errmsg || result.errcode || "未知错误"));
  }
}
