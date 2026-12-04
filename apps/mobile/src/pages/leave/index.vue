<script setup lang="ts">
import {ref,computed,onMounted,watch} from "vue";
import {API_BASE} from "../../config";
const type=ref("COMP_TIME"),startAt=ref(""),endAt=ref(""),reason=ref(""),balance=ref<any>(null),busy=ref(false),preview=ref<any>(null),previewError=ref("");
const minutes=computed(()=>preview.value?.requestedMinutes||0);
watch([startAt,endAt],()=>{preview.value=null;previewError.value="";});
function calculatePreview(){
  if(!startAt.value||!endAt.value){uni.showToast({title:"请先填写起止时间",icon:"none"});return;}
  const token=uni.getStorageSync("office-token");
  if(!token){uni.showToast({title:"请先登录后计算时长",icon:"none"});return;}
  busy.value=true;
  uni.request({url:API_BASE+"/leave/preview",method:"POST",header:{Authorization:"Bearer "+token},data:{startAt:startAt.value,endAt:endAt.value},success:(r:any)=>{
    if(r.statusCode===200){preview.value=r.data;previewError.value="";}else{preview.value=null;previewError.value=Array.isArray(r.data?.message)?r.data.message[0]:(r.data?.message||"时长计算失败");}
  },fail:()=>{preview.value=null;previewError.value="无法连接服务，请检查网络";},complete:()=>busy.value=false});
}
const insufficient=computed(()=>{
  if(!balance.value)return false;
  if(type.value==="COMP_TIME")return minutes.value>balance.value.availableMinutes;
  if(type.value==="ANNUAL")return minutes.value>(balance.value.annualLeave?.availableMinutes??0);
  return false;
});
function loadBalance(){
  const token=uni.getStorageSync("office-token");if(!token)return;
  uni.request({url:API_BASE+"/leave/balance",header:{Authorization:"Bearer "+token},success:(r:any)=>{if(r.statusCode===200)balance.value=r.data;}});
}
function submit(){
  if(!startAt.value||!endAt.value||!reason.value){uni.showToast({title:"请检查申请信息和时间范围",icon:"none"});return;}
  if(!preview.value){uni.showToast({title:"请先计算预计请假时长",icon:"none"});return;}
  if(minutes.value<=0){uni.showToast({title:"申请时间内没有可计入的工作时段",icon:"none"});return;}
  if(insufficient.value){uni.showToast({title:type.value==="ANNUAL"?"申请时长超过当前年度年假可用额度":"申请时长超过当前可用加班调休额度",icon:"none"});return;}
  const token=uni.getStorageSync("office-token");
  if(!token){uni.showModal({title:"需要登录",content:"请先登录企业账号再提交申请。",success:r=>{if(r.confirm)uni.navigateTo({url:"/pages/login/index"});}});return;}
  busy.value=true;
  uni.request({url:API_BASE+"/leave",method:"POST",header:{Authorization:"Bearer "+token},data:{leaveType:type.value,startAt:startAt.value,endAt:endAt.value,reason:reason.value},success:(r:any)=>{
    if(r.statusCode===201||r.statusCode===200){uni.showModal({title:"申请已提交",content:"申请编号："+r.data.id,showCancel:false,success:()=>uni.navigateBack()});loadBalance();}
    else uni.showToast({title:Array.isArray(r.data?.message)?r.data.message[0]:(r.data?.message||"提交失败"),icon:"none"});
  },fail:()=>uni.showToast({title:"无法连接服务，请检查网络",icon:"none"}),complete:()=>busy.value=false});
}
onMounted(loadBalance);
</script>
<template><view class="page"><view class="title">请假 / 加班调休</view><view class="card">
  <view class="field"><text>请假类型</text><picker :range="['加班调休','年假','病假','事假']" @change="e=>type=['COMP_TIME','ANNUAL','SICK','PERSONAL'][Number(e.detail.value)]"><view>{{({COMP_TIME:"加班调休",ANNUAL:"年假",SICK:"病假",PERSONAL:"事假"} as Record<string,string>)[type]}}</view></picker></view>
  <view v-if="type==='COMP_TIME'" class="balance">可用调休额度：{{balance?(balance.availableMinutes/60).toFixed(1)+' 小时':"登录后查询"}}</view>
  <view v-if="type==='ANNUAL'" class="balance">年度年假可用：{{balance?((balance.annualLeave?.availableMinutes||0)/60).toFixed(1)+' 小时':"登录后查询"}} · {{balance?.annualLeave?.year||new Date().getFullYear()}} 年</view>
  <view class="field"><text>开始时间（含时区）</text><input v-model="startAt" placeholder="2026-12-05T09:00:00+08:00"/></view>
  <view class="field"><text>结束时间（含时区）</text><input v-model="endAt" placeholder="2026-12-05T18:00:00+08:00"/></view>
  <view class="field"><text>申请时长</text><view>{{preview?Math.floor(minutes/60)+"小时"+minutes%60+"分钟":"请根据组织工作日历计算"}}</view><button size="mini" @click="calculatePreview" :loading="busy">计算预计时长</button><view v-if="previewError" class="error">{{previewError}}</view><view v-if="preview" class="preview-note">工作时段按组织规则计算 · {{preview.days.filter((d:any)=>d.minutes>0).length}} 个计入工作日</view></view>
  <view class="field"><text>请假事由</text><textarea v-model="reason" placeholder="请填写申请原因"/></view>
</view><view v-if="insufficient" class="error">申请时长超过当前可用加班调休额度，请调整时间。</view><view class="notice">年假和加班调休提交时都会冻结对应额度；审批通过转为已使用，驳回或撤回释放冻结。年假按自然年额度核算，服务端提交时会重新校验余额。</view><button class="primary" :loading="busy" @click="submit">提交申请</button></view></template>
<style scoped>.page{padding:28rpx}.title{font-size:38rpx;font-weight:700;margin:8rpx 0 24rpx}.card{background:white;border-radius:20rpx;padding:8rpx 24rpx}.field{padding:22rpx 0;border-bottom:1px solid #edf0f5;display:flex;flex-direction:column;gap:14rpx;font-size:25rpx}.field text{color:#64748b}.field input,.field textarea{font-size:26rpx}.field textarea{min-height:120rpx}.balance,.notice{margin:16rpx 0;padding:18rpx;background:#f0f3ff;border-radius:12rpx;color:#526bd1;font-size:22rpx;line-height:1.6}.notice{margin:22rpx 0}.error{color:#d14d4d;font-size:23rpx;margin-top:14rpx}.primary{background:#536fda;color:white;font-size:28rpx;margin-top:20rpx}</style>