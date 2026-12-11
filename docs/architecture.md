# 从账本到画面：WarehouseTwin 架构索引

这里描述 Day 50 验收后的候选代码边界。业务入口和复现命令见 [README](../README.md)。先问「谁能改变库存」，再看「画面如何追上确认状态」。

| 层 | 职责 | 不负责 |
| --- | --- | --- |
| NestJS / Prisma / PostgreSQL | 验证身份、范围和业务前置条件，持久化流水、余额、预占、任务、检查点、事件与回放帧。 | 不相信客户端提交的库存、路径、actor 或 tick。 |
| TypeScript 仿真与 runner | 计算路线和逐步提案，服务端校验租约、归属及版本后提交。 | 不连接 AGV、AMR、PLC；路径搜索不保证车队活性。 |
| React / TanStack Query / Zustand | Query 缓存服务端快照；Zustand 管 UI 选择、图层及回放播放状态。 | 不作为库存或车队运行权威。 |
| Three.js / R3F / Drei | 把布局和确认状态投影到 3D；高频姿态用 ref 更新，保留 2D 入口。 | 插值不触发取放、发运，也不写业务状态。 |

## 地图与坐标

[合成布局](../data/layouts/README.md)以带版本的正交网格描述区域和设施。X 对应列，Z 对应深度，Y 向上。格心是 `origin + (index + 0.5) × cellSize`；反向转换取整并检查半开边界。默认样本格长 1 米，格 (2,3) 的地面中心是 (2.5,0,3.5)。货位业务 ID 不等于网格坐标；车辆目标是可通行的地面服务格，不驶入货架实体，也不模拟楼层举升。见[转换函数](../apps/web/src/warehouse/coordinates.ts)、[坐标测试](../apps/web/src/warehouse/coordinates.test.ts)和[场景](../apps/web/src/warehouse/WarehouseScene.tsx)。

## 库存与事务

- 收货使在库总量增加、库存进入 QC/HOLD；质检通过更改质量状态而不是重复入账。建立运输预占来源和目标容量。取货从来源转入 TRANSIT，卸货从 TRANSIT 转入目标；两段库内转移守恒。出库暂存保留预占，人工发运才扣现存。载货故障不能直接取消或删掉在途货物。
- WMS 和仿真共用[仓库与 runtime 锁](../apps/api/src/warehouse-state.ts)。业务写入、流水、确认事件同事务提交；序号在仓锁内递增，回滚不留下该事件。发运动作同事务建立报表待办，异步 BullMQ/Redis 不参与库存权威；不能把消息重投描述成全局恰好一次。
- 看[上架入口](../apps/api/src/transport/putaway.service.ts)、[取放阶段](../apps/api/src/transport/transport.service.ts)和[对账源码](../packages/database/reconcile.cjs)。用[竞争复验](../reports/day-38-acceptance.md)区分幂等重试、并发竞争和事务回滚；余额显示不能替代对账。

## 调度与恢复

- [纯仿真](../packages/simulation/src/)分开路径搜索与[车队协调](../packages/simulation/src/fleet.ts)。四邻接 A* 解决指定网格的几何路径；下一步协调另查占格、迎面换边、目标冲突和单容量资源。空闲或故障车辆仍能阻挡通路，许可不会仅因 runner 租约失效而释放。
- [持久车队入口](../apps/api/src/simulation/fleet.service.ts)应用运行状态和写入围栏。旧 epoch、旧版本或过期提案不能覆盖已提交状态。无可行路线时暂停，保留在途货物与资源。支持有界重规划、受控恢复和显式等待诊断，不承诺任意地图无死锁、自动挪车或完成时限。
- [真实断库与旧 runner 拒绝](../reports/day-40-acceptance.md)验证恢复边界；[候选故障操作](../reports/day-49-acceptance.md)包含载货故障，但使用标准 QA，候选访客不开放故障控制。

## 同步与回放

- 浏览器从[一致的 HTTP 快照](../apps/api/src/inventory.controller.ts)读取布局、库存和运行状态；[Socket.IO 网关](../apps/api/src/realtime/warehouse.gateway.ts)传递已提交的变更。以确认 seq 去重与恢复，缺口回补，过期游标重新取基线。断网或基线未确认时禁用场景写入。见[同步入口](../apps/web/src/warehouse/useRealtimeSnapshot.ts)和[同步单测](../apps/web/src/warehouse/realtime-sync.test.ts)。
- [位姿缓冲](../apps/web/src/warehouse/pose-buffer.ts)只用于显示，允许合并较旧样本，不能替代业务事件水位；不因新坐标而认定取货成功。
- [回放查询与记录](../apps/api/src/replay.ts)读历史帧、确认水位及当时布局，[回放视图](../apps/web/src/warehouse/ReplayView.tsx)独立于实时连接。拖动与倍速是只读查询和播放，不重跑现有算法，也不改变运营账本。归档窗口有限，见[历史保留复验](../reports/day-41-acceptance.md)。

## 权限与演示边界

[身份入口](../apps/api/src/auth/auth.guard.ts)验证会话，API 和 Socket 分别按空间/仓库授权；viewer 仅能读有权限且对该角色开放的内容，不能因只读角色取得所有台账。业务写入受角色和领域条件约束，盘点审批与普通录入分开。Web 按钮显隐只是提示，不替代服务端检查。开发同源代理与生产 Secure Cookie 的区别见[候选环境说明](../infra/demo.md)，隔离、会话及恢复证据见 [Day 42 矩阵](../reports/day-42-acceptance.md)。本机候选另限三车与每仓运输预算，不等于标准开发模式或公网服务。

## 七份优先阅读的 ADR

这些 ADR 保留做决策时的前提，不把其中「后续实现」当作当前状态。现状以上文源码及验收为准。

| ADR | 读它解决的问题 |
| --- | --- |
| [0001 范围与坐标](adr/0001-scope-and-coordinates.md) | 为什么用整数网格与件数？ |
| [0002 身份与仓库访问](adr/0002-identity-and-warehouse-access.md) | 用户、空间、仓库怎样隔离？ |
| [0004 场景数据与交互](adr/0004-scene-data-and-interaction.md) | Query、Zustand 与 3D 在哪分工？ |
| [0007 搬运账本](adr/0007-transport-ledger.md) | 为什么暂存不会减少仓内总量？ |
| [0011 持久 runtime 与事件](adr/0011-persistent-runtime-and-events.md) | 为什么进程重启不重做已提交业务？ |
| [0013 车队协调](adr/0013-persistent-fleet-coordination.md) | 为什么 A* 与下一步通行是两件事？ |
| [0016 故障阶段恢复](adr/0016-phase-preserving-device-recovery.md) | 为什么载货故障不能取消并释放资源？ |

### 实测阅读顺序

[Day 42 正确性矩阵](../reports/day-42-acceptance.md) → [Day 46 独立测量渲染与持久仿真](../reports/day-46-acceptance.md) → [Day 49 浏览器候选审查](../reports/day-49-acceptance.md) → [Day 50 干净环境复验](../reports/day-50-acceptance.md)。这些测试不等于生产容量、安全认证或真实设备兼容性。
