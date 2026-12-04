import {createRouter,createWebHistory} from "vue-router";
import Dashboard from "./views/Dashboard.vue"; import Overtime from "./views/Overtime.vue"; import Leave from "./views/Leave.vue"; import Organization from "./views/Organization.vue"; import Workflows from "./views/Workflows.vue";
export default createRouter({history:createWebHistory(),routes:[{path:"/",component:Dashboard},{path:"/overtime",component:Overtime},{path:"/leave",component:Leave},{path:"/organization",component:Organization},{path:"/workflows",component:Workflows}]});
