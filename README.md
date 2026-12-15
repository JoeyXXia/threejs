# WarehouseTwin

面向仓库运营流程的数字孪生演示：从收货、质检、上架，到预占、搬运、暂存与人工确认发运，在同一套台账和 3D / 2D 界面中追踪一批货的去向。**地图、SKU 和演示账户均为合成样本；库存真实写入 PostgreSQL，车辆完全由软件模拟**，不接入真实仓库或机器人。

**看演示**：[业务：收货到发运](reports/day-52-business.webm) · [技术：故障、断线与回放](reports/day-52-technical.webm) · [讲解与复录步骤](scripts/browser-checks/day52-demo.md) · [本机 HTTPS 候选启动](infra/demo.md) · [合成数据来源](data/layouts/README.md)。两段为标准模式的本机合成 QA 实录，未提供已验证的公网入口。

![合成仓演示节选：带货故障与独立只读回放](docs/media/warehouse-day52.gif)

*上图摘自 Day 52 技术演示。更早的素材另见 [Day 21 单车截图](docs/media/warehouse-demo-v03.gif)、[Day 21 业务录像](reports/day-21-demo.webm)和 [Day 35 运营录像](reports/day-35-demo.webm)。*


| 三个亮点 | 从哪里验证 |
| --- | --- |
| **库存可对账**：收货增加库存，搬运经过虚拟 TRANSIT 库位，暂存不扣全仓现存，确认发运才扣。 | [事务设计与源码](docs/architecture.md#库存与事务) · [正确性与竞争复验](reports/day-42-acceptance.md) |
| **调度可恢复**：A* 规划网格路径，车队按 tick 协调下一步；载货故障保留库存与资源，恢复继续原任务。不保证自动解死锁。 | [调度设计与源码](docs/architecture.md#调度与恢复) · [故障演练](reports/day-49-acceptance.md) |
| **实时与历史分开**：HTTP 快照与确认序号用于恢复；位姿只用于显示；历史按归档帧和当时布局读取。 | [同步设计与源码](docs/architecture.md#同步与回放) · [断网及持续回归](reports/day-50-acceptance.md) |

[架构、坐标、权限与 ADR](docs/architecture.md) · [简历与三个技术故事](docs/interview-stories.md) · [本机性能测量](reports/day-46-acceptance.md)（注明硬件、样本和测量边界，不代表生产容量） · [候选版验收](reports/day-49-acceptance.md) · [干净检出复验](reports/day-50-acceptance.md)

## 本地运行

使用 Node **22.14.0**、pnpm **11.25.0**。以下为已在 Windows 复验的 PowerShell 路径，从仓库根目录运行：

```powershell
pnpm install --frozen-lockfile
pnpm db:generate
pnpm setup:local
pnpm db:local
```

`setup:local` 生成带随机密码的根 `.env`，不会覆盖已有文件。新副本或并行验收时，**在执行 `db:local` 前**设置 `$env:WAREHOUSE_LOCAL_PG_PROFILE='fresh-qa'`，按源码路径和标识隔离便携 PostgreSQL 的数据目录，避免复用旧库角色。该设置不影响 Docker；不设置则沿用原有便携库。Windows 便携库数据位于 TEMP、可被系统清理，只用于本地演示。若 5432 已占用，为新副本在自己的 `.env` 中将 `DATABASE_URL` 改到空闲本机端口；迁移、seed 和 API 使用同一个地址。

保留数据库终端，另开终端：

```powershell
pnpm db:migrate
pnpm seed
pnpm reconcile
pnpm dev
```

打开 [Web](http://127.0.0.1:5173)，使用 `admin@demo.local`、`operator@demo.local` 或 `viewer@demo.local`，密码见本地 `.env` 的 `DEMO_PASSWORD`。上述账号只访问空间 A，`other@demo.local` 只访问 B；不要提交密码、Cookie 或数据目录。seed 重跑不重置已有业务数据或密码；既有库升级先生成客户端、迁移，不要 reset。

[API 存活检查](http://127.0.0.1:3000/health) 不检查数据库。开发 Web 将 `/api` 转发给 API，若更改 API 端口需同步 `API_PROXY_TARGET`。无 WebGL 时可用 2D 货位列表。可按 [Day 49 的步骤](reports/day-49-acceptance.md#复验和独立操作步骤) 手动走完上架、发运、故障和回放；标准模式与本机 HTTPS 候选的按钮和额度不同。

如已安装 Docker，可用 `docker compose --env-file .env -f infra/compose.yaml up -d postgres` **替代**便携数据库。基础 Compose 绑定本机 5432，不能与同端口的便携库并行。迁移与 seed 完成后，按需通过 `docker compose --env-file .env -f infra/compose.yaml --profile reports up -d --build report-worker` 开启日报 worker 与内网 Redis；核心 WMS 不要求它们。恢复操作和代次限制见 [日报重试验收](reports/day-37-acceptance.md)。

## 如何验证

| 命令 | 检查内容与前置条件 |
| --- | --- |
| `pnpm check` | lint、类型检查、构建；首次先执行 `pnpm db:generate`。 |
| `pnpm reconcile` | 读取目标仓库数据库快照，核对余额、预占、订单、在途和暂存约束；有差异退出非零。 |
| `pnpm smoke --dev-api --with-auth` | 临时 API / Web 代理、登录与退出；需要已迁移并 seed 的开发库，使用 13000 / 15173。不验证 WebGL。 |
| `pnpm test:unit` / `pnpm test:integration` | Vitest；真实临时 PostgreSQL、Node 测试及 Jest/Supertest。集成默认占用 15432 及测试 API 端口，不清空开发库。可选真实 Redis 验证见 [Day 50](reports/day-50-acceptance.md)。 |
| `pnpm qa:browser` | 独立临时库浏览器场景；脚本及运行方法见 [浏览器复验说明](scripts/browser-checks/README.md)。 |

## English summary

WarehouseTwin is a warehouse operations and digital-twin demo. Follow a synthetic batch from receiving and inspection through putaway, allocation, staging, and operator-confirmed dispatch. PostgreSQL owns inventory and simulation checkpoints; React and R3F visualize committed state, with a 2D fallback and an independent historical replay. Vehicles are simulated. The repository documents local correctness and performance tests, not industrial control or production capacity.

## 数据、资产与许可

- [合成布局与期初库存](data/layouts/README.md) 来自仓库编写的布局文件与 seed，例：空库初始化时每仓 17 个货位、62 件库存。运行中的数字以 PostgreSQL 查询与对账为准。
- 场景中展示的地面、货架与车辆用 [源码内几何](apps/web/src/warehouse/WarehouseScene.tsx) 构造；首屏 GIF 来自 Day 52 合成 QA 技术演示。第三方依赖各自沿用上游许可；不把素材来源说明当作项目授权。
- 当前源码基线未发现项目级 LICENSE，本页不授予开源许可，也不替仓库所有者选择许可证。
- [每日计划](doc/planning/WarehouseTwin-56天每日计划.md) · [阶段说明](docs/releases/) · [开发日志](docs/devlog/) · [验收报告](reports/)
