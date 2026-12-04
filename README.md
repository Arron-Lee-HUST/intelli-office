# Intelli Office

智慧办公系统 V1：加班申请、审批、现场签到/签退、加班调休、组织架构与审批流程配置。

## 技术栈与目录
- apps/api：NestJS + Prisma + PostgreSQL
- apps/admin：Vue 3 + TypeScript + Vite + Element Plus
- apps/mobile：uni-app + Vue 3，构建微信小程序和 H5
- packages/contracts：前后端共享类型
- docs：PRD、业务规则、架构、API、安全设计和移动端部署说明

## 本地启动
1. 安装 Node.js LTS、pnpm 9、Docker。
2. 复制根目录 .env.example 为 apps/api/.env，修改数据库与 JWT 配置。
3. 启动数据库：`docker compose up -d postgres`
4. 安装依赖：`pnpm install`
5. 生成 Prisma Client：`pnpm db:generate`
6. 同步开发数据库：`pnpm db:push`
7. 初始化演示管理员：`pnpm db:seed`
8. 启动 API：`pnpm --filter @intelli-office/api dev`
9. 另开终端启动管理端：`pnpm --filter @intelli-office/admin dev`
10. 移动端 H5：`pnpm --filter @intelli-office/mobile dev:h5`；微信小程序：`pnpm --filter @intelli-office/mobile dev:mp-weixin`

演示账号由 SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD 配置，默认值仅供本地开发，首次使用后请修改。管理端访问 /login 登录。移动端 API 地址通过 apps/mobile/.env 中的 VITE_API_BASE_URL 配置。小程序请替换 manifest.json 中的 AppID，并配置 HTTPS 合法域名、隐私声明和定位权限。详细要求见 docs/MOBILE_DEPLOYMENT.md。

## 业务口径
采用开始签到与结束签退。水印由服务端生成，使用服务器时间和客户端定位。调休申请提交时锁定额度批次，审批通过后消耗，驳回或撤回释放。生产环境必须启用私有对象存储、HTTPS、RBAC/数据范围、审计及密钥托管。

详细需求见 docs/PRD.md、docs/BUSINESS_RULES.md、docs/ARCHITECTURE.md、docs/API.md 与 docs/SECURITY.md。
