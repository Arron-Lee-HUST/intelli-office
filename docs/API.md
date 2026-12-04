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
| POST | /leave/preview | 按组织工作日历/时段计算请假预估分钟与年度拆分 |
| POST/GET | /leave, /leave/mine, /leave | 请假/调休创建、本人及管理范围查询 |
| GET | /leave/balance, /leave/ledger | 本人可用调休、年假余额与调休流水 |
| GET | /leave/annual-balance?year=YYYY | 本人指定年度年假余额 |
| GET | /leave/annual-balances?year=YYYY | HR 查看全员年度年假额度 |
| PUT | /leave/annual-balances/:employeeId | HR 调整员工年度年假总分钟数并记流水 |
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
| GET/PUT | /organization/leave-policy | 查看/更新每日上午/下午请假工作时段（HR/管理员可更新） |
| GET | /notifications, /notifications/unread-count | 消息列表和未读数 |
| PATCH/POST | /notifications/:id/read, /notifications/read-all | 单条或全部标记已读 |
| GET | /notifications/wechat/config | 查询微信订阅模板是否已配置 |
| POST | /notifications/wechat/bind | 使用微信 login code 绑定当前员工微信 |
| POST | /notifications/wechat/subscription | 登记用户对订阅消息的一次性授权 |
| GET | /organization/calendar | 查询当前组织工作日历 |
| PUT | /organization/calendar | HR/管理员添加或更新特殊日期类别 |
| DELETE | /organization/calendar/:date | HR/管理员删除某天日历设置 |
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

## 考勤规则和工作日历

HR 可维护定位精度阈值、圆形办公围栏、提前签到分钟、固定休息扣除分钟、取整单位、三类加班倍率和调休额度有效期。工作日历可按日期配置 WORKDAY（补班）、REST_DAY（休息日）、HOLIDAY（法定节假日）。员工提交加班时由服务端按组织时区判定日期类别：先查日历覆盖，未配置则周末默认为 REST_DAY、周一至周五默认为 WORKDAY。客户端不能传入日期类别。V1 一笔加班申请不得跨组织本地自然日，跨日加班应拆分申请。

围栏坐标使用与移动端定位相同的 GCJ-02 坐标系。倍率只影响调休入账分钟，不等同于工资/法定加班费核算。

员工管理、团队查询和照片查看根据组织、角色、直属主管及部门负责人范围限制。完整菜单级 RBAC、通知自动提醒/超时升级和生产对象存储仍需补充后再全面上线。
