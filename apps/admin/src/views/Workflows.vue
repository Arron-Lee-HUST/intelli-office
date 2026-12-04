<script setup lang="ts">
import {onMounted,ref} from "vue";
import {api} from "../api";
const rows=ref<any[]>([]),tasks=ref<any[]>([]),ccRows=ref<any[]>([]),name=ref("加班审批流程"),businessType=ref("OVERTIME"),message=ref("");
const nodes=ref('[\n  {"key":"manager","name":"直属主管审批","approverType":"DIRECT_MANAGER","mode":"SERIAL"},\n  {"key":"hr","name":"部门/HR 会签（示例）","approverType":"ROLE","approverValue":"HR","mode":"ALL","when":{"field":"expectedMinutes","operator":"GTE","value":240},"ccEmployeeIds":[]}\n]');
async function refresh(){try{const [r,t,c]=await Promise.all([api.get("/workflows"),api.get("/workflows/tasks/mine"),api.get("/workflows/cc/mine")]);rows.value=r.data;tasks.value=t.data;ccRows.value=c.data;}catch(e:any){message.value=e?.response?.data?.message||"加载失败";}}
async function create(){try{await api.post("/workflows",{name:name.value,businessType:businessType.value,nodes:JSON.parse(nodes.value)});message.value="流程草稿已创建";await refresh();}catch(e:any){message.value=e?.response?.data?.message||"创建失败，请检查 JSON 和权限";}}
async function publish(id:string){try{await api.post("/workflows/"+id+"/publish");message.value="发布成功";await refresh();}catch(e:any){message.value=e?.response?.data?.message||"发布失败";}}
async function act(id:string,decision:"APPROVE"|"REJECT"){try{await api.post("/workflows/tasks/"+id+"/act",{decision,comment:decision==="APPROVE"?"同意":"请补充或调整申请内容"});message.value="审批已处理";await refresh();}catch(e:any){message.value=e?.response?.data?.message||"审批失败";}}
async function transfer(id:string){const target=window.prompt("请输入被转交员工的 ID");if(!target)return;const comment=window.prompt("请输入转交原因");if(!comment)return;try{await api.post("/workflows/tasks/"+id+"/transfer",{toEmployeeId:target,comment});message.value="审批任务已转交";await refresh();}catch(e:any){message.value=e?.response?.data?.message||"转交失败";}}
onMounted(refresh);
</script>
<template>
<div class="page-head"><div><h1>审批流程</h1><div class="muted">流程版本、顺序/会签/或签、条件节点、抄送与审批待办</div></div><el-button @click="refresh">刷新</el-button></div>
<div class="grid-2">
  <div class="panel"><div class="panel-title">新建流程版本</div><el-form label-position="top">
    <el-form-item label="流程名称"><el-input v-model="name"/></el-form-item>
    <el-form-item label="业务类型"><el-select v-model="businessType"><el-option label="加班" value="OVERTIME"/><el-option label="请假" value="LEAVE"/></el-select></el-form-item>
    <el-form-item label="流程节点 JSON"><el-input v-model="nodes" type="textarea" :rows="12"/></el-form-item>
    <div class="muted">mode：SERIAL（单人依次）、ALL（所有审批人同意）、ANY（任一审批人同意）。when 支持 EQ/NE/GT/GTE/LT/LTE/IN 条件；ccEmployeeIds 填写抄送员工 ID。</div>
    <el-button type="primary" style="margin-top:14px" @click="create">保存草稿</el-button><p class="muted">{{message}}</p>
  </el-form></div>
  <div class="panel"><div class="panel-title">流程版本</div><div v-for="r in rows" :key="r.id" style="padding:14px 0;border-bottom:1px solid #edf0f5"><strong>{{r.name}}</strong><p class="muted">{{r.businessType}} · V{{r.version}} · {{r.enabled?"已发布":"草稿"}}</p><el-button v-if="!r.enabled" size="small" @click="publish(r.id)">发布</el-button><span v-else class="tag success">当前生效</span></div><div v-if="!rows.length" class="empty">暂无流程</div></div>
</div>
<div class="panel" style="margin-top:18px"><div class="panel-title">待我审批</div><table class="simple-table"><thead><tr><th>业务类型</th><th>节点</th><th>申请人</th><th>申请详情</th><th>操作</th></tr></thead><tbody><tr v-for="t in tasks" :key="t.id"><td>{{t.instance.businessType}}</td><td>{{t.nodeName}}</td><td>{{t.application?.employee?.name}}</td><td>{{t.application?.reason}}</td><td><el-button size="small" type="success" @click="act(t.id,'APPROVE')">同意</el-button><el-button size="small" type="danger" @click="act(t.id,'REJECT')">驳回</el-button><el-button size="small" @click="transfer(t.id)">转交</el-button></td></tr><tr v-if="!tasks.length"><td colspan="5" class="empty">暂无待办审批</td></tr></tbody></table></div>
<div class="panel" style="margin-top:18px"><div class="panel-title">抄送给我</div><table class="simple-table"><thead><tr><th>业务类型</th><th>申请内容</th><th>申请人 ID</th><th>状态</th><th>抄送时间</th></tr></thead><tbody><tr v-for="c in ccRows" :key="c.id"><td>{{c.instance.businessType}}</td><td>{{c.application?.reason}}</td><td>{{c.application?.employeeId}}</td><td>{{c.application?.status}}</td><td>{{new Date(c.createdAt).toLocaleString()}}</td></tr><tr v-if="!ccRows.length"><td colspan="5" class="empty">暂无抄送记录</td></tr></tbody></table></div>
</template>