# Day 47 — HTTPS 候选部署

日期：2026-12-08（Asia/Shanghai）。开工基线与远端 main 同为 `bcb29b7548cfcc37d6f49c76090405d934ad0b3c`，Day 46 已验收。

1. **启动链**：独立的 [Compose 候选环境](../../infra/demo.compose.yaml) 构建 React 静态产物与 NestJS 服务，沿用 Redis 报表 worker；独立 simulator 复用现有控制逻辑和事务。init 单独执行迁移与访客 seed；不碰开发 compose 的库或卷。
2. **边界**：PostgreSQL 仍是 layout、ACL、已提交 tick、任务及库存权威。禁用 API worker 模式时，单车启动仅写检查点，不认领租约。每仓的运输和上架共享已落库额度，锁内计数/写入，保留幂等与回滚行为。
3. **入口**：Nginx 同源代理 API 和 Socket.IO，只发布回环 HTTPS；两个独立凭据对应不同租户。验收结果与限制见 [Day 47 报告](../../reports/day-47-acceptance.md)，复验和停止步骤见 [候选环境说明](../../infra/demo.md)。

最可能失败的边界：代理 host/origin 与 Cookie、Socket.IO Upgrade，依赖容器的启动时序，以及重复/并行命令是否跨过持久额度。公网没有经授权的域名、宿主及信任链时不得把本地验收当作外网通过；本轮不开始 Day 48。

2026-12-09：准备公网只读复验探针；先在回环候选用两个访客真实浏览器验证快照隔离、Canvas、同源 WSS 和深链刷新。探针不写订单或任务。公网仍待授权目标，不开放宿主服务。

2026-12-09 合入决定：本机验收通过，确认公网项延期，不阻塞后续开发。保持现有开发入口和默认行为；候选由独立 Compose 显式启用。Day 47 本地交付可合入，公网证据仍待补录。
