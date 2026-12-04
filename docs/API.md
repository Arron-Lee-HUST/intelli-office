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
| GET | /organization/tree, /departments | 当前组织部门列表/组织树 |
| GET | /organization/employees | HR/管理员查看员工档案（返回字段白名单，不包含密码哈希） |
| GET/POST | /organization/roles | HR/管理员查看或创建角色 |
| PATCH | /organization/employees/:id/roles | HR/管理员配置员工角色 |
| GET | /organization/audit-logs | HR/管理员查看当前组织审计日志 |
| GET/PUT | /organization/overtime-policy | 查看/更新组织考勤规则（HR/管理员可更新） |
| POST | /organization/departments, /employees | HR 新建部门和员工 |
| PATCH | /organization/employees/:id/status | HR 启停员工 |

## 流程节点配置

每个节点可设置 key、name、approverType、approverValue、mode、when 和 ccEmployeeIds。

- mode：SERIAL（顺序节点单人处理）、ALL（所有解析出的审批人同意）、ANY（任一审批人同意）。
- approverType：DIRECT_MANAGER、DEPARTMENT_MANAGER、EMPLOYEE（逗号分隔员工 ID）、ROLE。
- when：条件字段支持 expectedMinutes、requestedMinutes、dayType、leaveType、project、departmentId、organizationId；操作符支持 EQ、NE、GT、GTE、LT、LTE、IN。
- ccEmployeeIds：有效员工 ID 列表；被抄送人通过 /workflows/cc/mine 查看。
- 审批人缺失时回退 HR/管理员；仍未找到有效审批人则申请提交失败。
- 转交必须填写原因，只允许转给同组织在职员工，不允许转给申请人。

## 考勤规则
HR 可维护定位精度阈值、圆形办公围栏、提前签到分钟、固定休息扣除分钟、取整单位、三类加班倍率和额度有效期。围栏坐标使用与移动端定位相同的 GCJ-02 坐标系。倍率只影响调休入账分钟，不等同于工资/法定加班费核算。

员工管理、团队查询和照片查看根据组织、角色、直属主管及部门负责人范围限制。完整菜单级 RBAC、消息推送和生产对象存储仍需补充后再全面上线。
