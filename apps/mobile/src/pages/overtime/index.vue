<script setup lang="ts">
import {ref} from "vue";
import {API_BASE} from "../../config";
const startAt=ref(""),endAt=ref(""),reason=ref(""),project=ref(""),dayType=ref("WORKDAY"),busy=ref(false);
function submit(){
  if(!startAt.value||!endAt.value||!reason.value){uni.showToast({title:"请完善时间和事由",icon:"none"});return;}
  const token=uni.getStorageSync("office-token");
  if(!token){uni.showModal({title:"需要登录",content:"请先登录企业账号再提交加班申请。",success:r=>{if(r.confirm)uni.navigateTo({url:"/pages/login/index"});}});return;}
  busy.value=true;
  uni.request({url:API_BASE+"/overtime",method:"POST",header:{Authorization:"Bearer "+token},data:{startAt:startAt.value,endAt:endAt.value,reason:reason.value,project:project.value,dayType:dayType.value},success:(r:any)=>{
    if(r.statusCode===201||r.statusCode===200){uni.showModal({title:"申请已提交",content:"申请编号："+r.data.id,showCancel:false,success:()=>uni.navigateBack()});}
    else uni.showToast({title:Array.isArray(r.data?.message)?r.data.message[0]:(r.data?.message||"提交失败"),icon:"none"});
  },fail:()=>uni.showToast({title:"无法连接服务，请检查网络",icon:"none"}),complete:()=>busy.value=false});
}
</script>
<template><view class="page"><view class="title">加班申请</view><view class="hint">填写计划时间，审批通过后完成现场签到和签退</view><view class="card">
  <view class="field"><text>开始时间（含时区）</text><input v-model="startAt" placeholder="2026-12-04T18:00:00+08:00"/></view>
  <view class="field"><text>结束时间（含时区）</text><input v-model="endAt" placeholder="2026-12-04T21:00:00+08:00"/></view>
  <view class="field"><text>加班日期类别</text><picker :range="['工作日','休息日','法定节假日']" @change="e=>dayType=['WORKDAY','REST_DAY','HOLIDAY'][Number(e.detail.value)]"><view>{{({WORKDAY:"工作日",REST_DAY:"休息日",HOLIDAY:"法定节假日"} as Record<string,string>)[dayType]}}</view></picker></view>
  <view class="field"><text>项目 / 地点</text><input v-model="project" placeholder="项目或办公地点"/></view>
  <view class="field"><text>加班事由</text><textarea v-model="reason" placeholder="说明加班任务与工作内容"/></view>
</view><view class="notice">实际调休时长以服务端签到、签退、时间窗、休息扣除和企业规则核算为准。</view><button class="primary" :loading="busy" @click="submit">提交加班申请</button></view></template>
<style scoped>.page{padding:28rpx}.title{font-size:38rpx;font-weight:700;margin:8rpx 0}.hint{font-size:23rpx;color:#8995a8;margin-bottom:24rpx}.card{background:white;border-radius:20rpx;padding:8rpx 24rpx}.field{padding:22rpx 0;border-bottom:1px solid #edf0f5;display:flex;flex-direction:column;gap:14rpx}.field text{font-size:23rpx;color:#536176}.field input,.field textarea{font-size:26rpx}.field textarea{min-height:130rpx}.notice{margin:22rpx 0;padding:20rpx;background:#edf2ff;border-radius:14rpx;color:#536bc5;font-size:22rpx;line-height:1.6}.primary{background:#536fda;color:white;font-size:28rpx}</style>