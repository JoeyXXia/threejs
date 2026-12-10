# Day 50 验收 — 干净环境回归

日期：2026-12-10（Asia/Shanghai）。基线 `1ed49ef330dfdc8cf1227a8404bfb0914b397ed4`，与 GitHub main 和 `v0.7.0-rc.1` 一致。本轮只修便携开发环境隔离、补浏览器测试入口及证据，不改业务或发布标签。

## 环境与重建

- Windows，Node 22.14.0、pnpm 11.25.0。先尝试 `git archive` 配 Windows `tar.exe`，部分中文文件名解包失败；未用不完整目录测试。改用 `git clone --no-hardlinks --no-checkout` 到本地新目录、`git checkout --detach <基线 SHA>`。开工检查 `.env`、`node_modules`、`.pnpm-store`、`.local` 均不存在。冻结安装重新下载依赖；仍依赖本机已有 Node/pnpm、Chrome、Docker 镜像及便携 PostgreSQL 二进制缓存，不是净操作系统或离线安装。
- README 便携 PostgreSQL 追加显式 profile 后，在独立端口 15650 用 `setup:local` 生成该副本专用密码，迁移后 seed 两次。2 仓、4 个账户，两个仓各 **17 个货位、11 笔期初流水、现存 62 件**；重复前后不变，均对账一致。未复用原开发库的数据或密码。未设置 profile 时仍保留原来的默认路径。
- README 的 `pnpm reconcile` 输出 consistent=true、无库存或预占差异；`pnpm smoke --dev-api --with-auth` 验证健康、404、HTML/模块转换、代理、登录、访问范围、退出及撤销 Cookie。

## 浏览器回归（生产静态构建，三个新 Chrome）

| 会话 | 实际结果 |
| --- | --- |
| WMS 与回放 | 入库加 4 件（62 → 66），上架不加总量，暂存保留 4 件预占；提前发运拒绝 409，正式发运回到 62 / 预占 0。丢失响应后同键重试未重复发运；对账一致。回放 tick 1 → 60、业务写 0；真空仓现存为 0；一次 503 保留确认库存，刷新恢复。 |
| 故障恢复 | 暂扣取消后的快照，维修保持禁用直到水位确认；载货故障在 tick 19，刷新保留载荷与许可，载货取消拒绝 409，继续原任务在 tick 56 完成。viewer 控制拒绝 403；对账一致。 |
| 断网 / 重连 / 切仓 | 人为跳过 seq 3，通过真实历史请求补齐；注入一次 410 后新订阅 1 次。浏览器离线时后台另有提交，重连追到 seq 8、预占 4；迟到 A 响应未改 B 的水位和余额，撤销会话后历史 401。410 和缺包是浏览器代理注入，不是公网故障实测。 |

## 单测、集成与重启

冻结安装、Prisma 生成和 `pnpm check` 通过。单测 **154 项**（模拟 59、Web 95）；集成 **177 项**（Node 78、Jest/Supertest 99），0 失败、0 跳过。PostgreSQL 18.6 / Windows x64，真实库重启后 4 个隔离库的流水、预占、订单、在途及暂存对账通过。产品仍有原来的 Vite 分块提醒。

| 计划项 | 本轮证据 |
| --- | --- |
| T01–T06 | 浏览器刷新及真库重启；Day 38 的多连接过账去重、容量竞争、取货故障、暂存不扣量、盘点竞争回归。 |
| T07–T10 | 固定地图的 A* 对照，以及车辆同格/换边、通道、封路、原地停住、能量准入与充电回归。 |
| T11 | 真 API 进程退出后恢复；真 PostgreSQL 中断的未提交 tick 19 未保留，从已提交 tick 18 / seq 22 恢复，epoch 1 → 2，旧 runner 被拒，最后取放 2 笔、对账通过。时间仅对隔离夹具有效。 |
| T12–T14 | 实时缺口重放、只读归档和权限集成，加上上面的三个浏览器会话。没有把未实现的外部导出计为通过。 |
| T15 | 实际 Docker Redis 暂停期间待办保留，恢复后处理；BullMQ 失败预算、显式重跑、提交后 ACK 前退出，均保持每个来源唯一逻辑结果。 |
| T16 | 生产构建连续 **30 分 24 秒**（上海 09:05:33–09:35:57），11 轮发运、封路/解封、暂停/恢复、回放/返回、库存对账均通过。 |

T16 使用同一页、API 和 PostgreSQL，不重启、不刷新。已确认 tick 52 → 513、seq 65 → 646；回放中关闭此前的实时连接、返回后每轮一个 Canvas 与一个活动连接。11 次 GC 后采样均为 **999 个 DOM 节点、248 个监听器**；JS 堆从 12,151,452 到 14,580,956 字节，不能据此宣称任意时长无堆增长。样本在本地 `output/day50-rc-clean/source/output/playwright/day-48-4af4bf6c/samples.ndjson`，SHA-256 `717320069fee8625bcdb88c04d1d76b964ea63596c8c5dceeca224fe165e96e1`。

**结论：Day 50 本地验收通过。** 覆盖上述环境和故障夹具；公网 HTTPS 项沿用 Day 47 延期，不是生产发布或兼容性全量结论。

## 复验入口

- 干净副本：`pnpm install --frozen-lockfile`、`pnpm db:generate`、`pnpm check`、`pnpm test:unit`。按 [README](../README.md) 用独立便携 PostgreSQL profile 运行 `setup:local`、`db:local`、`db:migrate`、两次 `seed`、`reconcile`、`pnpm smoke --dev-api --with-auth`。
- 集成：有本地 `redis:7.4-alpine` 镜像时，设置 `$env:TEST_DISPATCH_REDIS='1'` 与 `$env:TEST_API_PORT_BASE='20600'` 后执行 `pnpm test:integration`。集成的隔离 PostgreSQL 用 15432；另选空闲 API 起始端口时预留其后测试端口。
- 为三个浏览器场景分别启动 [隔离 QA](../scripts/browser-checks/README.md)，任选空闲 API/PG 回环端口，加 `QA_WEB_MODE=preview` 使用生产构建。Web 15174 跑 `day20-putaway-dispatch.js` 后跑 `day49-review.js`；Web 18449 跑 `day25-recovery.js`；Web 18146 先跑 `day50-network-login.js` 再跑 `day40-fault-matrix.js`。T16 另建 Web 18448 环境并运行 `./scripts/day48-soak.ps1 -Minutes 30`。
- 原始记录在本地 `output/day50-rc-clean/`；不提交副本、录屏、会话、密码或测试库。
