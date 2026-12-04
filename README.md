# Intelli Office

智慧办公系统：加班申请/审批、加班现场签到、调休额度、请假、组织架构和流程配置。

## 技术栈
- API：NestJS + Prisma + PostgreSQL
- Web 管理端：Vue 3 + TypeScript + Vite + Element Plus
- 移动端：uni-app + Vue 3（微信小程序和 H5）
- 图像：Sharp 服务端生成照片水印
- 工作流：版本化流程定义、顺序/会签/或签、条件节点、抄送和转交

## 本地启动
1. 安装 Node.js 22、pnpm 9、Docker。
2. 复制根目录 .env.example 为 apps/api/.env，修改 DATABASE_URL、JWT_SECRET 等配置。
3. 启动 PostgreSQL：docker compose up -d postgres
4. 安装依赖：pnpm install
5. 生成 Prisma Client：pnpm db:generate
6. 同步开发库：pnpm db:push
7. 初始化本地管理员：pnpm db:seed
8. 启动 API：pnpm --filter @intelli-office/api dev
9. 启动 Web 管理端：pnpm --filter @intelli-office/admin dev
10. 启动 H5：pnpm --filter @intelli-office/mobile dev:h5；启动小程序：pnpm --filter @intelli-office/mobile dev:mp-weixin

本地管理员默认账号由 SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD 环境变量配置，默认值只用于本地开发。管理端登录路径为 /login。移动端 API 地址通过 apps/mobile/.env 中的 VITE_API_BASE_URL 配置。

## 测试与构建
- API 单元测试：pnpm --filter @intelli-office/api test
- API 构建：pnpm --filter @intelli-office/api build
- 管理端构建：pnpm --filter @intelli-office/admin build
- H5 构建：pnpm --filter @intelli-office/mobile build:h5

## 业务规则
加班采用开始签到 + 结束签退。服务端生成含服务器时间和 GPS 信息的水印照片。实际加班分钟受审批时间窗、定位精度、办公围栏、休息扣除、取整和日期倍率规则约束。调休按到期日 FIFO 冻结来源批次，审批通过扣减，驳回/撤回释放。

上线前请配置 HTTPS、小程序 AppID 和合法域名、隐私声明、私有对象存储、正式密钥和权限策略。更详细需求与未完成边界见 docs/PRD.md、docs/BUSINESS_RULES.md、docs/IMPLEMENTATION_STATUS.md、docs/MOBILE_DEPLOYMENT.md。
