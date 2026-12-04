<script setup lang="ts">
import {onMounted,ref} from "vue";
import {api} from "../api";
const departments=ref<any[]>([]),employees=ref<any[]>([]),roles=ref<any[]>([]),auditLogs=ref<any[]>([]),calendarDays=ref<any[]>([]);
const dialog=ref(false),deptDialog=ref(false),roleDialog=ref(false),roleCreateDialog=ref(false),calendarDialog=ref(false),saving=ref(false),error=ref("");
const selectedEmployee=ref<any>(null),selectedRoleIds=ref<string[]>([]);
const roleForm=ref({name:"",description:""});
const calendarForm=ref({date:"",dayType:"HOLIDAY",note:""});
const deptForm=ref({name:"",parentId:"",managerEmployeeId:""});
const form=ref({employeeNo:"",name:"",email:"",password:"ChangeMe!123",departmentId:"",managerId:"",phone:""});
const policy=ref<any>({minAccuracyMeters:100,geofenceEnabled:false,geofenceLatitude:null,geofenceLongitude:null,geofenceRadiusMeters:null,earlyCheckInMinutes:30,breakDeductionMinutes:0,roundingUnitMinutes:1,workdayMultiplier:1,restDayMultiplier:1.5,holidayMultiplier:2,compTimeValidityDays:null});
const leavePolicy=ref<any>({morningStartMinute:540,morningEndMinute:720,afternoonStartMinute:780,afternoonEndMinute:1080});
async function refresh(){
  try{
    const [d,e,p,r,a,c,lp]=await Promise.all([
      api.get("/organization/departments"),api.get("/organization/employees"),
      api.get("/organization/overtime-policy"),api.get("/organization/roles"),api.get("/organization/audit-logs"),api.get("/organization/calendar"),
      api.get("/organization/leave-policy")
    ]);
    departments.value=d.data;employees.value=e.data;policy.value=p.data;roles.value=r.data;auditLogs.value=a.data;calendarDays.value=c.data;leavePolicy.value=lp.data;
  }catch(e:any){departments.value=[];employees.value=[];error.value=e?.response?.data?.message||"加载失败";}
}
function setValidityDays(value:number|undefined){policy.value.compTimeValidityDays=!value?null:value;}
async function savePolicy(){
  saving.value=true;error.value="";
  try{
    const payload={
      minAccuracyMeters:Number(policy.value.minAccuracyMeters),
      geofenceEnabled:Boolean(policy.value.geofenceEnabled),
      geofenceLatitude:policy.value.geofenceLatitude===null?null:Number(policy.value.geofenceLatitude),
      geofenceLongitude:policy.value.geofenceLongitude===null?null:Number(policy.value.geofenceLongitude),
      geofenceRadiusMeters:policy.value.geofenceRadiusMeters===null?null:Number(policy.value.geofenceRadiusMeters),
      earlyCheckInMinutes:Number(policy.value.earlyCheckInMinutes),
      breakDeductionMinutes:Number(policy.value.breakDeductionMinutes),
      roundingUnitMinutes:Number(policy.value.roundingUnitMinutes),
      workdayMultiplier:Number(policy.value.workdayMultiplier),
      restDayMultiplier:Number(policy.value.restDayMultiplier),
      holidayMultiplier:Number(policy.value.holidayMultiplier),
      compTimeValidityDays:policy.value.compTimeValidityDays===null||policy.value.compTimeValidityDays===0?null:Number(policy.value.compTimeValidityDays)
    };
    const result=await api.put("/organization/overtime-policy",payload);
    policy.value=result.data;
    error.value="考勤规则已保存";
  }catch(e:any){error.value=e?.response?.data?.message||"规则保存失败";}
  finally{saving.value=false;}
}
async function saveLeavePolicy(){
  saving.value=true;error.value="";
  try{
    const payload={
      morningStartMinute:Number(leavePolicy.value.morningStartMinute),
      morningEndMinute:Number(leavePolicy.value.morningEndMinute),
      afternoonStartMinute:Number(leavePolicy.value.afternoonStartMinute),
      afternoonEndMinute:Number(leavePolicy.value.afternoonEndMinute)
    };
    leavePolicy.value=(await api.put("/organization/leave-policy",payload)).data;
    error.value="请假工作时段已保存";
  }catch(e:any){error.value=e?.response?.data?.message||"请假工作时段保存失败";}
  finally{saving.value=false;}
}
async function createEmployee(){saving.value=true;error.value="";try{await api.post("/organization/employees",form.value);dialog.value=false;form.value={employeeNo:"",name:"",email:"",password:"ChangeMe!123",departmentId:"",managerId:"",phone:""};await refresh();}catch(e:any){error.value=e?.response?.data?.message||"创建失败";}finally{saving.value=false;}}
async function createDepartment(){try{await api.post("/organization/departments",{name:deptForm.value.name,parentId:deptForm.value.parentId||undefined,managerEmployeeId:deptForm.value.managerEmployeeId||undefined});deptDialog.value=false;deptForm.value={name:"",parentId:"",managerEmployeeId:""};await refresh();}catch(e:any){error.value=e?.response?.data?.message||"新增部门失败";}}
async function changeStatus(row:any){try{await api.patch("/organization/employees/"+row.id+"/status",{status:row.status==="ACTIVE"?"DISABLED":"ACTIVE"});await refresh();}catch(e:any){error.value=e?.response?.data?.message||"操作失败";}}
function openRoles(row:any){selectedEmployee.value=row;selectedRoleIds.value=(row.roles||[]).map((item:any)=>item.roleId);roleDialog.value=true;}
async function saveRoles(){if(!selectedEmployee.value)return;saving.value=true;try{await api.patch("/organization/employees/"+selectedEmployee.value.id+"/roles",{roleIds:selectedRoleIds.value});roleDialog.value=false;await refresh();}catch(e:any){error.value=e?.response?.data?.message||"角色保存失败";}finally{saving.value=false;}}
async function createRole(){saving.value=true;try{await api.post("/organization/roles",roleForm.value);roleCreateDialog.value=false;roleForm.value={name:"",description:""};await refresh();}catch(e:any){error.value=e?.response?.data?.message||"创建角色失败";}finally{saving.value=false;}}
async function saveCalendarDay(){saving.value=true;try{await api.put("/organization/calendar",calendarForm.value);calendarDialog.value=false;calendarForm.value={date:"",dayType:"HOLIDAY",note:""};await refresh();}catch(e:any){error.value=e?.response?.data?.message||"工作日历保存失败";}finally{saving.value=false;}}
async function deleteCalendarDay(item:any){try{await api.delete("/organization/calendar/"+String(item.date).slice(0,10));await refresh();}catch(e:any){error.value=e?.response?.data?.message||"删除日历记录失败";}}
onMounted(refresh);
</script>
<template>
<div class="page-head"><div><h1>组织与人员</h1><div class="muted">组织、部门负责人、员工、角色权限和考勤规则</div></div><div><el-button @click="roleCreateDialog=true">新增角色</el-button><el-button @click="deptDialog=true">新增部门</el-button><el-button type="primary" @click="dialog=true">新增员工</el-button></div></div>
<p class="muted">{{error}}</p>
<div class="grid-2">
  <div class="panel"><div class="panel-title">部门列表</div>
    <div v-for="d in departments" :key="d.id" style="padding:12px 0;border-bottom:1px solid #edf0f5"><strong>{{d.name}}</strong><div class="muted">负责人：{{employees.find(e=>e.id===d.managerEmployeeId)?.name||"未设置"}}</div><div class="muted">部门 ID：{{d.id}}</div></div>
    <div v-if="!departments.length" class="empty">暂无部门</div>
  </div>
  <div class="panel"><div class="panel-title">员工档案</div><table class="simple-table"><thead><tr><th>工号</th><th>姓名</th><th>部门</th><th>直属主管</th><th>角色</th><th>状态</th><th>操作</th></tr></thead><tbody>
    <tr v-for="e in employees" :key="e.id"><td>{{e.employeeNo}}</td><td>{{e.name}}</td><td>{{e.department?.name}}</td><td>{{e.manager?.name||"未设置"}}</td><td><el-tag v-for="item in e.roles" :key="item.roleId" size="small" style="margin-right:4px">{{item.role.name}}</el-tag></td><td>{{e.status}}</td><td><el-button size="small" @click="openRoles(e)">配置角色</el-button><el-button size="small" @click="changeStatus(e)">{{e.status==="ACTIVE"?"停用":"启用"}}</el-button></td></tr>
    <tr v-if="!employees.length"><td colspan="7" class="empty">暂无员工</td></tr>
  </tbody></table></div>
</div>
<div class="panel" style="margin-top:18px">
  <div class="page-head" style="margin-bottom:12px"><div class="panel-title" style="margin-bottom:4px">角色与人员权限</div><div class="muted">员工默认拥有 EMPLOYEE 角色，可按岗位分配 HR、ADMIN 等角色</div></div>
  <div class="table-wrap"><table class="simple-table"><thead><tr><th>角色编码</th><th>描述</th><th>成员数</th></tr></thead><tbody>
    <tr v-for="r in roles" :key="r.id"><td>{{r.name}}</td><td>{{r.description||"—"}}</td><td>{{r._count?.employees||0}}</td></tr>
    <tr v-if="!roles.length"><td colspan="3" class="empty">暂无角色</td></tr>
  </tbody></table></div>
</div>
<div class="panel" style="margin-top:18px">
  <div class="panel-title">操作审计日志（最近 300 条）</div>
  <div class="table-wrap"><table class="simple-table"><thead><tr><th>时间</th><th>操作者</th><th>操作</th><th>对象</th><th>详情</th></tr></thead><tbody>
    <tr v-for="a in auditLogs" :key="a.id"><td>{{new Date(a.createdAt).toLocaleString()}}</td><td>{{a.actorId||"系统"}}</td><td>{{a.action}}</td><td>{{a.entityType}} / {{a.entityId}}</td><td>{{JSON.stringify(a.detail||{})}}</td></tr>
    <tr v-if="!auditLogs.length"><td colspan="5" class="empty">暂无审计日志</td></tr>
  </tbody></table></div>
</div>
<el-dialog v-model="roleDialog" title="配置员工角色" width="480px">
  <div class="muted" style="margin-bottom:12px">{{selectedEmployee?.name}}（{{selectedEmployee?.employeeNo}}）</div>
  <el-select v-model="selectedRoleIds" multiple filterable style="width:100%" placeholder="选择角色">
    <el-option v-for="r in roles" :key="r.id" :label="r.name+' · '+(r.description||'')" :value="r.id"/>
  </el-select>
  <template #footer><el-button @click="roleDialog=false">取消</el-button><el-button type="primary" :loading="saving" @click="saveRoles">保存</el-button></template>
</el-dialog>
<el-dialog v-model="roleCreateDialog" title="新增角色" width="420px">
  <el-form label-position="top"><el-form-item label="角色编码（例如 HR）"><el-input v-model="roleForm.name"/></el-form-item><el-form-item label="角色描述"><el-input v-model="roleForm.description"/></el-form-item></el-form>
  <template #footer><el-button @click="roleCreateDialog=false">取消</el-button><el-button type="primary" :loading="saving" @click="createRole">创建</el-button></template>
</el-dialog>
<div class="panel" style="margin-top:18px">
  <div class="page-head" style="margin-bottom:12px">
    <div><div class="panel-title" style="margin-bottom:4px">组织工作日历</div><div class="muted">配置法定节假日、补班和特殊休息日；未配置时系统按组织时区自动识别周末</div></div>
    <el-button type="primary" @click="calendarDialog=true">添加日期</el-button>
  </div>
  <div class="table-wrap"><table class="simple-table"><thead><tr><th>日期</th><th>日期类别</th><th>说明</th><th>操作</th></tr></thead><tbody>
    <tr v-for="day in calendarDays" :key="day.id"><td>{{String(day.date).slice(0,10)}}</td><td>{{({WORKDAY:"工作日（补班）",REST_DAY:"休息日",HOLIDAY:"法定节假日"} as Record<string,string>)[day.dayType]||day.dayType}}</td><td>{{day.note||"—"}}</td><td><el-button size="small" type="danger" @click="deleteCalendarDay(day)">删除</el-button></td></tr>
    <tr v-if="!calendarDays.length"><td colspan="4" class="empty">暂无特殊日期。周六/周日默认休息，其余默认工作日。</td></tr>
  </tbody></table></div>
</div>
<el-dialog v-model="calendarDialog" title="添加/更新工作日历" width="460px">
  <el-form label-position="top">
    <el-form-item label="日期"><el-date-picker v-model="calendarForm.date" type="date" value-format="YYYY-MM-DD" style="width:100%"/></el-form-item>
    <el-form-item label="日期类别"><el-select v-model="calendarForm.dayType" style="width:100%"><el-option label="工作日（补班）" value="WORKDAY"/><el-option label="休息日" value="REST_DAY"/><el-option label="法定节假日" value="HOLIDAY"/></el-select></el-form-item>
    <el-form-item label="说明"><el-input v-model="calendarForm.note" placeholder="例如：国庆节、周末补班"/></el-form-item>
  </el-form>
  <template #footer><el-button @click="calendarDialog=false">取消</el-button><el-button type="primary" :loading="saving" @click="saveCalendarDay">保存日期</el-button></template>
</el-dialog>
<div class="panel" style="margin-top:18px">
  <div class="page-head" style="margin-bottom:12px"><div><div class="panel-title" style="margin-bottom:4px">请假工作时段规则</div><div class="muted">请假时长只统计工作日历中的工作日，并与以下时段求交集；周末和节假日不计</div></div><el-button type="primary" :loading="saving" @click="saveLeavePolicy">保存请假规则</el-button></div>
  <div class="grid-2">
    <el-form label-position="top">
      <el-form-item label="上午开始（分钟，09:00 = 540）"><el-input-number v-model="leavePolicy.morningStartMinute" :min="0" :max="1439"/></el-form-item>
      <el-form-item label="上午结束（分钟，12:00 = 720）"><el-input-number v-model="leavePolicy.morningEndMinute" :min="0" :max="1439"/></el-form-item>
    </el-form>
    <el-form label-position="top">
      <el-form-item label="下午开始（分钟，13:00 = 780）"><el-input-number v-model="leavePolicy.afternoonStartMinute" :min="0" :max="1439"/></el-form-item>
      <el-form-item label="下午结束（分钟，18:00 = 1080）"><el-input-number v-model="leavePolicy.afternoonEndMinute" :min="0" :max="1439"/></el-form-item>
    </el-form>
  </div>
  <p class="muted">时段必须满足：上午开始 &lt; 上午结束 ≤ 下午开始 &lt; 下午结束。当前按组织时区计算，暂不支持个人轮班表和跨夜班。</p>
</div>
<div class="panel" style="margin-top:18px">
  <div class="page-head" style="margin-bottom:12px"><div><div class="panel-title" style="margin-bottom:4px">加班考勤与额度规则</div><div class="muted">由 HR 配置；倍率和额度有效期应与企业制度保持一致</div></div><el-button type="primary" :loading="saving" @click="savePolicy">保存规则</el-button></div>
  <div class="grid-2">
    <el-form label-position="top">
      <el-form-item label="定位精度上限（米）"><el-input-number v-model="policy.minAccuracyMeters" :min="1" :max="1000"/></el-form-item>
      <el-form-item label="提前签到分钟数"><el-input-number v-model="policy.earlyCheckInMinutes" :min="0" :max="240"/></el-form-item>
      <el-form-item label="固定休息扣除（分钟）"><el-input-number v-model="policy.breakDeductionMinutes" :min="0" :max="600"/></el-form-item>
      <el-form-item label="加班时长取整单位（分钟）"><el-input-number v-model="policy.roundingUnitMinutes" :min="1" :max="240"/></el-form-item>
      <el-form-item label="调休额度有效期（天，0 表示不过期）"><el-input-number :model-value="policy.compTimeValidityDays??0" :min="0" :max="3650" @update:model-value="setValidityDays"/></el-form-item>
    </el-form>
    <el-form label-position="top">
      <el-form-item label="工作日倍率"><el-input-number v-model="policy.workdayMultiplier" :min="0.1" :max="5" :step="0.1"/></el-form-item>
      <el-form-item label="休息日倍率"><el-input-number v-model="policy.restDayMultiplier" :min="0.1" :max="5" :step="0.1"/></el-form-item>
      <el-form-item label="节假日倍率"><el-input-number v-model="policy.holidayMultiplier" :min="0.1" :max="5" :step="0.1"/></el-form-item>
      <el-form-item label="启用办公地点圆形围栏"><el-switch v-model="policy.geofenceEnabled"/></el-form-item>
      <template v-if="policy.geofenceEnabled">
        <el-form-item label="围栏中心纬度（GCJ-02）"><el-input-number v-model="policy.geofenceLatitude" :precision="6" :step="0.0001"/></el-form-item>
        <el-form-item label="围栏中心经度（GCJ-02）"><el-input-number v-model="policy.geofenceLongitude" :precision="6" :step="0.0001"/></el-form-item>
        <el-form-item label="围栏半径（米）"><el-input-number v-model="policy.geofenceRadiusMeters" :min="20" :max="10000"/></el-form-item>
      </template>
    </el-form>
  </div>
  <p class="muted">定位围栏目前采用圆形中心点与半径，坐标系为 GCJ-02；默认关闭。加班倍率只影响调休入账分钟，不代表工资或法定加班费计算。</p>
</div>
<el-dialog v-model="deptDialog" title="新增部门" width="460px">
  <el-form label-position="top"><el-form-item label="部门名称"><el-input v-model="deptForm.name"/></el-form-item>
    <el-form-item label="上级部门"><el-select v-model="deptForm.parentId" clearable style="width:100%"><el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id"/></el-select></el-form-item>
    <el-form-item label="部门负责人"><el-select v-model="deptForm.managerEmployeeId" clearable filterable style="width:100%"><el-option v-for="e in employees.filter(x=>x.status==='ACTIVE')" :key="e.id" :label="e.name+' ('+e.employeeNo+')'" :value="e.id"/></el-select></el-form-item>
  </el-form>
  <template #footer><el-button @click="deptDialog=false">取消</el-button><el-button type="primary" @click="createDepartment">创建</el-button></template>
</el-dialog>
<el-dialog v-model="dialog" title="新增员工" width="520px">
  <el-form label-position="top"><el-form-item label="工号"><el-input v-model="form.employeeNo"/></el-form-item><el-form-item label="姓名"><el-input v-model="form.name"/></el-form-item><el-form-item label="企业邮箱"><el-input v-model="form.email"/></el-form-item><el-form-item label="初始密码"><el-input v-model="form.password" type="password"/></el-form-item>
    <el-form-item label="部门"><el-select v-model="form.departmentId" style="width:100%"><el-option v-for="d in departments" :key="d.id" :label="d.name" :value="d.id"/></el-select></el-form-item>
    <el-form-item label="直属主管"><el-select v-model="form.managerId" clearable filterable style="width:100%"><el-option v-for="e in employees.filter(x=>x.status==='ACTIVE')" :key="e.id" :label="e.name+' ('+e.employeeNo+')'" :value="e.id"/></el-select></el-form-item>
    <el-form-item label="手机号"><el-input v-model="form.phone"/></el-form-item>
  </el-form>
  <template #footer><el-button @click="dialog=false">取消</el-button><el-button type="primary" :loading="saving" @click="createEmployee">创建</el-button></template>
</el-dialog>
</template>