# 食刻 AI · 免费公开体验版

任何人可直接使用本机模式，数据保存在当前浏览器。清除站点数据前请在「我的」中导出。账号模式需配置 PostgreSQL，可从旧版或访客导出的 JSON 按 ID 导入记录。免费 Render Postgres 30 天到期，体验期内请定期备份。未提供站点密钥时不开启付费模型，个人版和公开版数据互不影响。

Node 24，npm install 后配置 DATABASE_URL，生产环境使用 HTTPS 与 NODE_ENV=production，运行 node server.mjs。部署配置见 render.yaml。未配置数据库时仅可使用本机模式。

## 公开版 AI
仅登录用户可用。Render 环境变量 DEEPSEEK_API_KEY 同时配置 DeepSeek Flash 的普通对话、联网及照片识别。仅提交本次问题或压缩照片，不传日记。照片不入库，估算核对后保存。搜索按需开启。密钥只在服务端使用，不写入仓库。

个人无每日上限，全站默认 AI_SITE_LIMIT=500，0 禁用。每账号每分钟最多 10 次请求。按北京时间自然日，发出请求前在数据库原子更新中扣除次数，上游失败也计入，次数不等于金额。GET /api/status 提供配置状态，不验证密钥有效性。运行 node ai-test.mjs 做本地协议回归。
