<script setup lang="ts">
import {ref} from "vue";
import {API_BASE} from "../../config";
const applicationId=ref(""),punchType=ref("CHECK_IN");
function punch(){
  if(!applicationId.value){uni.showToast({title:"请输入已批准的加班申请编号",icon:"none"});return;}
  uni.chooseImage({count:1,sourceType:["camera"],success:image=>{
    uni.getLocation({type:"gcj02",isHighAccuracy:true,success:location=>{
      const token=uni.getStorageSync("office-token");
      uni.uploadFile({url:API_BASE+"/overtime/"+applicationId.value+(punchType.value==="CHECK_IN"?"/punch-in":"/punch-out"),filePath:image.tempFilePaths[0],name:"photo",formData:{latitude:String(location.latitude),longitude:String(location.longitude),accuracyMeters:String(location.accuracy)},header:token?{Authorization:"Bearer "+token}:{},success:(res:any)=>{
        if(res.statusCode>=200&&res.statusCode<300)uni.showToast({title:"打卡提交成功",icon:"success"});
        else uni.showToast({title:"打卡失败，请确认审批状态和定位精度",icon:"none"});
      },fail:()=>uni.showToast({title:"提交失败，请检查网络和登录",icon:"none"})});
    },fail:()=>uni.showToast({title:"需要允许定位权限",icon:"none"})});
  },fail:()=>uni.showToast({title:"需要使用相机拍摄",icon:"none"})});
}
</script>
<template><view class="page"><view class="title">现场加班考勤</view><view class="hint">只允许现场拍照，服务端生成服务器时间与经纬度水印</view><view class="card"><view class="field"><text>加班申请编号</text><input v-model="applicationId" placeholder="粘贴已批准的申请 ID"/></view><view class="field"><text>打卡类型</text><radio-group @change="e=>punchType=e.detail.value"><label><radio value="CHECK_IN" :checked="punchType==='CHECK_IN'"/>开始签到</label><label><radio value="CHECK_OUT" :checked="punchType==='CHECK_OUT'"/>结束签退</label></radio-group></view></view><view class="notice">请允许定位权限并现场拍摄。定位精度超过 100 米会被拒绝；不得使用相册图片代替现场照片。</view><button class="primary" @click="punch">拍照并定位打卡</button></view></template>
<style scoped>.page{padding:28rpx}.title{font-size:38rpx;font-weight:700;margin:8rpx 0}.hint{font-size:23rpx;color:#8995a8;margin-bottom:24rpx}.card{background:white;border-radius:20rpx;padding:8rpx 24rpx}.field{padding:24rpx 0;border-bottom:1px solid #edf0f5;display:flex;flex-direction:column;gap:16rpx}.field text{font-size:23rpx;color:#64748b}input{font-size:27rpx}radio-group{display:flex;gap:26rpx}.notice{margin:22rpx 0;padding:20rpx;background:#edf2ff;border-radius:14rpx;color:#536bc5;font-size:22rpx;line-height:1.6}.primary{background:#536fda;color:white;font-size:28rpx}</style>