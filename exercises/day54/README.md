# Day 54 独立练习（先不要打开参考解）

建议把三题各自写到本地临时文件，不看参考解、不让 AI 写。独立完成后再用下方命令和对照案例复核。仓库提供的参考实现是自动生成并验证的，不是你的提交。

1. **优先队列（15 分钟）**：实现稳定小根堆，数值小的先出，同优先级先入先出。不把数组每次完整排序；说明 push/pop 复杂度，并能画出 pop 时如何选左右子节点。例：入 a=3、b=1、c=1，弹出 b，再入 d=-1，后续应 d/c/a。
2. **序号 reducer（15 分钟）**：每仓独立处理已验证序号，丢弃旧/重复项。确认到 7 后收到 10、9、10 时仍为 7，再收到 8 时推进到 10。加入缓冲上限与基线动作，说明过期基线不能清掉重同步状态。提示：这些是通知，不是可应用到库存的增量。
3. **两条对账 SQL（20 分钟）**：先独立写 SELECT。练习表字段：movement(warehouse, source, destination, qty)，balance(warehouse, stock_key, on_hand, reserved)，allocation(warehouse, source, transit, staging, qty, status, phase)。stock_key 已编码地点、SKU、批次、质量。第一条按库存键合计流水双腿，第二条按活动订单和阶段核对预占；缺余额行、缺流水行、另一仓同键都要处理。此教学样例只覆盖出库预占，不可代替包含上架、容量和订单等完整约束的生产对账。

## 独立完成后再核对

- [参考解](reference.mjs) · [用例](reference.test.mjs) · [现存 SQL](on-hand.sql) · [预占 SQL](reserved.sql) · [PostgreSQL 夹具](sql-check.mjs)。
- 仓库根目录执行 `node --test exercises/day54/reference.test.mjs` 和 `node exercises/day54/sql-check.mjs`。后者复用现有便携 PostgreSQL，在回环 15754 启用独立临时库，仅用练习临时表；不读开发 .env，结束停库。不需要新依赖，需先完成仓库依赖安装并确保端口空闲。
- 最后中途改变一个边界（例如同优先级稳定性、低序号缺口或转入暂存的预占位置），先写失败用例再改自己的实现。没有发现实际缺陷就记录“未发现”，不要编造修复。另用 [系统设计题](../../docs/day-54-scaling-design.md) 做不看答案的口述。
