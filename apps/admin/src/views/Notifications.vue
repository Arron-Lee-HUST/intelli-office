<script setup lang="ts">
import {onMounted,ref} from "vue";
import {api} from "../api";
const rows=ref<any[]>([]),unread=ref(0),error=ref("");
async function refresh(){try{const [r,c]=await Promise.all([api.get("/notifications"),api.get("/notifications/unread-count")]);rows.value=r.data;unread.value=c.data;}catch(e:any){error.value=e?.response?.data?.message||"消息加载失败";}}
async function markRead(item:any){if(item.readAt)return;try{await api.patch("/notifications/"+item.id+"/read");item.readAt=new Date().toISOString();unread.value=Math.max(0,unread.value-1);}catch(e:any){error.value=e?.response?.data?.message||"标记已读失败";}}
async function markAllRead(){try{await api.post("/notifications/read-all");rows.value.forEach(item=>item.readAt=item.readAt||new Date().toISOString());unread.value=0;}catch(e:any){error.value=e?.response?.data?.message||"操作失败";}}
onMounted(refresh);
</script>
<template><div><div class="page-head"><div><h1>消息中心</h1><div class="muted">未读消息 {{unread}} 条</div></div><div><el-button @click="markAllRead">全部已读</el-button><el-button @click="refresh">刷新</el-button></div></div><p class="muted">{{error}}</p><div class="panel"><el-table :data="rows" style="width:100%"><el-table-column label="状态" width="90"><template #default="{row}"><el-tag :type="row.readAt?'info':'primary'">{{row.readAt?"已读":"未读"}}</el-tag></template></el-table-column><el-table-column prop="title" label="标题" min-width="180"/><el-table-column prop="content" label="内容" min-width="260"/><el-table-column label="关联业务" width="150"><template #default="{row}">{{row.businessType||"系统消息"}}</template></el-table-column><el-table-column label="时间" width="180"><template #default="{row}">{{new Date(row.createdAt).toLocaleString()}}</template></el-table-column><el-table-column label="操作" width="100"><template #default="{row}"><el-button link type="primary" :disabled="!!row.readAt" @click="markRead(row)">标为已读</el-button></template></el-table-column></el-table></div></div></template>
