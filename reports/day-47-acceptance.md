# Day 47 验收 — 容器与 HTTPS 候选环境

日期：2026-12-08（Asia/Shanghai）。基线 `bcb29b7548cfcc37d6f49c76090405d934ad0b3c`。只用本轮独立候选环境、合成数据和临时凭据。

## 可观察条件

1. 全新卷：PostgreSQL 和 Redis 健康，init 迁移与独立 seed 退出 0，API、simulator、worker 与 Nginx 正常启动；只有 Nginx 发布回环 HTTPS。
2. 同源 HTTPS：Chrome 以已签发的登录会话进 3D、确认真实 WSS、刷新出库深链；TLS 客户端验证证书，测试 Secure Cookie、不同 Origin、正常静态资源与缺失静态资源 404。
3. 两个独立账本：A/B 只能看自己的仓；互访 REST 得 404，跨仓 Socket.IO 订阅失败；并发分配达到每仓任务额度，重试不重复占用，另仓仍可创建。
4. 运行权分离：停止 simulator 时，API 仍可提交新检查点，但不能获得租约或推进 tick；恢复 simulator 后收到已提交位姿并完成单车任务。持久状态与库存对账仍由 PostgreSQL 决定。
5. 从经授权的公网端点复验域名、受信证书、3D、深链和 WSS；本仓库未配置此目标，本轮只建立回环候选，不开启公网入口。

## 已取得的证据

- 环境：Windows Docker Desktop Linux 引擎 29.9.3，Compose v5.7.0。Docker 按候选配置构建了 web 和 Node 镜像；用全新卷启动时，init 正常退出，PostgreSQL、Redis、API、simulator、worker、Nginx 均 healthy。在迭代中发现 standalone runner 的定时器被 `unref` 后进程会退出，已修正为仅专用模式保持定时器引用。
- 独立 Chrome 会话实际挂载仓库 Canvas，场景阶段观察到 1 条已鉴权 WSS；直接进入出库深链、刷新后仍渲染正确路由。原始结果保留在本地忽略目录 `output/playwright/day-47/browser-final-result.txt`。
- 加载测试证书的 Node 客户端上，2 个会话都收到 Secure Cookie；2 条深链都返回 SPA；跨仓 REST 的 4 次访问/写入都返回 404，2 次跨仓订阅均返回 NOT_FOUND，未收到跨仓事件。已鉴权连接累计收到 47 个携带位姿的事件批次。停 simulator 后，API 写入检查点，epoch 保持 0，等待 1.1 秒后水位未推进；恢复后单车到达 COMPLETED。客户端也验证了 polling 仍由后端明确返回 400。
- 先完成 1 个运输任务，再并发分配 3 个，状态为 201、201、429。重复请求返回同一 claim。随后上架分配也因共享额度返回 429；另一访客的新任务仍返回 201。两个候选仓的库存对账一致。原始结果保留在本地 `tmp/day47-https-probe.log`。
- `nginx -t` 通过；唯一宿主端口映射是 `127.0.0.1:18447 → 443/tcp`。实际发运产生 1 个由 worker 完成的报表任务。关闭容器但保留持久卷，再启动，数据库仍为 2 个访客、4 个运输任务、0 个上架任务、1 个已完成报表。试验结束关闭候选容器，保留本轮隔离卷。
- `pnpm check` 和 `pnpm test:unit` 通过，154 项单测（模拟 59、Web 95）。本轮中间实现通过 `pnpm test:integration`（Node 76、Jest 99）及四个隔离库重启对账；后续候选专有改动以 Compose 实测覆盖。保留既有 Vite 分块提示和本地嵌套工作树的 Jest 同名包提示。

### 2026-12-09 补验

新增 [公网只读浏览器探针](../scripts/browser-checks/day47-external-readonly.js)及[交接步骤](../infra/demo.md#公网验收交接不负责部署)，把公网复验与会写入业务数据的回环脚本分开。分别代入 A、B 两个独立 Chrome 会话，在本机 HTTPS 候选实测：两个访客各自快照 200、对方仓快照 404；均绘制 Canvas、建立同源 WSS、直达并刷新出库深链。回环试跑使用隔离的 QA 证书设置，**没有计作公网或公网 TLS 通过**；原始结果见本地 `output/playwright/day-47/read-only-20261209/`。

在最终实现上补跑 `pnpm test:integration`，退出 0：Node 76 项通过、2 项可选用例跳过，Jest 99 项通过；四个隔离 PostgreSQL 库重启后对账通过。补验日志：本地 `tmp/day47-integration-final-2026-12-09.log`。只读探针 ESLint 和 `git diff --check` 通过；复查 GitHub main 仍为 Day 46。

## 合入结论：本机通过，公网延期

2026-12-09 确认当前没有授权的公网候选环境，按已通过的本机验收合入 Day 47；公网验收延期，不阻塞后续开发，不记作通过。默认开发链路不启用候选限制，候选 Compose 仍只绑定回环，不执行公网部署。取得授权地址后，从外部客户端用受信 TLS、两个独立测试访客复验 3D、WSS、业务深链和跨仓隔离，另补证据。

## 复验入口

- [本机候选环境配置与停止步骤](../infra/demo.md)；用独立项目名、全新合成卷、自签 QA 证书和两组不同凭据，不使用开发 `.env`。
- [真实 HTTPS、WebSocket、并发限额与对账](../scripts/day47-candidate.mjs)：将候选 env 的变量加载进本进程，`NODE_EXTRA_CA_CERTS` 指向本次 QA 证书，再用 `node scripts/day47-candidate.mjs`。该脚本会创建数据，须用空候选仓；本报告的 runner 分离复验使用 `--verify-runner-split`，只对固定测试项目 `warehouse-day47-local` 暂停/恢复 simulator。
- [Chrome 回调](../scripts/browser-checks/day47-candidate.js)：先在 Node 检查设置 `DEMO_BROWSER_STATE` 为忽略目录下一个尚不存在的临时文件。命名的独立 Playwright CLI 会话访问 `https://127.0.0.1:18447` 后 `state-load` 该文件，再运行 `run-code --filename`。不要上传该状态文件。若用自签证书，隔离 Chrome 会话才允许忽略证书错误；Node 检查仍加载明确的信任根。
- 回归命令：`pnpm check`、`pnpm test:unit`、`pnpm test:integration`、`git diff --check`。
