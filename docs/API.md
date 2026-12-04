# API V1

前缀 /api/v1；Bearer JWT；时间为 ISO-8601；时长统一整数分钟。

| Method | Path | 用途 |
|---|---|---|
| POST | /auth/login | 员工登录 |
| POST/GET | /overtime, /overtime/mine | 加班申请、本人记录 |
| POST | /overtime/:id/approve | 主管批准 |
| POST | /overtime/:id/punch-in | 现场签到，multipart photo + 经纬度 |
| POST | /overtime/:id/punch-out | 现场签退，multipart photo + 经纬度 |
| POST/GET | /leave, /leave/mine | 请假/调休与本人记录 |
| POST | /leave/:id/decide | 审批请假 |
| POST | /leave/:id/withdraw | 撤回及释放调休冻结 |
| GET/POST | /workflows | 查看/创建流程定义版本 |
| POST | /workflows/:id/publish | 发布流程版本 |

组织、人员、额度台账、报表、审计和完整流程运行时 API 持续扩展。正式发布前补充 OpenAPI、集成测试、数据权限守卫、限流和日志追踪。
