<script setup lang="ts">
import {ref} from "vue";
import {API_BASE} from "../../config";
const email=ref(""),password=ref(""),busy=ref(false);
function login(){
  if(!email.value||!password.value){uni.showToast({title:"请输入账号密码",icon:"none"});return;}
  busy.value=true;
  uni.request({url:API_BASE+"/auth/login",method:"POST",data:{email:email.value,password:password.value},success:(res:any)=>{
    if(res.statusCode===200){uni.setStorageSync("office-token",res.data.accessToken);uni.setStorageSync("office-user",res.data.user);uni.reLaunch({url:"/pages/index/index"});}
    else uni.showToast({title:"账号或密码错误",icon:"none"});
  },fail:()=>uni.showToast({title:"无法连接 API，请检查服务地址",icon:"none"}),complete:()=>busy.value=false});
}
</script>
<template><view class="page"><view class="mark">I</view><view class="title">Intelli Office</view><view class="hint">智慧办公平台 · 员工登录</view><view class="card"><input v-model="email" placeholder="企业邮箱"/><input v-model="password" password placeholder="登录密码"/></view><button class="primary" :loading="busy" @click="login">登录</button><view class="foot">请使用企业分配的账号</view></view></template>
<style scoped>.page{padding:90rpx 42rpx}.mark{width:84rpx;height:84rpx;border-radius:22rpx;background:#536fda;color:white;display:grid;place-items:center;font-size:48rpx;font-weight:700}.title{font-size:42rpx;font-weight:700;margin-top:28rpx}.hint{color:#8894a7;font-size:24rpx;margin:12rpx 0 42rpx}.card{background:white;border-radius:18rpx;padding:0 24rpx}.card input{padding:28rpx 0;border-bottom:1px solid #edf0f5;font-size:27rpx}.primary{margin-top:30rpx;background:#536fda;color:white}.foot{text-align:center;color:#a4adbb;font-size:22rpx;margin-top:32rpx}</style>