# 核心来源与适配修改

[返回项目首页](../README.md)

## 原作者与固定来源

本项目基于 **EastMG** 开发的 [gacha-calendar-core](https://www.npmjs.com/package/gacha-calendar-core)，原始源码位于 [EastMG/dsh-gacha-calendar](https://github.com/EastMG/dsh-gacha-calendar)。core 提供游戏目录、登记的数据来源、公告抓取解析和引擎接口，是本项目的基础依赖。

原 core 使用 MIT 许可证，`Copyright (c) 2026 EastMG` 及完整许可文本保留在 [vendor/CORE-LICENSE.txt](../vendor/CORE-LICENSE.txt)，不会用本项目作者名替换。

v0.1.0 使用的是包含我们修复的 fork 构建，不等同于 npm 上游发布包：

| 项目 | 固定信息 |
| --- | --- |
| core 源码 fork | [Reyanna0o0/dsh-gacha-calendar](https://github.com/Reyanna0o0/dsh-gacha-calendar) |
| 开发分支 | `codex/calendar-announcement-coverage` |
| 此版 core 提交 | [`c167080e4b734ac84113d772e09f713ac8e308e0`](https://github.com/Reyanna0o0/dsh-gacha-calendar/commit/c167080e4b734ac84113d772e09f713ac8e308e0) |
| 构建文件 | [`vendor/core.mjs`](../vendor/core.mjs) |
| SHA-256 | `ae620d0b155eae99765169c4f65b38d8353ecee7365ddc5da624f542259e1c4d` |
| 机器可读来源记录 | [`vendor/provenance.json`](../vendor/provenance.json) |
| 上游贡献 | [EastMG/dsh-gacha-calendar PR #5](https://github.com/EastMG/dsh-gacha-calendar/pull/5) |

本仓库是独立的订阅产品仓库。服务的 `v0.1.0` 是本项目版本号，不代表原作者发布了同版本 core；上游 PR 的合并进度也不作为本服务发布的前置条件。

## 在 core 源码中完成的适配

这些修改先在 fork 的源代码中完成，经过构建后同步到本仓库，不直接手改 `vendor/core.mjs`：

- **日历用途的时间覆盖**：保留已公告的未来活动，处理跨年日期；不把尚未公布的起点补成确定时间。
- **活动与兑换阶段分开**：活动结束和奖励兑换截止分别输出，避免把整个活动错误延长到兑换结束。
- **公告内容补全与来源调整**：读取官方 TapTap 全文、正文段落及相关图片；对绘旅人、无期迷途等已检查来源补充或调整选项。
- **图片与概览公告接入**：core 提供公告图片、归属和来源上下文，接收宿主核验后的文字，继续由核心解析排期；支持已适配的概览图、分栏标题和后续详细公告对照。
- **失败与缺失状态**：改善未来数组回退、损坏响应、HTTP 状态处理和来源诊断；没有有效排期与抓取失败分别报告。
- **活动结构与事实字段**：提供有官方依据的版本/公告分组、活动类别和条目自身的上下文，供订阅服务使用。

上述能力针对已登记来源及已覆盖格式。新游戏、变化后的网页结构和不同版式仍可能需要补充适配与回归样本。

## 在本订阅仓库实现的功能

| 部分 | 实现与责任 |
| --- | --- |
| `client/` | 独立网页、搜索游戏、活动选择、分组、固定链接与二维码、移动端和深色外观 |
| `src/preferences.mjs`、`src/feeds.mjs` | 用户偏好、手动覆盖、合并/单游戏/分组订阅及稳定编号 |
| `src/recommendations.mjs` | 根据 core 提供的事实识别重要活动、自动选择和排序；推荐规则属于服务层 |
| `src/calendar.mjs` | ICS 日程、显示方式、标题、稳定 UID 和改期更新 |
| `src/transport.mjs` | Node 请求宿主、已登记域名检查和传输限制 |
| `src/image-text.mjs`、`src/image-consensus.mjs`、`tools/read-image*` | 图片下载与缓存、PP-OCRv4 和 Apple Vision 双识别、段落/标题/日期一致性核对 |
| `cloudflare/`、`.github/workflows/` | Pages / Workers 接口、D1 持久化和定时抓取 |

完整双 OCR 在 macOS 宿主上执行，不嵌入 core，也不在手机或 Cloudflare 请求内运行。识别器在本地运行，无付费模型 API；相互矛盾或缺少可靠时间的结果保留诊断，不自动批准。人工核对过的历史转录只作参考，后续自动流程不依赖逐图人工批准。

## 后续如何升级

1. 在 core fork 中修改 `src/client/` 等真实源文件，补充适用的解析回归与来源域名检查。
2. 执行 core 的构建和测试，确认生成文件与源码一致，并把该版本提交。
3. 在本仓库运行 `node tools/sync-core.mjs <已提交的core目录>`，同步构建、来源提交和哈希。
4. 验证服务回归、来源访问和活动选择；涉及界面/云端契约时再验证对应界面、Worker 和 Pages。
5. 发布本服务的新版本；通用核心修复继续向原作者提交或更新 PR。

单独的核心测试通过，不代表所有真实官网可抓取；本地页面检查也不代替手机订阅验证。版本说明会区分这些证据。

## 许可证与内容归属

本仓库独立实现的代码采用 [MIT](../LICENSE)。core、二维码组件和 OCR 依赖分别保留原作者及各自许可，详见 [THIRD-PARTY.txt](../THIRD-PARTY.txt)。游戏名称、公告文字、图片与其他游戏素材属于其各自权利人；来源链接与内容哈希随对应数据或测试夹具保留。
