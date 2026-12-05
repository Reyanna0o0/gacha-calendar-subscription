# 二游日历订阅

在网页中选择关注的游戏、活动和卡池，生成合并订阅、按游戏拆分或自定义分组的固定链接，供 iPhone、iPad、Mac 等设备的日历客户端使用。后续调整关注内容，继续使用原来的链接。

[打开订阅设置](https://gacha-calendar-direct.pages.dev/settings/) · [部署说明](DEPLOY-FREE.txt) · [开发记录与详细配置](README.txt)

## 项目来源与致谢

本仓库由 [Reyanna0o0](https://github.com/Reyanna0o0) 独立维护，包含网页设置前端、订阅管理、ICS 输出和部署工具。游戏来源与排期解析基于 **[EastMG](https://github.com/EastMG) 开发的 [gacha-calendar-core](https://www.npmjs.com/package/gacha-calendar-core)**，感谢原作者开放核心代码和维护游戏来源。

| 内容 | 来源与说明 |
| --- | --- |
| 原始项目 | [EastMG/dsh-gacha-calendar](https://github.com/EastMG/dsh-gacha-calendar)；core 与 DSH 插件由该仓库构建 |
| 原作者的 core 包 | [npm：gacha-calendar-core](https://www.npmjs.com/package/gacha-calendar-core) |
| core 许可证 | MIT，`Copyright (c) 2026 EastMG`；完整原文保留在 [vendor/CORE-LICENSE.txt](vendor/CORE-LICENSE.txt) |
| 本项目采用的 core | 包含日历订阅适配修复的 [fork 分支](https://github.com/Reyanna0o0/dsh-gacha-calendar/tree/codex/calendar-announcement-coverage)，其构建产物保存在 [vendor/core.mjs](vendor/core.mjs) |
| 具体版本与校验 | [vendor/provenance.json](vendor/provenance.json) 记录上游地址、修复分支、提交 SHA 和构建文件 SHA-256 |
| 向上游贡献 | [EastMG/dsh-gacha-calendar pull/5](https://github.com/EastMG/dsh-gacha-calendar/pull/5)，包含未来活动、跨年日期、独立兑换阶段、公告与概览图解析等修复 |

core 的修改在上述 fork 的源代码中完成，再构建并同步到本仓库。这里的副本包含本项目正在使用的修复，具体内容以记录的提交为准；它与 npm 上游发布包有独立的更新过程。

网页设置、固定订阅链接、用户偏好、ICS 服务及双 OCR 宿主适配在本仓库实现。二维码组件等其他依赖的来源与许可证见 [THIRD-PARTY.txt](THIRD-PARTY.txt)。公告文字与图片的来源链接及内容哈希随对应数据或测试夹具保留。

## 可以做什么

- 搜索并添加游戏与区服，分别选择活动、卡池或两者
- 按版本或公告查看子条目，批量选择或逐项勾选
- 选择完整活动时段、仅结束时间，或开始与结束两个时间点
- 默认自动加入后续新活动，也可切换为只订阅手动勾选的条目
- 复制固定订阅链接、打开日历订阅，或通过二维码在另一台设备添加
- 合并为一个日历，或每款游戏一个日历；日程标题可自动选择、只显示活动名或保留游戏名
- 自定义分组：几款游戏共用一条链接，其余游戏单独订阅；改组名、增减或移动成员后继续使用原组链接
- 使用管理码在其他浏览器恢复设置；保存后继续更新原订阅
- 定期抓取公开来源；图片公告由两套本地 OCR 交叉核对，未知或冲突的时间保留诊断

## 使用

1. 打开[订阅设置页](https://gacha-calendar-direct.pages.dev/settings/)。创建新订阅需要部署者提供的创建码；已有订阅可用管理码恢复。
2. 添加关注的游戏，展开“选择具体活动与卡池”勾选内容；在每款游戏的“日程设置”中选择完整时段或仅结束时间，然后保存。
3. 在顶部选择“合并订阅”“按游戏订阅”或“自定义分组”，并保存。合并模式使用一条链接；按游戏订阅可展开对应链接列表；自定义分组先在“管理分组”中新建组、填写名称并勾选游戏，再展开“获取分组与单独订阅链接”。后续修改仍在同一设置页保存，日历客户端下次拉取时更新。

“自动加入新活动”与“只订阅勾选项”是两种不同的选择方式。选择后者时，新识别出的活动会出现在设置列表中，勾选后才进入订阅。

页面顶部可以直接复制链接或添加到苹果日历；二维码、日历默认设置和跨设备管理按需展开。每款游戏的数据来源、检查时间与诊断位于“日程设置 → 高级 · 数据来源与诊断”。页面跟随设备的浅色或深色外观。

顶部“标题”选项默认采用自动模式：合并和自定义分组日历的日程为“游戏名 · 活动名”，单游戏日历以游戏名命名，日程只显示活动名。所有订阅方式都可以改为“仅活动名称”或“游戏名 · 活动名称”；开始、结束等时间点标记仍保留，改标题沿用原日程身份。

合并链接与各游戏链接同时有效，拆分不额外创建订阅记录或抓取任务。移除游戏后，其原链接返回空日历，刷新后清除旧条目；重新关注恢复同一链接。切换到拆分日历时，需要在日历客户端分别添加，建议取消勾选原合并日历以免重复显示。拆分链接的读取权限仅对应一款游戏；原有合并链接仍能读取全部已关注游戏。

自定义分组中，每款游戏只属于一个组；勾选已在其他组中的游戏会将它移入当前组。未分组的游戏自动显示单独链接。组链接绑定固定组编号，和名称、成员顺序、成员数量无关；日历以组名命名。清空成员会保留组与原链接，并返回空日历；删除组后旧链接也返回空日历，便于客户端清除旧条目。删除后新建同名组会产生新链接，要继续沿用原链接时请保留空组。原合并链接和已有单游戏链接仍有效；同一游戏只勾选一份对应日历即可避免重复。分组不增加来源抓取任务，旧客户端保存时也会保留已有分组。

默认云端工作流每小时第 17 分钟尝试刷新来源，实际执行可能延迟；日历客户端的刷新时间由客户端决定。公告只写“更新后”时不推算开服时刻，礼包与纯售卖内容不作为活动，尚未公布或识别不一致的排期不会被补成猜测的时间。

## 本地运行

需要 Node.js 22 或更新版本。

```bash
git clone https://github.com/Reyanna0o0/gacha-calendar-subscription.git
cd gacha-calendar-subscription
npm ci
CREATE_KEY='replace-with-your-own-create-key' npm start
```

打开 `http://127.0.0.1:8787/settings/`，使用上面自行设置的创建码。默认数据文件位于 `.data/subscriptions.json`。这个本机地址仅用于本地验证；跨设备订阅使用可访问的 HTTPS 部署地址。

本地完整图片识别还需要 macOS、Python 和 Apple Vision，准备方式见 [README.txt](README.txt)。core 本身不依赖这些宿主能力。

## 部署与目录

当前部署组合为 Cloudflare Pages / Workers、D1 和 GitHub Actions。设置页与订阅接口读取 D1，Actions 运行 core 和图片识别并写回日程。部署步骤见 [DEPLOY-FREE.txt](DEPLOY-FREE.txt)。

| 目录 | 用途 |
| --- | --- |
| `client/` | 网页设置、共用订阅组件和二维码代码 |
| `src/` | 订阅服务、日历输出、来源传输和图片核验 |
| `cloudflare/` | Worker、Pages 入口、数据库迁移与网页构建副本 |
| `vendor/` | 固定版本的 core 构建、原作者许可证和来源记录 |
| `tools/` | 构建、core 同步、OCR、抓取与部署检查工具 |
| `test/` | 服务回归与官方公告识别夹具 |
| `.github/workflows/` | 定时更新来源的工作流 |

修改网页后运行 `npm run build:pages` 同步部署产物。更新 core 时使用 `node tools/sync-core.mjs <已提交并通过检查的core目录>`，同步构建文件及来源记录。

```bash
npm test
npm run build:pages
npm run test:cloudflare
npm run test:pages
```

已安装 Chrome 时，可运行 `npm run test:settings` 检查实际页面交互、手机宽度布局和深色模式。它使用独立浏览器与测试数据，不读取个人订阅；截图与检查记录写入忽略提交的 `Evidence/settings-ui/`。

数据库、部署密钥、个人订阅链接、管理码和本地验证记录不随源码分发。已支持的游戏仍可能存在公告缺失、源站变化或识别分歧，来源状态会单独显示。
