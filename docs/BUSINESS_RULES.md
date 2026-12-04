# 业务规则与状态机

## 加班
申请 PENDING -> APPROVED / REJECTED / WITHDRAWN；批准后允许 CHECK_IN -> CHECK_OUT -> COMPLETED；异常进入 REVIEW_REQUIRED。预计时长仅作审批上限。完整有效签退后生成 CompTimeLot。有效分钟由服务端时间差、审批时间窗、休息扣除和 HR 取整规则计算。

## 考勤
每申请最多一条有效 CHECK_IN 和 CHECK_OUT。签退必须晚于签到。服务器时间为准。定位阈值和围栏由组织配置。管理员补录/更正须记录原始值、原因、操作者和时间。

## 调休台账
批次字段 totalMinutes、reservedMinutes、consumedMinutes、expiresAt。可用=total-reserved-consumed；过期批次不可用。申请提交时按到期日 FIFO 锁定批次并创建 RESERVED 分配。通过时 reserved 减、consumed 加；驳回/撤回时 reserved 减、allocation -> RELEASED。上述操作同一数据库事务、要求幂等。

## 审批
流程定义发布后不可编辑，编辑生成新版本。提交时保存流程 ID、版本和完整节点快照。任务只允许指派审批人处理，状态必须为 PENDING。驳回必须填写原因。人员离职/停用和空审批人必须进入备用审批人规则。

## 默认建议（企业上线前确认）
分钟为存储单位；展示小时/分钟；默认向下取整到分钟；额度有效期空值表示不过期；定位精度建议不高于 100 米；围栏默认关闭。加班倍率、有效期、节假日认定和休息扣除由企业制度配置，不在程序中预设。
