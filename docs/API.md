# API V1

前缀 /api/v1；Bearer JWT；时间 ISO-8601；时长使用整数分钟。

| Method | Path | 用途 |
|---|---|---|
| POST | /auth/login | 员工登录 |
| POST/GET | /overtime, /overtime/mine, /overtime | 创建、本人记录、团队/组织查询 |
| POST | /overtime/:id/approve 或 reject | 加班审批 |
| POST | /overtime/:id/withdraw | 撤回加班申请 |
| POST | /overtime/:id/punch-in / punch-out | 原图上传、GPS 定位与服务端水印 |
| GET | /overtime/:id/punches/:punchId/photo | 鉴权查看水印照片 |
| POST/GET | /leave, /leave/mine, /leave | 请假/调休创建、本人及管理范围查询 |
| GET | /leave/balance, /leave/ledger | 本人可用调休余额与不可变流水 |
| GET | /leave/ledger/managed | HR/主管可见范围内额度流水 |
| POST | /leave/:id/decide / withdraw | 审批、撤回和额度释放 |
| GET/POST | /workflows | 流程定义列表和新版本草稿 |
| POST | /workflows/:id/publish | 发布流程版本 |
| GET | /workflows/tasks/mine | 当前审批人待办 |
| POST | /workflows/tasks/:id/act | 同意/驳回并推进流程 |
| GET | /organization/tree, /departments, /employees | 组织、部门和人员查询 |
| POST | /organization/departments, /employees | HR 新建部门和员工 |
| PATCH | /organization/employees/:id/status | HR 启停员工 |

组织和员工接口受组织 ID 隔离。完整 RBAC/数据范围、OpenAPI、接口限流和审计查询仍需补齐后再生产发布。
