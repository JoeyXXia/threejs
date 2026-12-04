# Day 45 验收 — React 面板与 runner 调度观测

日期：2026-12-04（Asia/Shanghai）；基线 `d1ff435bee7b0fed871afd45ebd04156df85bc56`；Windows 本机、Node 22.14.0、隔离 QA PostgreSQL/NestJS、Chrome。没有改生产连接、数据库结构或状态协议。

## 实测

| 检查 | 实际结果 |
| --- | --- |
| 同一 Chrome、同一空闲演示仓，React Profiler | 基线 3109 ms 内面板提交 7 次、仓库页面提交 0 次，无仓库 HTTP 请求；修改后 3104 ms 内面板提交 1 次、仓库页面提交 1 次，同窗口有 1 次 `operations` 轮询（14 ms）。因此不是“零重渲染”，候选的固定 500 ms 心跳已移除。 |
| 活动车队 / StrictMode | 3239 ms 内 13 个不同 mesh tick、13 个位姿包，仓库页面提交 3 次、快照 GET 3 次。来回切仓各保持 1 个连接，回放及离线阶段为 0，回实时与回网后恢复 1。 |
| 首屏 HTTP 时序 | 以首个 `snapshot` 起点为零，浏览器测到快照 130 ms；首个 `operations` 在 +147 ms 发起，17 ms 完成，后续轮询在 +5182 ms 发起。运营查询有意等首份已授权快照才启用。浏览器时间包含传输、应用和数据库，不能归因于 SQL；未改变查询顺序。 |
| A* CPU 局部采样 | 32×24 网格，列墙 `x % 5 === 3`，第 12 行通行；(0,0)→(31,23)。热身 20 次后 200 次均找到路径，算法自报 elapsedMs：p50 0.072 ms、p95 0.185 ms、最大 0.318 ms。不代表大地图或生产 event loop。 |
| 调度测试 | 用可控单调时钟注入唤醒晚 300 ms、仍在跑的 sweep 跨 250 ms、最终 500 ms 完成；检查三种诊断、同类限频、没有并行或追赶已丢失的步。数值为测试输入和观测，不是生产实测。 |

空闲实验仅是一个样本，不据此宣称吞吐或 FPS 提升。后端一次 sweep 含候选扫描、准备和提交；日志帮助判断是否超预算，不把耗时归因到某条 SQL。现有有序事件、事务、owner/epoch/状态版本围栏不变。

构建、类型检查、lint 与 `git diff --check` 通过；单测 154 项（模拟 59、Web 95），完整默认集成 175 项（Node 76、Jest 99），另有两个 Redis 可选用例跳过；四个隔离 PostgreSQL 库重启后对账通过。保留 Vite 分块提示和本地嵌套工作树的 Jest 同名包提示。

## 复验

```powershell
pnpm check
pnpm test:unit
$env:TEST_API_PORT_BASE='13040'
pnpm test:integration
git diff --check
```

浏览器：启动 `pnpm qa:browser`，按 [浏览器验收说明](../scripts/browser-checks/README.md) 登录干净的隔离 QA 仓。Playwright CLI 运行 [day45-profile.js](../scripts/browser-checks/day45-profile.js) 和 [day34-telemetry.js](../scripts/browser-checks/day34-telemetry.js)（后者创建一笔真实隔离任务，要在空闲采样之后运行）。若需重做基线，只把 Profiler 观测和浏览器脚本移植到 Day 44 副本，保留原来的面板定时器。日志留在本地忽略目录，不提交。
