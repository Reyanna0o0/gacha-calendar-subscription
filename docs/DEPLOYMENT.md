# 部署与维护

[返回项目首页](../README.md) · [使用说明](USAGE.md)

本指南对应 v0.1.0，面向想运行自己实例的维护者。普通用户直接使用已有服务即可。部署需要稳定的 HTTPS 地址和持久化数据；仅上传静态网页不能提供持续更新的个人订阅。

## 架构与准备

| 组件 | 作用 |
| --- | --- |
| Cloudflare Pages | 面向用户的设置页、管理 API 和固定 ICS 地址 |
| Cloudflare Worker | 保留独立服务入口，并接收后台抓取结果 |
| Cloudflare D1 | 两个入口共用的订阅设置和日程数据库 |
| GitHub Actions | 每小时第 17 分钟尝试运行 core、双 OCR，再上传共享日程 |

需要 Node.js 22+、npm、Cloudflare 账号和自己的 GitHub 公开仓库。本指南使用锁文件中的 Wrangler 版本。Cloudflare 配置采用免费方案起步；Pages Functions 与 Workers 共用请求额度，D1 有独立用量限制。公开仓库的标准 GitHub 托管 runner 免费，工件、缓存和平台额度仍需维护。参见 [Pages 计费](https://developers.cloudflare.com/pages/functions/pricing/)、[D1 计费](https://developers.cloudflare.com/d1/platform/pricing/)与 [GitHub Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions)。

从 [v0.1.0 Release](https://github.com/Reyanna0o0/gacha-calendar-subscription/releases/tag/v0.1.0) 下载部署包并解压，或检出该标签源码。部署包与源码都需要配置自己的账号，不能直接沿用仓库中占位的数据库编号。

```bash
npm ci
npm test
npm run build:pages
```

`build:pages` 同时更新 Worker 静态资源和游戏目录，再生成 `cloudflare/pages-dist/`。后续命令均从仓库/解压包根目录执行，除非明确要求切换目录。

## 1. 创建 Worker 与数据库

使用设备授权登录，按终端提示完成 Cloudflare 官方验证：

```bash
npx wrangler login --device --browser=false --use-keyring --scopes account:read user:read workers:write workers_scripts:write d1:write pages:write
npx wrangler d1 create gacha-calendar-subscriptions
cp cloudflare/wrangler.jsonc cloudflare/wrangler.local.json
```

编辑已被 Git 忽略的 `cloudflare/wrangler.local.json`：

- `name`：自己的 Worker 名称。
- `d1_databases[0].database_id`：刚创建的 D1 ID，绑定名仍为 `DB`。
- `d1_databases[0].database_name`：实际数据库名称。
- `vars.PUBLIC_URL`：可在首次部署取得地址后，填写自己的固定 Worker HTTPS 源地址，不含 `/settings/` 路径。
- `vars.ALLOWED_ORIGINS`：仅同源网页使用时留空；接入扩展等外部前端时填写明确的 Origin，逗号分隔。

初始化数据库：

```bash
npx wrangler d1 migrations apply DB --remote --config cloudflare/wrangler.local.json
```

生成两个不同的随机密钥，分别用于创建订阅和后台同步。可将下面的命令运行两次，把结果保存在自己的密码管理器中，不提交到仓库：

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npx wrangler secret put CREATE_KEY --config cloudflare/wrangler.local.json
npx wrangler secret put SYNC_KEY --config cloudflare/wrangler.local.json
npx wrangler deploy --config cloudflare/wrangler.local.json
```

`secret put` 会交互式读取值；若首次要求创建 Worker，请核对名称。部署后保存固定的 `https://你的Worker.账户子域.workers.dev` 地址，写入上述 `PUBLIC_URL` 后再部署。不要把日历读取接口放在需要浏览器交互登录的 Access 页面后面。

## 2. 增加 Pages 用户入口

Pages 复用同一份 D1，Worker 继续接收 Actions 的抓取结果。

```bash
mkdir -p .data/pages-deploy
cp cloudflare/pages/wrangler.jsonc .data/pages-deploy/wrangler.jsonc
```

编辑 `.data/pages-deploy/wrangler.jsonc`：

| 字段 | 值 |
| --- | --- |
| `name` | 自己的 Pages 项目名，例如 `my-gacha-calendar` |
| `pages_build_output_dir` | `../../cloudflare/pages-dist` |
| `d1_databases[0].database_id` / `database_name` | 与 Worker 相同的 D1 |
| `vars.PUBLIC_URL` | `https://自己的项目名.pages.dev` |

Pages 命令从包含该配置的目录运行。将下列 `YOUR_PROJECT` 替换成自己的实际项目名：

```bash
cd .data/pages-deploy
node ../../node_modules/wrangler/bin/wrangler.js pages project create YOUR_PROJECT --production-branch main --force
node ../../node_modules/wrangler/bin/wrangler.js pages secret put CREATE_KEY --project-name YOUR_PROJECT
node ../../node_modules/wrangler/bin/wrangler.js pages deploy --project-name YOUR_PROJECT --branch main
cd ../..
```

Pages 的 `CREATE_KEY` 使用与 Worker 相同的创建码。Pages 不需要 `SYNC_KEY`，其 `/internal/` 路径不接收后台同步。此版本 Wrangler 的 `--force` 用于明确创建 Pages 项目；已有项目只需构建和部署，不重复创建。

Pages 配置不添加 `account_id` 字段；需要指定账号时使用 `CLOUDFLARE_ACCOUNT_ID` 环境变量。生产入口以 `PUBLIC_URL` 为准，部署专属预览域名会返回 404。项目名和生产域名确定后应保持稳定，否则客户端需要更换订阅地址。

## 3. 启用自动抓取

把本项目源码保存在自己的公开仓库默认分支中，或 fork 后在 Actions 页面启用工作流。在仓库 Settings → Secrets and variables → Actions 配置：

| 类型 | 名称 | 内容 |
| --- | --- | --- |
| Variable | `SUBSCRIPTION_URL` | Worker 的 HTTPS 源地址，不是 Pages 地址，也不带 `/settings/` |
| Secret | `SUBSCRIPTION_SYNC_KEY` | Worker 上 `SYNC_KEY` 的同一值 |

Actions 不需要 Cloudflare 管理令牌，也不需要用户管理码。未配置 `SUBSCRIPTION_URL` 时，刷新工作流会跳过。

先打开 Pages 的 `/settings/`，使用创建码创建一份关注列表，然后在 Actions 中手动运行 **Refresh calendar sources**。工作流只抓取有人订阅的来源组合。首次抓取完成前，ICS 返回 503、网页隐藏二维码；抓取完成后重新读取即可获取正式链接。

工作流使用 `macos-15`、Python 3.11 和两套本地识别器，图片识别按内容哈希缓存。`image-text-evidence` 工件保存来源健康与识别证据 14 天。运行器排队可能造成延迟，公开仓库长期无活动也可能暂停定时任务；应检查最近成功运行，而不只看 cron 表达式。规则见 [GitHub 定时任务说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)。

## 4. 验证订阅

1. 在手机日常使用的 Wi-Fi 和蜂窝网络分别打开 Pages 设置页，确认真实可达。
2. 检查每款游戏的来源状态和最近检查时间；`/health` 正常不代表各来源均成功。
3. 首次抓取完成后添加日历，核对实际活动和时间。
4. 修改活动选择并保存，确认同一 ICS 链接的内容变化，再在手机日历列表下拉刷新核对。
5. 记录手机手动刷新和自动刷新分别观察到的结果；不要用其中一个代替另一个。

本项目当前实例已经验证过 Pages 无代理订阅与手动刷新。不同网络、域名及之后的可用性仍需在实际使用环境确认。

## 升级已有实例

先备份数据库和私有配置，再检查新版本的更新记录。v0.1.0 整理已有线上功能，不新增数据迁移；已有订阅可以继续使用。

```bash
npm ci
npm test
npm run build:pages
npm run test:cloudflare
npm run test:pages
npx wrangler deploy --config cloudflare/wrangler.local.json
cd .data/pages-deploy
node ../../node_modules/wrangler/bin/wrangler.js pages deploy --project-name YOUR_PROJECT --branch main
cd ../..
```

保留原 D1、`CREATE_KEY`、`SYNC_KEY`、域名和私有配置。Worker 与 Pages 共用服务代码，修改接口时须更新两个入口。GitHub Release 归档版本与 Cloudflare 部署是两个操作：推送代码或创建 Release 本身不会自动部署网页。

如果已有手机订阅使用另一域名，新域名需要在客户端添加一次；不要为了切换域名删除共用的线上订阅记录。正常调整游戏、分组或活动不需要换域名或重建订阅。

## 本地开发与 OCR

```bash
CREATE_KEY='replace-with-your-own-create-key' npm start
```

访问 `http://127.0.0.1:8787/settings/`。默认 JSON 数据库位于 `.data/subscriptions.json`，Node 模式每 30 分钟刷新；仅在自己的电脑上验证时无须配置 Cloudflare。

完整双 OCR 需要 macOS 和 Python 3.11（与工作流一致）：

```bash
python3.11 -m venv .data/ocr-venv
.data/ocr-venv/bin/python -m pip install -r tools/ocr-requirements.txt
xcrun swiftc -O tools/read-image-vision.swift -o .data/read-image-vision
OCR_PYTHON="$PWD/.data/ocr-venv/bin/python" OCR_VISION_BINARY="$PWD/.data/read-image-vision" CREATE_KEY='replace-with-your-own-create-key' npm start
```

其他系统可以运行网页、Node 服务和文本解析，但不能把缺少 Apple Vision 的环境视为完整双 OCR 部署。图片模型不在 Release 中分发，由依赖安装提供。

Node 自建公网服务需自行配置 HTTPS 反向代理与持久存储。`NODE_ENV=production` 时要求 `PUBLIC_URL` 为公网 HTTPS 源地址、`DATA_FILE` 为持久卷中的绝对路径、`CREATE_KEY` 至少 32 字符；默认监听 `0.0.0.0`。JSON 存储按单进程设计，不能让多实例同时写同一文件。当前 Node / Cloudflare 实现均限制最多 100 份订阅。

## 备份与分发

D1 可导出至私有路径：

```bash
npx wrangler d1 export DB --remote --config cloudflare/wrangler.local.json --output /你的私有目录/calendar-backup.sql
```

备份包含用户订阅数据，勿加入公开仓库。恢复前保存当前数据并确认目标数据库。源码中的数据库 ID 是占位值；本机 JSON 记录不会自动迁移到 D1。

`npm run package:deployment` 从明确文件清单生成 `deployment-package/`，保留许可证、使用说明、core 来源记录和 `deployment-manifest.json`。清单记录版本及各文件 SHA-256；Release 同时提供 ZIP 的 `SHA256SUMS.txt`。包内不含 `.data/`、凭据、真实账号配置、`node_modules/` 或个人订阅。

[DEPLOY-FREE.txt](../DEPLOY-FREE.txt)和 [README.txt](../README.txt)保留历史部署及开发记录；新部署以本指南为准。
