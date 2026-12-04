import axios from "axios";
export const api=axios.create({baseURL:import.meta.env.VITE_API_BASE_URL||"http://localhost:3000/api/v1",timeout:15000});
api.interceptors.request.use(c=>{const token=localStorage.getItem("office-token");if(token)c.headers.Authorization="Bearer "+token;return c;});
