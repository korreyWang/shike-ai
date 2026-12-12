# 食刻 AI · 免费公开体验版

任何人可直接使用本机模式，数据保存在当前浏览器。清除站点数据前请在「我的」中导出。账号模式需配置 PostgreSQL，可从旧版或访客导出的 JSON 按 ID 导入记录。免费 Render Postgres 30 天到期，体验期内请定期备份。不开启付费模型，个人版和公开版数据互不影响。

Node 24，npm install 后配置 DATABASE_URL，生产环境使用 HTTPS 与 NODE_ENV=production，运行 node server.mjs。部署配置见 render.yaml。未配置数据库时仅可使用本机模式。
