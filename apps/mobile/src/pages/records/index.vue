<script setup lang="ts">
import {computed, onMounted, ref} from "vue";
import {onLoad} from "@dcloudio/uni-app";
import {API_BASE} from "../../config";

const tab=ref("overtime");
const overtimeRows=ref<any[]>([]);
const leaveRows=ref<any[]>([]);
const ledgerRows=ref<any[]>([]);
const balance=ref<any>(null);
const loading=ref(false);
const error=ref("");
const leaveLabels:Record<string,string>={ANNUAL:"年假",SICK:"病假",PERSONAL:"事假",COMP_TIME:"加班调休"};
const ledgerLabels:Record<string,string>={CREDIT:"加班入账",RESERVE:"调休冻结",RELEASE:"释放冻结",DEBIT:"调休扣减",ADJUST:"人工调整"};
function token(){return uni.getStorageSync("office-token");}
function headers(){return token()?{Authorization:"Bearer "+token()}:{};}
function minutes(value:number|null|undefined){return value==null?"—":Math.floor(value/60)+"小时"+value%60+"分钟";}
function dateText(value:string){return value?new Date(value).toLocaleString():"—";}
function statusText(value:string){
  const labels:Record<string,string>={PENDING:"审批中",APPROVED:"已批准",REJECTED:"已驳回",WITHDRAWN:"已撤回",COMPLETED:"已完成",REVIEW_REQUIRED:"异常待复核"};
  return labels[value]||value;
}
function request<T=any>(path:string,method:"GET"|"POST"="GET",data?:any):Promise<T>{
  return new Promise((resolve,reject)=>uni.request({
    url:API_BASE+path,method,header:headers(),data,
    success:(r:any)=>{if(r.statusCode>=200&&r.statusCode<300)resolve(r.data);else reject(new Error(Array.isArray(r.data?.message)?r.data.message.join("；"):(r.data?.message||"请求失败")));},
    fail:()=>reject(new Error("无法连接服务，请检查网络"))
  }));
}
async function refresh(){
  if(!token()){error.value="请先登录企业账号";return;}
  loading.value=true;error.value="";
  try{
    const [o,l,b,g]=await Promise.all([
      request<any[]>("/overtime/mine"),request<any[]>("/leave/mine"),
      request<any>("/leave/balance"),request<any[]>("/leave/ledger")
    ]);
    overtimeRows.value=o;leaveRows.value=l;balance.value=b;ledgerRows.value=g;
  }catch(e:any){error.value=e.message||"加载记录失败";}
  finally{loading.value=false;}
}
async function withdraw(item:any,type:"overtime"|"leave"){
  uni.showModal({title:"确认撤回",content:"撤回后审批任务将取消；如果申请为加班调休，冻结额度会释放。",success:async result=>{
    if(!result.confirm)return;
    try{
      await request(type==="overtime"?"/overtime/"+item.id+"/withdraw":"/leave/"+item.id+"/withdraw","POST");
      uni.showToast({title:"申请已撤回",icon:"success"});await refresh();
    }catch(e:any){uni.showToast({title:e.message||"撤回失败",icon:"none"});}
  }});
}
onLoad((options:any)=>{if(options?.tab==="ledger")tab.value="ledger";else if(options?.tab==="leave")tab.value="leave";});
onMounted(refresh);
</script>
<template>
<view class="page">
  <view class="header"><view class="title">我的记录</view><view class="hint">本人加班、请假申请和加班调休流水</view></view>
  <view class="balance" v-if="balance"><view><text class="label">可用调休</text><view class="amount">{{minutes(balance.availableMinutes)}}</view></view><view class="balance-side"><text>冻结 {{minutes(balance.reservedMinutes)}}</text><text>已消耗 {{minutes(balance.consumedMinutes)}}</text></view></view>
  <view class="tabs">
    <view :class="{active:tab==='overtime'}" @click="tab='overtime'">加班</view>
    <view :class="{active:tab==='leave'}" @click="tab='leave'">请假</view>
    <view :class="{active:tab==='ledger'}" @click="tab='ledger'">额度流水</view>
  </view>
  <view v-if="error" class="error">{{error}}</view>
  <view v-if="loading" class="empty">加载中…</view>
  <template v-else-if="tab==='overtime'">
    <view v-for="item in overtimeRows" :key="item.id" class="card">
      <view class="row"><text class="kind">加班申请</text><text class="status">{{statusText(item.status)}}</text></view>
      <view class="period">{{dateText(item.startAt)}} — {{dateText(item.endAt)}}</view>
      <view class="reason">{{item.reason}}</view>
      <view class="facts"><text>预计 {{minutes(item.expectedMinutes)}}</text><text>实际 {{minutes(item.actualMinutes)}}</text><text>入账 {{minutes(item.creditedMinutes)}}</text></view>
      <view v-for="punch in item.punches||[]" :key="punch.id" class="punch">{{punch.type==='CHECK_IN'?'开始签到':'结束签退'}} · {{dateText(punch.serverAt)}}</view>
      <button v-if="item.status==='PENDING'" size="mini" class="withdraw" @click="withdraw(item,'overtime')">撤回申请</button>
    </view>
    <view v-if="!overtimeRows.length" class="empty">暂无加班申请记录</view>
  </template>
  <template v-else-if="tab==='leave'">
    <view v-for="item in leaveRows" :key="item.id" class="card">
      <view class="row"><text class="kind">{{leaveLabels[item.leaveType]||item.leaveType}}</text><text class="status">{{statusText(item.status)}}</text></view>
      <view class="period">{{dateText(item.startAt)}} — {{dateText(item.endAt)}}</view>
      <view class="reason">{{item.reason}}</view>
      <view class="facts"><text>申请时长 {{minutes(item.requestedMinutes)}}</text><text v-if="item.leaveType==='COMP_TIME'">额度分配 {{item.allocations?.length||0}} 笔</text></view>
      <button v-if="item.status==='PENDING'" size="mini" class="withdraw" @click="withdraw(item,'leave')">撤回申请</button>
    </view>
    <view v-if="!leaveRows.length" class="empty">暂无请假申请记录</view>
  </template>
  <template v-else>
    <view v-for="item in ledgerRows" :key="item.id" class="card ledger">
      <view class="row"><text class="kind">{{ledgerLabels[item.type]||item.type}}</text><text class="minutes">{{minutes(item.minutes)}}</text></view>
      <view class="reason">{{item.note||"—"}}</view>
      <view class="period">{{dateText(item.createdAt)}}</view>
      <view class="punch" v-if="item.overtimeId">加班申请：{{item.overtimeId}}</view>
      <view class="punch" v-if="item.leaveId">请假申请：{{item.leaveId}}</view>
    </view>
    <view v-if="!ledgerRows.length" class="empty">暂无额度流水</view>
  </template>
  <button class="refresh" @click="refresh">刷新记录</button>
</view>
</template>
<style scoped>
.page{padding:28rpx}.header{margin:8rpx 0 22rpx}.title{font-size:38rpx;font-weight:700}.hint{font-size:23rpx;color:#8995a8;margin-top:10rpx}.balance{display:flex;justify-content:space-between;align-items:center;background:#fff;border-radius:18rpx;padding:24rpx;margin-bottom:20rpx}.label{font-size:22rpx;color:#8290a5}.amount{font-weight:700;font-size:32rpx;margin-top:8rpx;color:#263754}.balance-side{display:flex;flex-direction:column;gap:8rpx;text-align:right;font-size:21rpx;color:#8390a3}.tabs{display:flex;background:#e9edf6;border-radius:13rpx;padding:6rpx;margin-bottom:20rpx}.tabs view{flex:1;text-align:center;padding:16rpx 0;border-radius:10rpx;font-size:23rpx;color:#68758a}.tabs view.active{background:#fff;color:#526bd1;font-weight:700}.card{background:#fff;border-radius:18rpx;padding:23rpx;margin-bottom:16rpx}.row{display:flex;justify-content:space-between;align-items:center}.kind{font-weight:700;font-size:25rpx}.status{font-size:21rpx;color:#526bd1;background:#edf1ff;border-radius:20rpx;padding:6rpx 13rpx}.period{font-size:21rpx;color:#8290a2;margin-top:14rpx}.reason{font-size:23rpx;line-height:1.5;margin-top:13rpx;color:#4d5a70}.facts{display:flex;flex-wrap:wrap;gap:20rpx;font-size:21rpx;color:#64748b;margin-top:15rpx}.punch{font-size:20rpx;color:#8390a3;margin-top:10rpx}.withdraw{margin:18rpx 0 0 auto;background:#f8eeee;color:#b44b4b}.minutes{color:#526bd1;font-weight:700}.empty{text-align:center;padding:50rpx 0;color:#9aa5b5;font-size:23rpx}.error{color:#c74a4a;font-size:22rpx;padding:12rpx 0}.refresh{margin-top:25rpx;background:#fff;color:#526bd1;font-size:25rpx}.ledger{padding:20rpx}
</style>
