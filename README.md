# Intelli Office

智慧办公系统：加班申请/审批、现场签到/签退、调休额度、请假、组织架构和可配置审批流程。

## 技术栈
- API：NestJS + Prisma + PostgreSQL
- Web 管理端：Vue 3 + TypeScript + Vite + Element Plus
- 移动端：uni-app + Vue 3（微信小程序和 H5）
- 图像：Sharp 服务端生成照片水印
- 工作流：版本化流程、顺序/会签/或签、条件节点、抄送和转交
- 请假：组织时区与工作日历核算、年假年度额度台账、调休 FIFO 冻结/扣减/释放
- 通知：站内消息中心、审批事件通知、可选微信小程序订阅消息（异步重试）

## 本地启动
1. 安装 Node.js 22、pnpm 9、Docker。
2. 复制根目录 .env.example 为 apps/api/.env。
3. 生成独立 JWT 密钥：`openssl rand -base64 48`，将结果填入 apps/api/.env 的 JWT_SECRET。API 会拒绝示例占位符或长度不足的密钥。
4. 启动 PostgreSQL：`docker compose up -d postgres`
5. 安装依赖：`pnpm install`
6. 生成 Prisma Client：`pnpm db:generate`
7. 同步本地开发数据库：`pnpm db:push`
8. 初始化管理员：`pnpm db:seed`
9. 启动 API：`pnpm --filter @intelli-office/api dev`
10. 启动 Web 管理端：`pnpm --filter @intelli-office/admin dev`
11. 启动 H5：`pnpm --filter @intelli-office/mobile dev:h5`；微信小程序：`pnpm --filter @intelli-office/mobile dev:mp-weixin`

本地管理员账号由 SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD 配置，默认密码只用于本地开发。管理端登录路径为 /login。移动端 API 地址通过 apps/mobile/.env 中的 VITE_API_BASE_URL 配置。

## 测试与构建
- API 单元测试：`pnpm --filter @intelli-office/api test`
- Prisma Client：`pnpm db:generate`
- API 构建：`pnpm --filter @intelli-office/api build`
- 管理端构建：`pnpm --filter @intelli-office/admin build`
- H5 构建：`pnpm --filter @intelli-office/mobile build:h5`
- 微信小程序构建：`pnpm --filter @intelli-office/mobile build:mp-weixin`
- API 单元测试包含请假核算规则：`pnpm --filter @intelli-office/api test`

## 业务规则
加班采用开始签到 + 结束签退。服务端生成含服务器时间和 GPS 信息的水印照片。实际加班分钟受审批时间窗、定位精度、圆形办公围栏、休息扣除、取整和工作日历倍率规则约束。工作日历由 HR 维护，客户端不能自行选择节假日类别。调休按到期日 FIFO 冻结来源批次，审批通过扣减，驳回/撤回释放。

上线前请配置 HTTPS、小程序 AppID 和合法域名、隐私声明、私有对象存储、正式密钥和数据权限策略。详细要求见 docs/PRD.md、docs/BUSINESS_RULES.md、docs/IMPLEMENTATION_STATUS.md 和 docs/MOBILE_DEPLOYMENT.md。

## 请假与年假规则
请假时长按组织时区、HR 工作日历和每日工作时段计算。默认上午 09:00–12:00、下午 13:00–18:00；工作日计算与实际工作时段的交集，休息日和节假日不计，HR 配置的补班日计入。小程序可通过 `POST /api/v1/leave/preview` 预估，最终提交仍由服务端重新核算并保存规则快照。支持跨自然日及跨年度申请，单次最多 366 个组织本地自然日。
年假余额由 HR 按员工/年度设置，存储单位为分钟；提交时按年份冻结，审批通过扣减，驳回/撤回释放，并记录不可变流水。调休继续按到期日 FIFO 冻结。病假和事假暂只核算时长，不自动引入扣薪或病假凭证政策；个人轮班、跨夜班和多班次暂不支持。

## 消息与微信订阅通知
审批提交、待办分配、抄送、转交、撤回、批准和驳回会生成站内消息。消息中心支持未读数、单条已读和全部已读。微信订阅消息为可选能力：服务端配置 `WECHAT_MINI_APP_ID`、`WECHAT_MINI_APP_SECRET`、`WECHAT_SUBSCRIBE_TEMPLATE_ID` 和模板字段 key；员工在微信小程序消息中心完成微信绑定并主动授权后，系统写入投递队列，后台重试最多 3 次。微信订阅授权为一次性授权，成功发送后需再次授权才能发送下一条。未配置微信参数或用户未授权时，站内消息仍正常工作。
现有数据库升级请执行 `apps/api/prisma/upgrade/20261204_leave_and_notifications.sql`；新建本地数据库继续执行 `pnpm db:push`。
