# Day 42 验收 — v0.6 正确性证据矩阵

日期：2026-12-01（Asia/Shanghai）。复验代码基线：`3d7d597d1a50f37b775a42a4625f92c8ad0409d5`（Day 41）；Day 42 只提交文档，阶段标签指向含本报告的提交。以下编号对应 [总计划第 10 节](../doc/planning/WarehouseTwin-项目总计划.md#10-核心验证清单)。

## T01–T15：分别看本轮覆盖与历史证据

| ID | 本轮默认入口 | 可追溯证据与范围 |
| --- | --- | --- |
| T01 货位刷新与重启 | 数据库重启及对账复验；未重录 Chrome | [Day 7](day-07-acceptance.md)、[Day 14](day-14-acceptance.md) 当时核对场景、API 数量和刷新；本轮数据库重启不等同于同场景重新录制。 |
| T02 重复过账 | 真实多连接 | [Day 38](day-38-acceptance.md)：收货、取货、卸货、发运按各自业务动作只记一次；发运待办与业务事务同提交。 |
| T03 库存与目标容量竞争 | 真实多连接 | [Day 38](day-38-acceptance.md)：失败的竞争者不占库存、不超容量、不留下半成品。 |
| T04 拾货后故障 | 真实事务与 runner | [Day 38](day-38-acceptance.md)、[Day 41](day-41-acceptance.md)：保持原认领及在途库存，恢复只放货一次；在途异常可报可追。 |
| T05 暂存不扣量 | 真实多连接 | [Day 38](day-38-acceptance.md)：暂存前拒绝发运，暂存不减全仓现存；故障回滚后重试只扣一次。 |
| T06 盘点与分配竞争 | 真实多连接 | [Day 38](day-38-acceptance.md)：分别固定盘点先、预占先；不能覆盖另一事务已建立的余额或预占。 |
| T07 A* 与 BFS 对照 | 固定种子单测 | [Day 39](day-39-acceptance.md)：在四邻接等权网格校验合法路径和最短步数；无路或非法端点不返回伪路线。 |
| T08 同格、换边与单通道 | 固定种子加 PostgreSQL 集成 | [Day 23](day-23-acceptance.md)、[Day 39](day-39-acceptance.md)：检查逐 tick 占格、换边和实际资源持有者，不以任务全部完成作为通过条件。 |
| T09 封路、带货故障与闭环等待 | 固定种子加 PostgreSQL 集成 | [Day 24](day-24-acceptance.md)、[Day 39](day-39-acceptance.md)：不可走时暂停保货、保留物理占位；闭环等待告警，不宣称自动解锁。 |
| T10 低电与独占充电 | 固定种子加 PostgreSQL 集成 | [Day 26](day-26-acceptance.md)、[Day 39](day-39-acceptance.md)：服务端不足电量拒绝认领，满电不释放仍占据的充电格。 |
| T11 runner 与 PostgreSQL 中断 | 进程重启、真实停库 | [Day 40](day-40-acceptance.md)：未提交取货不可见，接管提升 epoch，旧提案拒绝，原任务能继续。 |
| T12 重复、缺口与恢复 | 真 HTTP/Socket 后端复验；未重跑 Chrome 故障链 | [Day 30](day-30-acceptance.md) 有真实过期游标拒绝；[Day 40](day-40-acceptance.md) 的 Chrome 受控丢包、重复、410 与离线是历史实测。 |
| T13 回放等价与隔离 | 快照/帧集成和前端单测；未重跑浏览器拖动 | [Day 33](day-33-acceptance.md) 顺播/拖到同帧摘要一致，回放发出 0 次业务写和 0 条实时连接；[Day 41](day-41-acceptance.md) 验证保留边界。 |
| T14 仓库切换与权限 | 订阅、鉴权和历史权限复验；未重跑 Chrome 切仓 | [Day 29](day-29-acceptance.md)、[Day 32](day-32-acceptance.md)、[Day 40](day-40-acceptance.md)：跨仓拒绝、旧 A 请求不能覆盖 B、撤销后历史 401；外部导出接口未实现，不能算已验收。 |
| T15 BullMQ/Redis | PostgreSQL 待办原子性及数据库幂等复验；未启用两条可选真实 Redis 用例 | [Day 36](day-36-acceptance.md) 有暂停/恢复；[Day 37](day-37-acceptance.md) 有重试耗尽、重跑、提交后 ACK 前退出。历史通过不等于本轮通过或全局恰好一次。 |

## 失败反例、修正与复验证据

- **真实 PostgreSQL 中断（T11）**：Day 40 让取货写入发生在事务内，但在提交前实际停库。事务内看见 tick 18，独立连接只见 tick 17 / seq 21；重启仍从旧水位恢复。还观察到原跨断库连接返回 `P1017`；验收夹具修正为回收隔离连接池后再核对，不伪造旧连接无缝复用。第二 runner 将 epoch 从 1 提至 2，旧提案 409，原任务最终取放各一次。证据见 [Day 40 报告](day-40-acceptance.md) 与 [断库脚本](../scripts/day40-database-outage.mjs)。
- **真实仓库写锁竞争（T06 等）**：Day 38 首次完整回归另有一次封路夹具 409，确认 runner 在地图计算后先提交。夹具只对明确的版本围栏冲突重读并有限重试，不放宽业务断言；最终复跑确实进入该分支后通过。[实测与 PostgreSQL 屏障](day-38-acceptance.md) 记录 20 轮的 36 个实际锁等待，不是生产并发覆盖率。

## 如何复验与解读

```powershell
pnpm db:generate
pnpm check
pnpm test:unit
$env:TEST_API_PORT_BASE='13040' # Windows 默认测试端口不可用时换用
pnpm test:integration
git diff --check
```

- **种子与调度**：WMS 使用仓库合成种子与真实 PostgreSQL 多连接的显式屏障，见 [竞争测试](../tests/transport/day38-contention.test.cjs)。算法的固定 uint32 基础种子为 0、1、42、4294967295 和 `Math.imul(i, 0x9e3779b9) >>> 0`（i 为 1–28）；组合种子为 0–7，见 [种子矩阵](../packages/simulation/src/seeded-invariants.test.ts)。可设 `DAY39_SEED` 单独复跑，但不能将其当作全矩阵通过。
- **SQL**：以一个 RepeatableRead 快照比对实体及虚拟货位余额与正负流水；另验预占、任务阶段、在途/暂存/容量，见 [现行对账 SQL](../packages/database/reconcile.cjs)。[重启门禁](../scripts/integration.mjs) 还核对事件 count/max 与 runtime seq、检查点、回放帧摘要，遇差异强制非零退出。
- **CI**：[现有 workflow](../.github/workflows/ci.yml) 已在正常 push/PR 运行生成、构建、单测和隔离集成门禁，无需新增工作流。远端 CI 是独立证据，本地通过不代替远端结果。
- **模型限制**：离散格、确认步和单容量资源，不涵盖几何车体、速度制动、传感、设备协议或现场安全；有限种子不证明全局无死锁或每单最终完成。没有生产时延、规模承诺或真实机器人验证。T16 连续运行、场景进出以及 Day 43 的绘制/帧耗时优化不在本轮。

## 本轮实测（2026-12-01，上海时间）

- Windows x64、Node 22.14.0、pnpm 11.25.0、PostgreSQL 18.6；全部集成使用隔离数据库。生成、lint、类型和构建通过；150 项单测通过（模拟 59、Web 91），其中全种子矩阵完成 160 个 A*/BFS 查询和 2,509 个安全步进检查。
- `pnpm test:integration` 退出 0：Node 75 项、Jest 99 项，共 174 项通过；可选 Redis 2 项跳过。WMS 矩阵再次记录 20 轮、36 个锁等待；四个隔离库真实重启后对账一致。
- 本轮真实停库发生在事务内 tick 28，另一连接的可见检查点为 tick 27 / seq 31；重启后确认保存旧水位，epoch 1→2，旧提案拒绝，最终到 tick 47 / seq 53，仅两条取放流水。这个切点不是 Day 40 历史切点，也不是生产恢复 SLA。
- 未运行新的浏览器脚本、真实 Redis 故障或 T16。Vite 分包提示及 Jest 本地嵌套工作树同名包提示仍在；未改打包或删除本地工作树。原始本地 TAP/JSON 不提交。
