# 二游日历订阅

**选好游戏，订阅一次，把活动安排留在你常用的日历里。**

在网页中关注游戏、挑选活动和卡池，生成固定的 ICS 订阅链接。iPhone、iPad 和 Mac 可以直接用苹果日历订阅，无需安装或签名专用 App。以后增减游戏、调整活动和分组，保存后由日历客户端刷新同一条链接。

[打开设置页](https://gacha-calendar-direct.pages.dev/settings/) · [使用说明](docs/USAGE.md) · [自建服务](docs/DEPLOYMENT.md) · [下载 v0.1.0](https://github.com/Reyanna0o0/gacha-calendar-subscription/releases/tag/v0.1.0)

> 当前实例创建新订阅需要维护者提供的**创建码**；已有订阅可用自己的**管理码**恢复。没有创建码时，可以按部署说明搭建自己的实例。下载源码只用于开发或部署，普通使用者直接打开网页即可。

## 可以做什么

| 你想做的事 | 对应功能 |
| --- | --- |
| 只看关注的游戏 | 搜索游戏与区服，分别选择活动、卡池，逐项勾选 |
| 先看到重要内容 | 优先推荐版本剧情、角色故事、小游戏与战斗挑战，保留手动选择 |
| 只记住活动截止时间 | 完整活动时段、仅结束时间、开始与结束两个时间点 |
| 按自己的习惯整理 | 所有游戏合并、每个游戏独立，或几款游戏自定义分组 |
| 让日历标题更简洁 | 自动标题、仅活动名、游戏名与活动名三种选择 |
| 之后随时调整 | 分组改名、增减成员、修改活动选择，沿用原订阅链接 |
| 换设备继续管理 | 用管理码恢复设置，二维码与复制链接便于添加订阅 |

页面支持移动端和深色外观。来源诊断、跨设备管理等操作收在折叠区域。按版本或公告整理的活动子条目显示在网页中；苹果日历仍按独立日程展示。

## 第一次使用

1. 打开[设置页](https://gacha-calendar-direct.pages.dev/settings/)，点击「添加游戏」，选择游戏与区服。
2. 填入创建码，点击「创建订阅」。首次数据获取完成后，可以展开「选择具体活动与卡池」继续调整。
3. 选择「合并订阅」「按游戏订阅」或「自定义分组」，点击「保存设置」。
4. 点击「添加到苹果日历」，或用 iPhone 扫描二维码。之后只需在网页保存修改，日历刷新时会同步。

详细操作、智能推荐规则、固定链接说明与刷新排错见 [使用说明](docs/USAGE.md)。

## 项目来源与致谢

本项目由 [Reyanna0o0](https://github.com/Reyanna0o0) 独立维护和发布，网页设置、订阅管理、ICS 输出、智能推荐及云端部署在本仓库实现。

游戏目录、数据来源与排期解析基于 **[EastMG](https://github.com/EastMG) 开发的 [gacha-calendar-core](https://www.npmjs.com/package/gacha-calendar-core)**，原项目为 [EastMG/dsh-gacha-calendar](https://github.com/EastMG/dsh-gacha-calendar)。感谢原作者开放核心代码并维护游戏来源。

当前附带的 `vendor/core.mjs` 是我们的 [fork](https://github.com/Reyanna0o0/dsh-gacha-calendar/tree/codex/calendar-announcement-coverage) 构建，包含未来活动、跨年日期、活动与兑换阶段分离、官方全文及图片公告解析等适配；这些核心修改通过 [上游 PR #5](https://github.com/EastMG/dsh-gacha-calendar/pull/5) 提交。订阅服务有自己的版本与发布流程，使用的 core 以 [provenance.json](vendor/provenance.json) 中的提交和校验值为准。

- [核心来源与修改说明](docs/CORE-ADAPTATIONS.md)：原 core、核心修复、宿主与前端的具体分工。
- [MIT 许可证](LICENSE)：本仓库独立实现的代码；原 core 的 `Copyright (c) 2026 EastMG` 和完整许可证保留于 [CORE-LICENSE.txt](vendor/CORE-LICENSE.txt)。
- [第三方说明](THIRD-PARTY.txt)：二维码库、OCR 依赖及相关来源；第三方代码和公告材料保留各自的权利与声明。

## 更新与当前边界

默认云端任务在每小时第 17 分钟尝试抓取已订阅的来源。图片公告使用两套本地 OCR 核对，确认后的排期自动进入日历；没有明确日期或识别相互矛盾的内容保留诊断。智能推荐使用本地规则，不调用付费 AI。

GitHub Actions 可能排队或延迟，苹果日历的刷新时间也由客户端决定。保存设置不会立即触发手机刷新；「刷新活动列表」读取的是服务已经获取的数据。现有 Pages 入口已在实际 iPhone 上验证过无代理订阅和手动刷新，不能据此保证所有网络都能访问或后台即时更新。

游戏目录包含的条目不代表公告完整覆盖。源站变动、未公开排期和图片分歧仍可能造成缺失；礼包、纯售卖内容不算活动，公告仅写「更新后」时不推算具体开服时间。新游戏仍需登记并适配真实来源。

v0.1.0 发布内容为**独立网页与订阅服务**。原 DSH 插件、浏览器扩展的集成实验保留在开发记录中，本次下载包不包含它们的安装包。版本记录见 [CHANGELOG.md](CHANGELOG.md)。

## 本地运行与部署

需要 Node.js 22 或更新版本。

```bash
git clone --branch v0.1.0 https://github.com/Reyanna0o0/gacha-calendar-subscription.git
cd gacha-calendar-subscription
npm ci
CREATE_KEY='replace-with-your-own-create-key' npm start
```

打开 `http://127.0.0.1:8787/settings/`，使用自行设置的创建码。数据默认保存在 `.data/subscriptions.json`。该地址仅用于本机验证；手机订阅需要持续可访问的 HTTPS 服务。

云端方案使用 **Cloudflare Pages / Workers + D1 + GitHub Actions**：网页与日历接口读取 D1，Actions 运行 core 和图片识别后写入共享日程。按免费方案配置起步，额度与可用性以平台实际情况为准。完整步骤、OCR 环境和升级方法见 [部署说明](docs/DEPLOYMENT.md)。

## 开发与反馈

| 目录 | 用途 |
| --- | --- |
| `client/` | 网页设置与共用订阅组件 |
| `src/` | 订阅管理、ICS、推荐规则、来源传输与图片核验 |
| `cloudflare/` | Worker、Pages、D1 迁移和网页构建副本 |
| `vendor/` | 固定 core 构建、原作者许可证和来源记录 |
| `tools/` | 构建、同步 core、OCR、部署与验证工具 |
| `test/` | 服务回归与公告识别夹具 |
| `docs/` | 使用、部署和来源适配说明 |

```bash
npm test
npm run build:pages
npm run test:cloudflare
npm run test:pages
npm run test:settings
npm run package:deployment
```

界面检查需要本机 Chrome，使用隔离的测试数据。完整图片识别需要 macOS、Python 与 Apple Vision；core 和网页本身不依赖这些宿主环境。部署包输出到 `deployment-package/`，包含校验清单，数据库、密钥、个人订阅链接和管理码不随源码分发。

反馈缺失活动时，请在 [Issues](https://github.com/Reyanna0o0/gacha-calendar-subscription/issues) 提供游戏与区服、活动名、官方公告链接和来源诊断，避免贴出管理码或个人订阅地址。修改 core 时先在 fork 中修改源代码、验证并提交，再运行 `node tools/sync-core.mjs <core目录>` 同步构建与来源记录。

[历史开发记录](README.txt)仅用于追溯；当前用户操作与部署以 `docs/` 为准。
