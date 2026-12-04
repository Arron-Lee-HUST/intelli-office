<script setup lang="ts">
import {onMounted,ref} from "vue";
import {api} from "../api";
const rows=ref<any[]>([]),balance=ref<any>({}),ledger=ref<any[]>([]),error=ref("");
async function refresh(){try{const [r,b,l]=await Promise.all([api.get("/leave"),api.get("/leave/balance"),api.get("/leave/ledger/managed")]);rows.value=r.data;balance.value=b.data;ledger.value=l.data;}catch(e:any){error.value=e?.response?.data?.message||"加载失败";}}
async function decide(id:string,decision:"APPROVE"|"REJECT"){try{await api.post("/leave/"+id+"/decide",{decision,comment:decision==="APPROVE"?"同意":"不符合请假审批要求"});await refresh();}catch(e:any){error.value=e?.response?.data?.message||"审批失败";}}
onMounted(refresh);
const labels:Record<string,string>={ANNUAL:"年假",SICK:"病假",PERSONAL:"事假",COMP_TIME:"加班调休"};
const ledgerLabels:Record<string,string>={CREDIT:"加班入账",RESERVE:"调休冻结",RELEASE:"释放冻结",DEBIT:"调休扣减",ADJUST:"人工调整"};
</script>
<template><div class="page-head"><div><h1>请假与调休</h1><div class="muted">审批管理与加班调休额度核对</div></div><el-button @click="refresh">刷新</el-button></div>
<div class="stats"><div class="stat-card"><div class="stat-label">当前账号可用额度</div><div class="stat-value">{{(balance.availableMinutes/60||0).toFixed(1)}}h</div><div class="stat-note">未过期额度</div></div><div class="stat-card"><div class="stat-label">冻结额度</div><div class="stat-value">{{(balance.reservedMinutes/60||0).toFixed(1)}}h</div><div class="stat-note">审批中的调休</div></div><div class="stat-card"><div class="stat-label">累计已消耗</div><div class="stat-value">{{(balance.consumedMinutes/60||0).toFixed(1)}}h</div><div class="stat-note">已批准调休</div></div><div class="stat-card"><div class="stat-label">申请记录</div><div class="stat-value">{{rows.length}}</div><div class="stat-note">管理范围内</div></div></div>
<div class="panel"><div class="panel-title">请假申请</div><p class="muted">{{error}}</p><table class="simple-table"><thead><tr><th>员工</th><th>类型</th><th>时间</th><th>时长</th><th>状态</th><th>操作</th></tr></thead><tbody>
<tr v-for="r in rows" :key="r.id"><td>{{r.employee?.name}}</td><td>{{labels[r.leaveType]||r.leaveType}}</td><td>{{new Date(r.startAt).toLocaleString()}} — {{new Date(r.endAt).toLocaleString()}}</td><td>{{r.requestedMinutes}} 分钟</td><td>{{r.status}}</td><td v-if="r.status==='PENDING'"><el-button size="small" type="success" @click="decide(r.id,'APPROVE')">同意</el-button><el-button size="small" type="danger" @click="decide(r.id,'REJECT')">驳回</el-button></td><td v-else>—</td></tr>
<tr v-if="!rows.length"><td colspan="6" class="empty">暂无记录或没有管理权限</td></tr></tbody></table></div>
<div class="panel" style="margin-top:18px"><div class="panel-title">加班调休额度流水</div><table class="simple-table"><thead><tr><th>员工</th><th>操作类型</th><th>分钟</th><th>关联加班申请</th><th>关联请假申请</th><th>说明</th><th>时间</th></tr></thead><tbody>
<tr v-for="item in ledger" :key="item.id"><td>{{item.employee?.name||item.employeeId}}</td><td>{{ledgerLabels[item.type]||item.type}}</td><td>{{item.minutes}}</td><td>{{item.overtimeId||"—"}}</td><td>{{item.leaveId||"—"}}</td><td>{{item.note||"—"}}</td><td>{{new Date(item.createdAt).toLocaleString()}}</td></tr>
<tr v-if="!ledger.length"><td colspan="7" class="empty">暂无额度流水</td></tr></tbody></table></div>
</template>