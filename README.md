# Intelli Office

智慧办公系统（第一版）：加班申请与审批、加班签到/签退、加班调休、组织架构及可配置审批流。

## Monorepo

- `apps/api`: NestJS + Prisma + PostgreSQL API
- `apps/admin`: Vue 3 + TypeScript + Vite + Element Plus 管理端
- `apps/mobile`: uni-app + Vue 3 + TypeScript，统一构建微信小程序与 H5
- `packages/contracts`: 前后端共享 DTO、枚举与接口契约
- `docs`: 产品需求、业务规则、架构、接口及部署文档

## 第一版核心业务

1. 加班申请：提交预计起止时间、事由、项目/地点和附件；按配置流程审批。
2. 加班考勤：移动端开始签到、结束签退；拍摄现场照片、采集定位与精度，服务端生成带用户、服务器时间、经纬度/地址水印的留档图片。
3. 加班时长：按审批通过的申请与有效考勤计算实际时长，经规则扣除休息时间/舍入后生成加班额度台账。
4. 加班调休：提交前校验可用额度；提交时冻结额度，审批通过后正式扣减；撤回/驳回释放冻结额度。
5. 请假申请：普通请假与加班调休分开建模；调休不得超过可用额度，支持多笔额度 FIFO 消耗及逐笔追溯。
6. 组织架构：组织、部门树、员工、直属主管、岗位角色与账号权限。
7. 审批配置：按业务类型配置流程版本、审批节点、审批人解析规则、会签/或签、抄送及启停；申请提交时固化流程快照。

## 技术方案

采用 pnpm workspace。管理端和移动端共享 `packages/contracts` 中的业务枚举与类型；API 使用 NestJS、Prisma、PostgreSQL。上传照片使用对象存储适配层，开发环境可使用本地存储；正式环境应配置私有桶、短期签名 URL 和访问鉴权。

## 本地开发（配置文件完成后）

1. 安装 Node.js LTS、pnpm、Docker。
2. 复制各应用的 `.env.example` 为 `.env` 并配置数据库、JWT 与对象存储参数。
3. `pnpm install`
4. `docker compose up -d postgres`
5. `pnpm db:generate && pnpm db:migrate && pnpm db:seed`
6. `pnpm dev`

详细需求与业务口径见 `docs/PRD.md`、`docs/BUSINESS_RULES.md`；接口与架构见 `docs/ARCHITECTURE.md`、`docs/API.md`。
