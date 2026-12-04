# API V1

前缀 /api/v1；Bearer JWT；时间使用 ISO-8601；时长统一整数分钟。

| Method | Path | 用途 |
|---|---|---|
| POST | /auth/login | 员工登录 |
| POST/GET | /overtime, /overtime/mine, /overtime | 创建、本人记录、团队/组织查询 |
| POST | /overtime/:id/approve 或 reject | 加班审批 |
| POST | /overtime/:id/withdraw | 撤回加班申请 |
| POST | /overtime/:id/punch-in / punch-out | 原图上传、GPS 定位与服务端水印 |
| GET | /overtime/:id/punches/:punchId/photo | 鉴权查看水印照片 |
| POST/GET | /leave, /leave/mine, /leave | 请假/调休创建、本人及管理范围查询 |
| GET | /leave/balance, /leave/ledger | 本人可用调休余额与流水 |
| GET | /leave/ledger/managed | HR/主管管理范围内额度流水 |
| POST | /leave/:id/decide / withdraw | 审批、撤回和额度释放 |
| GET/POST | /workflows | 流程定义列表和新版本草稿 |
| POST | /workflows/:id/publish | 发布流程版本 |
| GET | /workflows/tasks/mine | 当前审批人待办 |
| GET | /workflows/cc/mine | 抄送给当前用户的流程 |
| POST | /workflows/tasks/:id/act | 同意/驳回并推进流程 |
| POST | /workflows/tasks/:id/transfer | 转交当前审批任务 |
| GET | /organization/tree, /departments, /employees | 组织、部门和人员查询 |
| GET/PUT | /organization/overtime-policy | 查看/更新组织考勤规则（HR/管理员可更新） |
| POST | /organization/departments, /employees | HR 新建部门和员工 |
| PATCH | /organization/employees/:id/status | HR 启停员工 |

## 流程节点配置

每个节点可设置 key、name、approverType、approverValue、mode、when 和 ccEmployeeIds。

- mode：SERIAL（单个处理人）、ALL（所有解析出的审批人同意）、ANY（任一解析出的审批人同意）。
- approverType：DIRECT_MANAGER、DEPARTMENT_MANAGER、EMPLOYEE（逗号分隔员工 ID）、ROLE。
- when：条件字段支持 expectedMinutes、requestedMinutes、dayType、leaveType、project、departmentId、organizationId；操作符支持 EQ、NE、GT、GTE、LT、LTE、IN。
- ccEmployeeIds：有效员工 ID 列表；被抄送人通过 /workflows/cc/mine 查看。
- 审批人缺失时回退 HR/管理员；仍未找到有效审批人则申请提交失败。

组织和员工接口按组织 ID 隔离。完整 RBAC/数据范围、OpenAPI、限流、消息推送和审计检索仍需在生产前补齐。
