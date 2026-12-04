二游日历 · 订阅功能初版
2026-12-04 · Cloudflare 免费服务已部署，未提交商店、未另开前端 PR

公网入口
https://gacha-calendar-direct.pages.dev/settings/
Pages 正式入口与原 Worker 共用 D1；原有关注设置、订阅令牌及日程保持一致
新入口的真实 ICS 200、HEAD 200、ETag 304、HTTPS 跳转和原入口内容一致性已验证
用户已确认 Pages 检测页在 iPhone 关闭代理时，Wi-Fi 和蜂窝网络均可连接
用户随后确认：关闭代理后，Pages 实际订阅成功并显示日程；取消一个游戏后，苹果日历下拉刷新也成功移除对应日程
原 workers.dev 订阅及手动刷新已获 iPhone 确认，但需要代理；后台自动刷新尚未验证
改用 Pages 需在苹果日历中更换一次订阅地址，之后修改关注列表仍沿用同一链接
来源抓取成功率须单独看设置页状态
本机测试订阅不会自动变成公网订阅，首次上线需要在服务端另行创建

2026-12-03 本机预览修正
手机扫码“验证失败”的地址为 127.0.0.1，只指向扫码设备自身
本机模式现在隐藏二维码和手机扫码引导，链接标记为“本机测试链接”
共享组件已同步到 DSH 和扩展；随后用户改为准备长期部署，并要求尽量免费
下列 12 月 2 日浏览器报告与截图是历史验证，不能代表此次界面修正

长期部署
免费方案的代码与部署步骤见 DEPLOY-FREE.txt
Cloudflare Pages 提供面向手机的设置页及订阅接口，与原 Worker 共用 D1 持久存储
GitHub Actions 每小时第 17 分钟抓取来源，继续通过原 Worker 写入同一份 D1
两种入口复用同一份服务代码，不复制用户数据库；Pages 不开放后台抓取接口
源码与实际账户配置分离；数据库、密钥、个人订阅链接和管理码均不在 Git 仓库内
本机 Node 模式仍可独立运行，以下既有说明主要针对 Node 模式

目录与分工
本目录：独立 Node 订阅服务、两个前端共用的设置组件、测试与证据
../gacha-calendar-dsh-subscription：DSH 插件独立检出，分支 codex/calendar-subscription
../gacha-calendar-extension-subscription：浏览器扩展独立检出，同名分支
此前 gacha-calendar-core-next 与核心修复 PR 保持独立

已经实现
- 在两个现有设置页内配置日历订阅，首次连接带入当前可见游戏
- 订阅关注与桌面展示独立；选游戏/区服、登记来源、卡池/活动、完整档期/开始结束节点
- 默认合并为“我的二游日历”，标题带游戏名
- 固定订阅链接、本地生成的二维码、跨端管理码、读取与保存
- 只读订阅令牌与管理令牌分离；服务端只保存管理令牌的 SHA-256
- 管理码在浏览器扩展 chrome.storage.local 或 DSH 页面 localStorage 保存
- 同一管理码可在另一端绑定；修订号冲突会提示重新读取
- 解除本机绑定不删除线上订阅；明确删除线上订阅后只读链接失效
- 按“游戏 + 两侧来源选择”共享抓取缓存；Node 模式每 30 分钟，Cloudflare 模式由每小时 Actions 刷新
- Node 模式使用原子 JSON，Cloudflare 模式使用 D1 持久化，服务更新后链接和日程标识保持不变
- 活动改期沿用日程 UID、递增 SEQUENCE；来源失败保留已有数据并标注
- 过去 30 天的已结束活动保留供客户端刷新；最远接受 120 天后的明确档期

启动服务
需要 Node 22 或更新版本；本机使用 Node 24.22.3 验证
在此目录运行：
  CREATE_KEY='请替换为至少12字符的自选创建码' node src/main.mjs
默认监听 127.0.0.1:8787，数据库保存在 .data/subscriptions.json
打开 http://127.0.0.1:8787/preview/ 可试用相同的订阅组件
“创建码”填写启动时设置的 CREATE_KEY；仅创建新订阅时需要
服务启动不需要 npm install，core 与前端二维码模块已随源码固定保存

此本机地址不能直接给另一台 iPhone 使用，也不应复制成正式订阅
公网验收前需要部署持续运行的服务，并设置稳定的 HTTPS 域名
不要把本机 HTTP 验证成功当成 iPhone 已完成订阅验收

在扩展中使用
扩展检出的 dist/ 是已构建的开发目录，可在隔离浏览器中加载已解压扩展
设置页顶部新增“日历订阅”区域
展开“服务连接”，填服务地址和创建码，点击连接服务
扩展只在此操作时请求该服务域名的可选访问权限
首次带入桌面启用游戏，确认并调整后点创建订阅
之后只需读取订阅、保存设置；链接不变
重新构建：在扩展目录 npm ci，再 node build.mjs
本分支版本号未更改，仍为 0.2.37；本地面板原有 core 依赖仍为 0.15.0
订阅使用服务器的目录与数据，二者的来源更新可能不同

在 DSH 中使用
插件检出已生成 lib/client.js，构建方式仍为 node build.mjs
订阅组件通过 CalendarSubscriptionSettings 挂入真实 CalendarSettingsPage
没有向 core 的公开接口或抓取代码加入订阅功能，core 文件 SHA 与修复分支相同
本次没有替换用户真实 DSH 安装；界面验证使用实际构建产物、React 和隔离宿主
实际 DSH 的页面协议、CSP、CORS 允许来源以及 localStorage 生命周期仍需安装验收
本初版管理绑定保存在当前页面来源的 localStorage，不是 DSH 配置同步

部署配置
HOST：默认 127.0.0.1；容器监听可配置 0.0.0.0
PORT：默认 8787
PUBLIC_URL：默认 http://127.0.0.1:8787；正式使用必须是稳定 HTTPS 源地址
CREATE_KEY：创建订阅所需的操作码，至少 12 字符；请使用高强度随机值
ALLOWED_ORIGINS：允许调用管理 API 的页面来源，逗号分隔
DATA_FILE：数据库文件位置；部署时必须挂载持久存储卷
HTTPS 终止、来源限制、连接和请求限额、备份由部署层配置
本机开发时允许 loopback 网页与扩展来源；公网模式必须明确配置允许来源
初版最多 100 份订阅，单进程 JSON 数据库，不支持多实例同时写同一文件
正式服务域名需同时配置为扩展可选授权目标和 DSH 的可访问来源
同一服务保持 PUBLIC_URL 不变；已有链接不应依赖临时隧道地址

接口
GET /health：进程状态，不代表每个数据源健康
GET /api/games：服务器固定版本的可选游戏与登记来源
POST /api/subscriptions：X-Create-Key 验证，创建并返回一次性管理密钥
GET /api/subscriptions/:id：Bearer 管理密钥读取配置和来源状态
PUT /api/subscriptions/:id：Bearer + revision，保存完整配置，冲突返回 409
DELETE /api/subscriptions/:id：Bearer 管理密钥删除订阅
GET /cal/:id/:readToken.ics：只读日历，支持 ETag，首次更新未完成返回 503
GET /preview/：共用组件开发预览，无账号体系

来源与日期边界
- core 固定为修复提交 1d6281f，来源、许可证与 SHA 在 vendor/ 中
- 服务不接受任意自定义 URL，只接受 core 登记的备选来源
- 出站请求限制到 core 的代理与直连域名；重定向也校验，DNS 结果绑定公网 IPv4
- 单次来源请求 15 秒、响应 8 MB；没有绕过登录、验证码或源站限制
- 时间未知的记录不捏造钟点；core 未返回的未来公告或图片内容不会自行补齐
- 同名活动按侧别、阶段和邻近起点匹配；跨 45 天视为新一期
  公告更名或相同标题的复杂重复仍需上游稳定来源 ID，不能宣称已覆盖所有改名情况
- 来源不再列出某活动，不直接推断为撤销；保留到过期策略清理
- 目前不生成 VALARM；开始/结束节点是日程展示，不保证手机提醒
- 不自动检测用户是否已经在苹果日历订阅，也不控制苹果日历刷新频率

检查与证据
  node --test test/*.test.mjs
  node tools/probe-live.mjs
  npm ci
  npm run build:pages
  npm run test:pages
  node tools/sync-clients.mjs
  HEADED=1 node tools/test-browser.mjs
浏览器检查需要 Playwright 对应 Chromium（npx playwright-core install chromium）
脚本使用独立测试配置，不使用日常浏览器 profile；首次域名授权需浏览器允许
DSH 在默认时区与 UTC 各 7803 项通过，原有域名守卫 11 项通过
扩展构建、静态校验、原有设置/日历导出/提醒回归和权限说明检查通过
一并修正扩展 --check 原有的清空 dist 行为及每分钟构建标记导致的误报
订阅 API 测试覆盖创建、固定链接、权限隔离、并发冲突、重启、删除、共享刷新、改期和失败缓存
浏览器报告覆盖真实扩展设置页与 DSH 隔离设置页之间的创建、绑定和更新
线上抽查 FGO 与夜幕之下：4 次来源请求均 HTTP 200，生成 12 条日程
夜幕之下仍标记卡池未配置；未对全 63 条目做服务端实网验收
Pages 的真实本地运行时与隔离 D1 通过 7 项检查，覆盖设置读取保存、固定链接、缓存更新和权限校验
2026-12-02 的检查没有包含 iPhone；2026-12-04 原 Worker 订阅和手动刷新获手机确认，需代理
同日 Pages 检测页获手机 Wi-Fi 与蜂窝直连确认；随后实际订阅和取消游戏后的手动刷新也获免代理确认
当前截图使用明确标记的测试夹具；真实抓取证据另存 server-live.json / .ics
详情见 Evidence/；复现后报告会更新，旧截图不应当作新代码的验收结果

后续验收
接着验证：苹果日历后台刷新、服务器活动改期后客户端更新、
设备时区、来源失败时的旧数据，以及实际 DSH 宿主联网
本次没有发布 npm、商店更新、GitHub Release 或向上游提交这批新功能
