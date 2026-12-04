<script setup lang="ts">
import {onMounted,ref} from "vue";
import {api} from "../api";
const departments=ref<any[]>([]),employees=ref<any[]>([]),dialog=ref(false),deptDialog=ref(false),saving=ref(false),error=ref("");
const deptForm=ref({name:"",parentId:"",managerEmployeeId:""});
const form=ref({employeeNo:"",name:"",email:"",password:"ChangeMe!123",departmentId:"",managerId:"",phone:""});
async function refresh(){try{const [d,e]=await Promise.all([api.get("/organization/departments"),api.get("/organization/employees")]);departments.value=d.data;employees.value=e.data;}catch(e:any){departments.value=[];employees.value=[];error.value=e?.response?.data?.message||"加载失败";}}
async function createEmployee(){saving.value=true;error.value="";try{await api.post("/organization/employees",form.value);dialog.value=false;form.value={employeeNo:"",name:"",email:"",password:"ChangeMe!123",departmentId:"",managerId:"",phone:""};await refresh();}catch(e:any){error.value=e?.response?.data?.message||"创建失败";}finally{saving.value=false;}}
async function createDepartment(){try{await api.post("/organization/departments",{name:deptForm.value.name,parentId:deptForm.value.parentId||undefined,managerEmployeeId:deptForm.value.managerEmployeeId||undefined});deptDialog.value=false;deptForm.value={name:"",parentId:"",managerEmployeeId:""};await refresh();}catch(e:any){error.value=e?.response?.data?.message||"新增部门失败";}}
async function changeStatus(row:any){try{await api.patch("/organization/employees/"+row.id+"/status",{status:row.status==="ACTIVE"?"DISABLED":"ACTIVE"});await refresh();}catch(e:any){error.value=e?.response?.data?.message||"操作失败";}}
onMounted(refresh);
</script>
<template>
<div class="page-head"><div><h1>组织与人员</h1><div class="muted">组织、部门负责人、员工和直属主管关系</div></div><div><el-button @click="deptDialog=true">新增部门</el-button><el-button type="primary" @click="dialog=true">新增员工</el-button></div></div>
<p class="muted">{{error}}</p>
<div class="grid-2">
  <div class="panel"><div class="panel-title">部门列表</div>
    <div v-for="d in departments" :key="d.id" style="padding:12px 0;border-bottom:1px solid #edf0f5"><strong>{{d.name}}</strong><div class="muted">负责人：{{employees.find(e=>e.id===d.managerEmployeeId)?.name||"未设置"}}</div><div class="muted">部门 ID：{{d.id}}</div></div>
    <div v-if="!departments.length" class="empty">暂无部门</div>
  </div>
  <div class="panel"><div class="panel-title">员工档案</div><table class="simple-table"><thead><tr><th>工号</th><th>姓名</th><th>部门</th><th>直属主管</th><th>状态</th><th>操作</th></tr></thead><tbody>
    <tr v-for="e in employees" :key="e.id"><td>{{e.employeeNo}}</td><td>{{e.name}}</td><td>{{e.department?.name}}</td><td>{{e.manager?.name||"未设置"}}</td><td>{{e.status}}</td><td><el-button size="small" @click="changeStatus(e)">{{e.status==="ACTIVE"?"停用":"启用"}}</el-button></td></tr>
    <tr v-if="!employees.length"><td colspan="6" class="empty">暂无员工</td></tr>
  </tbody></table></div>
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