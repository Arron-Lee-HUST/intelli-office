<script setup lang="ts">
import { ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { API_BASE } from "../../config";
const rows=ref<any[]>([]),unread=ref(0),loading=ref(false),error=ref("");
function request(path:string,method:"GET"|"POST"|"PATCH"="GET",data?:any):Promise<any>{
  const token=uni.getStorageSync("office-token");
  return new Promise((resolve,reject)=>uni.request({
    url:API_BASE+path,method,data,header:token?{Authorization:"Bearer "+token}:{},
    success:(r:any)=>r.statusCode>=200&&r.statusCode<300?resolve(r.data):reject(new Error(r.data?.message||"请求失败")),
    fail:()=>reject(new Error("无法连接服务"))
  }));
}
async function refresh(){
  loading.value=true;error.value="";
  try{const [items,count]=await Promise.all([request("/notifications"),request("/notifications/unread-count")]);rows.value=items;unread.value=count;}
  catch(e:any){error.value=e?.message||"消息加载失败";}
  finally{loading.value=false;}
}
async function markRead(item:any){
  if(item.readAt)return;
  try{await request("/notifications/"+item.id+"/read","PATCH");item.readAt=new Date().toISOString();unread.value=Math.max(0,unread.value-1);}
  catch(e:any){uni.showToast({title:e.message||"操作失败",icon:"none"});}
}
async function markAllRead(){
  try{await request("/notifications/read-all","POST");rows.value.forEach(item=>item.readAt=item.readAt||new Date().toISOString());unread.value=0;}
  catch(e:any){uni.showToast({title:e.message||"操作失败",icon:"none"});}
}
async function enableWechat(){
  // #ifdef MP-WEIXIN
  try{
    const config=await request("/notifications/wechat/config");
    if(!config.enabled||!config.templateId){uni.showToast({title:"企业尚未配置微信订阅模板",icon:"none"});return;}
    uni.login({provider:"weixin",success:(login:any)=>{
      if(!login.code){uni.showToast({title:"获取微信登录凭证失败",icon:"none"});return;}
      request("/notifications/wechat/bind","POST",{code:login.code}).then(()=>{
        const subscribe=(uni as any).requestSubscribeMessage;
        if(typeof subscribe!=="function"){uni.showToast({title:"当前基础库不支持订阅消息",icon:"none"});return;}
        subscribe({tmplIds:[config.templateId],success:(result:any)=>{
          const accepted=result[config.templateId]==="accept";
          request("/notifications/wechat/subscription","POST",{accepted}).then(()=>{
            uni.showToast({title:accepted?"微信通知已授权":"未授权微信通知",icon:"none"});
          });
        },fail:()=>uni.showToast({title:"订阅授权未完成",icon:"none"})});
      }).catch((error:any)=>uni.showToast({title:error.message||"微信绑定失败",icon:"none"}));
    },fail:()=>uni.showToast({title:"微信登录失败",icon:"none"})});
  }catch(e:any){uni.showToast({title:e?.message||"微信订阅配置获取失败",icon:"none"});}
  // #endif
  // #ifndef MP-WEIXIN
  uni.showToast({title:"微信订阅通知请在微信小程序内开启",icon:"none"});
  // #endif
}
onShow(refresh);
</script>
<template><view class="page">
  <view class="head"><view><view class="title">消息中心</view><view class="sub">未读消息 {{unread}} 条</view></view><view class="head-actions"><text @click="enableWechat">开启微信通知</text><text @click="markAllRead">全部已读</text></view></view>
  <view v-if="error" class="error">{{error}}</view>
  <view v-for="item in rows" :key="item.id" class="card" :class="{unread:!item.readAt}" @click="markRead(item)">
    <view class="row"><text class="name">{{item.title}}</text><text class="tag">{{item.readAt?"已读":"未读"}}</text></view>
    <view class="content">{{item.content}}</view><view class="meta">{{new Date(item.createdAt).toLocaleString()}} · {{item.businessType||"系统消息"}}</view>
  </view>
  <view v-if="!rows.length&&!loading" class="empty">暂无消息</view>
  <button class="refresh" @click="refresh" :loading="loading">刷新</button>
</view></template>
<style scoped>
.page{padding:28rpx}.head{display:flex;justify-content:space-between;align-items:flex-end;margin:8rpx 0 24rpx}.title{font-size:38rpx;font-weight:700}.sub,.meta{font-size:21rpx;color:#8995a8;margin-top:8rpx}.head-actions{display:flex;gap:20rpx;font-size:22rpx;color:#536fda}.card{padding:24rpx;background:#fff;border-radius:18rpx;margin-bottom:16rpx;border:1px solid #edf0f5}.card.unread{border-color:#aebeff;background:#f8f9ff}.row{display:flex;justify-content:space-between;gap:16rpx}.name{font-size:27rpx;font-weight:600}.tag{font-size:20rpx;color:#64748b}.content{font-size:24rpx;color:#465368;line-height:1.6;margin-top:16rpx}.empty{text-align:center;color:#98a3b3;padding:80rpx 0}.error{color:#bf4545;padding:16rpx}.refresh{background:#fff;margin-top:20rpx}
</style>
