# WarehouseTwin 八周复盘

源码基线：Day 55 / `8a0fd65`。这是基于合成数据的 WMS、Web3D 和软件车仿真，不是工业控制或已上线服务。Day 55 已按用户要求收口为发布流程演练，未发布 v1.0.0。

| 周 | 实际交付 | 首选证据 |
| --- | --- | --- |
| 1 · Day 1–7 | 布局坐标、身份与仓库授权、库存详情、参数化 3D 和 2D 入口 | [首个场景验收](../reports/day-07-acceptance.md) |
| 2 · Day 8–14 | 收货与质检、出库预占、账本和盘点约束 | [WMS 实录验收](../reports/day-14-acceptance.md) |
| 3 · Day 15–21 | A*、持久 tick、单车上架与出库，人工确认发运 | [单车闭环](../reports/day-21-acceptance.md) |
| 4 · Day 22–28 | 多车占格、单容量许可、封路、载货故障恢复与充电 | [车队验收](../reports/day-28-acceptance.md) |
| 5 · Day 29–35 | 快照水位与实时补缺、运营指标、历史布局和独立回放 | [运营验收](../reports/day-35-acceptance.md) |
| 6 · Day 36–42 | 发运日报待办、Redis 重试、实库并发与停库验证 | [正确性矩阵](../reports/day-42-acceptance.md) |
| 7 · Day 43–49 | 实例化、分开测展示与后端、本机 HTTPS 候选、资源诊断与恢复 | [性能口径](../reports/day-46-acceptance.md) · [恢复与长测](../reports/day-48-acceptance.md) · [候选验收](../reports/day-49-acceptance.md) |
| 8 · Day 50–56 | 干净环境终验、讲解录像、简历与练习、发布原理与复盘 | [终验](../reports/day-50-acceptance.md) · [录像](../reports/day-52-acceptance.md) · [演练](../reports/day-55-acceptance.md) |

## 从数据库讲到画面

一个出库单先预占，再由软件车取货进入 TRANSIT，卸货进入暂存；库内搬运不减少全仓现存，人工发运才扣减。NestJS 在[仓库事务锁](../apps/api/src/warehouse-state.ts)内提交账本、任务阶段和事件水位；runner 的 lease、epoch 与版本拒绝迟到写者。浏览器读[一致快照](../apps/api/src/inventory.controller.ts)，Socket.IO 确认通知按 seq 恢复或补缺；Query 缓存确认状态，Zustand 管界面，R3F 根据布局和业务 ID 画 3D，2D 重用同一业务数据。位姿是显示采样，不是库存更新；[历史回放](../apps/api/src/replay.ts)读取旧布局与归档帧，不重跑调度也不写库存。

## 三个最难的问题

1. **失败后不能丢货、重扣或凭空完成。** 暂存和发运分开、在途为明确库存位置；断库时未提交 tick 和业务效果一起消失，接管后拒绝旧 runner。[停库与对账](../reports/day-55-acceptance.md)
2. **命令成功不等于 UI 已同步。** 取消后旧快照仍带原任务 ID，立即维修会得到 409。响应水位只作为下一次操作的下限，而不是把 POST 响应拼成新库存。[Day 49 反例](../reports/day-49-acceptance.md)
3. **路径局部可用不等于车队有活性。** A* 找几何路径；冲突、许可与等待另判定。固定对向场景可能无进展，应保货、报告阻塞，而不是让一台车消失来完成任务。[Day 39 不变量](../reports/day-39-acceptance.md)

## 三个仍未解决的限制

1. **活性与规模：**不保证任意地图上的任务最终完成；没有单仓 50 台实测，多仓扩容只是[设计题](day-54-scaling-design.md)。
2. **真实设备：**没有接 AGV/AMR、PLC、传感器或工业安全联锁；软件故障不是现场控制经验。
3. **生产运行：**没有公网发布、客户负载、SLA 或长期稳定性验证。单机帧间隔、绘制调用和约半小时本地长测不能相互替代，更不能外推生产结论。

## 如果重做

先用 2D 把收货、在途、发运和对账闭环做通，再接一小块 3D；把派生日报与展示热力推迟到权威链稳定后，不先追求车数。保留最有价值的决定：库存、任务阶段和确认事件有同一个提交边界，而画面可以晚一点追上，不允许自己创造事实。

[岗位匹配与 30 分钟口述练习](career-fit.md) · [已有技术故事](interview-stories.md)
