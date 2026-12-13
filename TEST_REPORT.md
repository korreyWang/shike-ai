Node 24 本地 SQLite 兼容模式测试注册、登录、退出、账号隔离、写入、重复导入及默认未配置密钥状态 通过。Edge 通过 Node 转发在 320、390、1280 宽度完成注册、保存、报告和布局回归。测试命令 node test.mjs 和 node browser-test.mjs。生产 PostgreSQL 与真实手机需另验。
追加测试：node ai-test.mjs 使用本地替身检查登录要求、图片格式、对话、联网来源、识图候选值、未确认不入库、个人和全站额度、超额回滚、402 脱敏。真实上游调用需配置站点密钥。
共享额度回归：模拟上游与时间流逝，同一账号连续跨多个分钟窗口使用 499 次，另一账号使用最后一次，之后全站拒绝第 501 次请求。
记录分析回归通过：node diary-test.mjs 用本地模型替身验证账号隔离、跨年七天边界、缺项及零值、去除备注与花费、预览变更、普通对话不传记录、无效请求不扣费。node check.cjs 以模拟 DOM 验证前端预览与发送流程。本次未使用真实日记调用模型。可设置 UI_TEST 为 Chromium 可执行文件路径，在有 Playwright 的环境执行浏览器用例。

## 提问历史和附近购买

Node 24 本地执行 node --check server.mjs、node --check dist/app.js、node test.mjs、node ai-test.mjs、node diary-test.mjs、node history-test.mjs、node check.cjs。新增 SQLite 与模拟上游测试覆盖未登录拒绝、取消保存、102 次提问仅保留最新 100 条、跨账号读取和删除隔离、单删与清空。前端用模拟 DOM 验证计划关键词、点击前不定位、拒绝定位、坐标取整、手填覆盖、联网请求不包含定位和日记、过期响应丢弃。未使用真实付费模型、真实位置或生产账号，手机授权、地图跳转、实时商家结果与生产数据库读写尚未实测。

## 5.3

Node 24.24.0 下运行 npm test，含 test.mjs、ai-test.mjs、diary-test.mjs、check.cjs、history-test.mjs、upgrade-test.mjs。新增临时 SQLite 文件重启、跨账号隔离、乐观锁冲突、非法日期和睡眠、AI 计划确认与数量、偏好开关、已记餐次优先、合计超预算、清单去重和输出转义测试。AI 使用测试替身，前端脚本采用模拟 DOM。以上测试不代表生产数据库重启、真实模型输出、手机定位、商家价格或后台推送验证。

## 5.4

npm test 新增 mobile-test.mjs。使用临时 SQLite 旧表、模拟 Brevo HTTP 响应及模拟 Service Worker 缓存。覆盖无邮件配置拒绝注册、验证码用途隔离、5 次失败、重放、错误密码、重置后旧会话与原密码失效、老账号绑定与邮箱登录、发信失败、应用清单、PNG 尺寸、离线首页及 API 缓存排除。未发送真实邮件，未实测原生手机安装。未启用生产密钥前不代表实际投递通过。

## 腾讯云 SES 迁移

Node 24.24.0 下 npm test 通过。mobile-test.mjs 用本地替身核验 TC3 签名、模板变量、触发类型、单一收件人、HTTP 200 错误体及缺少 MessageId 的拒绝处理，并验证累计请求上限以及注册、绑定、重置、验证码重放、会话撤销。upgrade-test.mjs 验证缺密钥时拒绝新注册与发信。未使用腾讯云真实凭据，未验证域名、模板审核或真实投递。
