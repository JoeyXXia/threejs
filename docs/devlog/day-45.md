# Day 45 — 面板提交与 runner 超时

日期：2026-12-04（Asia/Shanghai）；本地和 GitHub main 开工基线 `d1ff435bee7b0fed871afd45ebd04156df85bc56`，Day 44 已验收并推送。本轮仅推进 Day 45。

1. **React 提交**：开发态用 React Profiler 单独计数车队/单车面板。把两个每 500 ms 更新状态的定时器改为按活动状态、已确认 tick 和快照时间安排的一次性陈旧截止；空闲不再按时钟重渲染，卸载或进度变化取消旧定时器。位姿仍从原有 PoseBuffer 进 R3F ref，不经过业务状态。
2. **runner 调度**：单车、多车共享 250 ms 调度诊断，分别观察唤醒延迟、未完成的 sweep 与完成后超预算。启用 `WAREHOUSE_OPS_LOG=1` 才记录结构化摘要，同类五秒限频；仍调用原有 advance，不补跑、不并行执行、不断言超时就是 SQL 慢。PostgreSQL 仍是已提交 tick、epoch、流水和事件的权威。
3. **定位而不是猜测**：用同一隔离仓比较空闲提交，观察首屏快照与运营查询时序；单独对固定网格 A* 采样。没有证据支持引入 worker、改 SQL 或改变查询启用条件。见 [验收报告](../../reports/day-45-acceptance.md)。未做 Day 46。
