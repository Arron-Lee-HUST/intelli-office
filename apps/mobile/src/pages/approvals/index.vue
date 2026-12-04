<script setup lang="ts">
import {ref,onMounted} from "vue";
import {API_BASE} from "../../config";
const tasks=ref<any[]>([]),ccRows=ref<any[]>([]),error=ref("");
function refresh(){
  const token=uni.getStorageSync("office-token");
  uni.request({url:API_BASE+"/workflows/tasks/mine",header:token?{Authorization:"Bearer "+token}:{},success:(r:any)=>{
    if(r.statusCode===200)tasks.value=r.data;else error.value="登录状态失效或没有权限";
  },fail:()=>error.value="无法连接 API"});
  uni.request({url:API_BASE+"/workflows/cc/mine",header:token?{Authorization:"Bearer "+token}:{},success:(r:any)=>{if(r.statusCode===200)ccRows.value=r.data;}});
}
function act(id:string,decision:string){
  const token=uni.getStorageSync("office-token");
  uni.request({url:API_BASE+"/workflows/tasks/"+id+"/act",method:"POST",header:token?{Authorization:"Bearer "+token}:{},data:{decision,comment:decision==="APPROVE"?"同意":"请补充申请信息"},success:(r:any)=>{
    if(r.statusCode>=200&&r.statusCode<300){uni.showToast({title:"已处理",icon:"success"});refresh();}
    else uni.showToast({title:"处理失败，请检查审批任务状态",icon:"none"});
  },fail:()=>uni.showToast({title:"处理失败",icon:"none"})});
}
onMounted(refresh);
</script>
<template><view class="page"><view class="title">我的审批</view><view class="hint">当前指派给你的加班与请假审批任务</view><view v-for="t in tasks" :key="t.id" class="card"><view class="row"><text class="tag">{{t.instance.businessType}}</text><text class="node">{{t.nodeName}}</text></view><view class="name">{{t.application?.employee?.name}}</view><view class="reason">{{t.application?.reason}}</view><view class="buttons"><button size="mini" class="yes" @click="act(t.id,'APPROVE')">同意</button><button size="mini" class="no" @click="act(t.id,'REJECT')">驳回</button></view></view><view v-if="!tasks.length" class="empty">{{error||"暂无待办审批"}}</view><view class="section">抄送给我</view><view v-for="c in ccRows" :key="c.id" class="card cc"><view class="row"><text class="tag">{{c.instance.businessType}}</text><text class="node">{{c.application?.status}}</text></view><view class="reason">{{c.application?.reason}}</view></view><view v-if="!ccRows.length" class="empty small">暂无抄送记录</view><button class="refresh" @click="refresh">刷新</button></view></template>
<style scoped>.page{padding:28rpx}.title{font-size:38rpx;font-weight:700}.hint{color:#8995a8;font-size:23rpx;margin:12rpx 0 24rpx}.card{background:white;padding:24rpx;border-radius:18rpx;margin-bottom:18rpx}.row{display:flex;justify-content:space-between}.tag{background:#edf1ff;color:#586fd1;border-radius:20rpx;padding:6rpx 14rpx;font-size:20rpx}.node{color:#77849a;font-size:22rpx}.name{font-size:28rpx;font-weight:600;margin-top:18rpx}.reason{color:#7a879a;font-size:23rpx;margin:12rpx 0}.buttons{display:flex;justify-content:flex-end;gap:12rpx}.yes{background:#536fda;color:white}.no{background:#f7ebeb;color:#b44b4b}.empty{text-align:center;color:#98a3b3;padding:60rpx}.empty.small{padding:20rpx}.section{font-size:28rpx;font-weight:700;margin:28rpx 0 14rpx}.cc{border:1px solid #e8edf4}.refresh{background:white;margin-top:24rpx}</style>