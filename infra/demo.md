# WarehouseTwin HTTPS 候选环境

此配置启动独立的合成数据演示，不合并开发库，也不部署公网。PostgreSQL、Redis、API、simulator 和 worker 都不发布宿主端口；唯一入口是 Nginx 的 `127.0.0.1:<DEMO_HTTPS_PORT>`，默认 18447。API 到 Nginx 为内部 HTTP。API 关闭本机 tick 定时器；simulator 仅通过数据库租约推进。Redis 负责报表任务传输；报表意图、业务库存、ACL、运行时仍以 PostgreSQL 为准。

## 启动

准备 Linux 容器模式的 Docker Engine、Compose、独立证书和私钥。在仓库忽略目录 `.local` 下创建单独 env 文件；不要使用原开发库、生产数据或共享访客密码。需要设置：

| 变量 | 内容 |
| --- | --- |
| `DEMO_DB_PASSWORD` | 随机十六进制密码（URL 中无需转义）；创建卷后不要直接改值 |
| `DEMO_GUEST_A_PASSWORD`、`DEMO_GUEST_B_PASSWORD` | 两个不同的随机密码，各 24–256 字符；私下分别交付 |
| `DEMO_TLS_CERT`、`DEMO_TLS_KEY` | 当前机器上的证书链、私钥绝对路径；证书 SAN 与访问主机匹配 |
| `DEMO_ORIGIN` | 精确 HTTPS Origin，例如 `https://127.0.0.1:18447`，末尾无斜线 |
| `DEMO_HTTPS_PORT` | 可选，默认 `18447` |

使用本机 QA 自签证书时，只在该测试客户端加载它为临时信任根。勿全局禁用验证。真实目标需另经授权验证域名、证书链和入口策略；本文件不提供公网开放步骤。

```powershell
$dc = @('--env-file', '.local/demo.env', '-f', 'infra/demo.compose.yaml', '-p', 'warehouse-candidate')
docker compose @dc config --quiet
docker compose @dc build init web
docker compose @dc up -d --wait --no-build
docker compose @dc ps -a
docker compose @dc logs init
docker compose @dc exec -T web nginx -t
# 正常停止，不删除独立持久卷
docker compose @dc down
```

init 必须迁移成功并种入两个账号才放行依赖；它是一次性容器，退出 0 正常。候选 seed 只创建两个 OPERATOR，不创建开发 admin；重复启动保留原密码哈希、账本和额度。沿原授权控制面进入各自仓库：`guest-a@demo.local`、`guest-b@demo.local`。每个账户只进一个不同租户和仓库。此版本不开放匿名注册、自助重置、任意地图/资源编辑或故障注入。

每仓一生最多 3 笔真实运输/上架账本任务，取消不返还；同命令重试不重复计数。预算检查和创建位于同一仓库锁及事务内。最多初始化 3 台车；不把登录 TTL 当作 runner 运行时限或自动清理。开发/测试未设置候选限额时仍按原行为。后续再验证长时间运行、备份恢复和清理。

Nginx 保留 WebSocket 路径和 Origin，并将客户端 IP 写为直接对端，不能经其他未配置的代理直接继承该信任设置。Socket.IO 生产行为仍是 WebSocket-only；代理不吞掉 polling 路径，后端按原契约明确拒绝，不把 polling 当作可用降级。静态深链回退 SPA，缺失的哈希资源返回 404。数据库和 Redis 有持久卷；健康探针不证明业务吞吐、队列已消费或可安全横向扩展。

## 公网验收交接（不负责部署）

已有授权的公网候选地址后，从**不在候选宿主机上的客户端**访问该 HTTPS Origin。使用 Chrome 默认的证书校验，不使用忽略证书错误的设置，不把本机 QA CA 加到该浏览器。两次分别使用隔离的新会话，登录账号 A 和 B；不在命令、日志、截图或仓库中记录密码和 Cookie。

在每个已登录的 Playwright CLI 会话，从仓库根目录执行：

```powershell
npx --yes --package @playwright/cli playwright-cli -s=warehouse-public-a run-code --filename scripts/browser-checks/day47-external-readonly.js
npx --yes --package @playwright/cli playwright-cli -s=warehouse-public-b run-code --filename scripts/browser-checks/day47-external-readonly.js
```

检查并记录 A、B 各自的快照 200、他仓快照 404、3D Canvas、同源 WSS 和出库深链刷新结果。这段检查不创建订单或任务；不要把会写入数据的本机 `day47-candidate.mjs` 指向公网。公网报告只保存目标 Origin、客户端位置类别、时间及脱敏结果。
