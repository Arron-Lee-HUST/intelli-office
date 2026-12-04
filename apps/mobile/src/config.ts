const env = import.meta.env as ImportMetaEnv;
export const API_BASE = (env.VITE_API_BASE_URL || "http://localhost:3000/api/v1").replace(/\/$/, "");
