import {createRouter,createWebHistory} from "vue-router";
import Dashboard from "./views/Dashboard.vue";import Overtime from "./views/Overtime.vue";import Leave from "./views/Leave.vue";import Organization from "./views/Organization.vue";import Workflows from "./views/Workflows.vue";import Login from "./views/Login.vue";import Notifications from "./views/Notifications.vue";
const router=createRouter({history:createWebHistory(),routes:[{path:"/login",component:Login},{path:"/",component:Dashboard},{path:"/overtime",component:Overtime},{path:"/leave",component:Leave},{path:"/organization",component:Organization},{path:"/workflows",component:Workflows},{path:"/notifications",component:Notifications}]});
router.beforeEach(to=>{const token=localStorage.getItem("office-token");if(to.path!=="/login"&&!token)return "/login";if(to.path==="/login"&&token)return "/";return true;});
export default router;
