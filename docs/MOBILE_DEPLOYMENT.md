# 移动端部署配置

1. 复制 apps/mobile/.env.example 为 apps/mobile/.env.production，设置 VITE_API_BASE_URL=https://api.example.com/api/v1。
2. 使用 HBuilderX 或 pnpm --filter @intelli-office/mobile build:h5 / build:mp-weixin 构建 H5/微信小程序。
3. 微信公众平台配置 request/uploadFile/download 合法域名，必须使用 HTTPS。
4. 完成小程序隐私保护指引，说明相机、定位、照片上传和使用目的；按平台要求声明权限。
5. 真实部署时配置 AppID，服务端配置 HTTPS、CORS、域名白名单和私有对象存储。
6. 本地 localhost API 只用于本机开发，不可用于线上微信小程序。
