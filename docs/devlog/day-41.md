# Day 41 — 仓库诊断、对账和回放保留

日期：2026-11-30（Asia/Shanghai）；开工时本地和 GitHub main 均为 `925ae4973310bab78ff4a7c2336639935753c89b`。Day 40 已有真实断库、重连、跨仓隔离验收。Day 41 不改变库存、任务调度、权限或实时游标协议。

## 两组改动

1. 业务运输/上架审计与提交事件共用写入时生成的 requestId；用账本任务 ID 查询审计、车队 claim/机器人和事件 seq。可选 Socket 日志记录重连游标、ACK 区间和 DB 读取耗时。仓库诊断复用对账 SQL，在一份只读快照中返回在途差异、派生日报待办、有限样本等待、重规划和 tick 间距。
2. 演示仓回放保留：先 dry run 选择真实锚点，校验其后事件连续且每个 tick 有对应帧。明确授权执行时，在同一事务清掉锚点前旧帧并保存 replay floor；不删除任何 WarehouseEvent、库存、审计、日报或布局。历史 API 返回 410 和最早时间，UI 显示该提示。

## 排查顺序

1. 先确认数据库和目标空间、仓库，再对账。以实际任务 ID 运行 `pnpm warehouse:ops inspect <spaceId> <warehouseId> [taskId]`。非一致时输出 `WAREHOUSE_RECONCILIATION_MISMATCH` 并退出 1；依据 `TRANSIT` 的货位 ID、实际和预期差异检查流水，不自动修账。
2. 用 trace 的 requestId 对上审计条目；账本任务 ID 与车队 claim ID 不同，机器人和 tick 通过 claim 关联。启用 API 环境变量 `WAREHOUSE_OPS_LOG=1` 后，按仓库匹配 Socket 日志的 `after < seq <= through`。ACK 只证明这次连接确认一页，不能证明浏览器渲染。requestId 是业务审计键，不是全链路 HTTP trace；旧事件可能无该字段。日志不含请求体、货品、用户、会话或 cookie。
3. 回放清理只允许连接本机 PostgreSQL、预置演示仓 A/B 的准确 ID 对，且需设置 `WAREHOUSE_DEMO_RETENTION=1`。先运行 `pnpm warehouse:ops retain <spaceId> <warehouseId> <anchorSeq>`，检查 `earliest`、`through` 和 `oldFrames`。只在确实要永久移除旧帧时重复同一命令并带 `--apply`。保留 anchor 与其后事件段；执行阶段重新校验窗口，积压太大导致操作超时则整段回滚。410 时重新选择范围，不把旧时间显示成第一帧；409 的缺基线/段应按损坏处理。

## 口径与限制

- PostgreSQL 是唯一权威；诊断和历史用 RepeatableRead。执行保留时按既有顺序先拿仓库写锁，避免推进在校验与清理中间穿过。触发器只允许删除明确演示仓且严格早于 floor 的帧；保留段中的帧和全部事件依旧不可改。状态和可见 floor 同步生效。
- 最近至多 240 条车队 tick/导航事件仅供诊断；tick 间距超额由相邻持久时间戳差减去 tickMs 得出，不是调度延迟、端到端耗时或 SLA。等待按车 × tick，重规划按发生搜索的车数（含无路），旧导航事件单列未测；日报积压是 PostgreSQL 意图，不是 Redis 深度。
- 保留不自动运行，也不承诺完整清理 PostgreSQL 历史存储。共享事件还服务实时补缺、报表和诊断，不能当作回放专属数据删除。

验收见 [Day 41 验收报告](../../reports/day-41-acceptance.md)。
