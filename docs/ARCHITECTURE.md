# 架构与信任边界

Admin: Vue 3 + TypeScript + Vite + Element Plus。Mobile: uni-app + Vue 3，一套页面构建微信小程序与 H5。API: NestJS + Prisma。Database: PostgreSQL。开发照片存本地私有目录，生产替换为 OSS/S3/COS 私有桶和短期授权 URL。Contracts 存放共享类型。

核心领域：Organization -> Department -> Employee -> Role；OvertimeApplication -> AttendancePunch x2 -> CompTimeLot -> CompTimeAllocation -> LeaveApplication；WorkflowDefinition(version) -> WorkflowInstance(snapshot) -> ApprovalTask；AuditLog 记录关键变更。

事务边界：申请与流程实例同事务；调休额度锁定/分配与申请同事务；审批通过时批次余额更新、分配状态和申请状态同事务。照片水印、打卡服务器时间、审批人解析、时长核算和额度更新均由服务端决定。

安全：客户端只采集照片/定位，不决定时间和额度。照片不公开访问；生产启用 HTTPS、JWT 密钥托管、登录限流、RBAC/数据范围、导出审计、备份恢复。GPS 存在漂移和模拟风险，需围栏和 HR 异常复核。
