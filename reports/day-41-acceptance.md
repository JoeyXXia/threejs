# Day 41 验收 — 观测、对账与回放保留

日期：2026-11-30（Asia/Shanghai）；基线 `925ae4973310bab78ff4a7c2336639935753c89b`。环境：Windows x64、Node 22.14.0、PostgreSQL 18.6（隔离集群）；使用既有软件车与合成库存，不接触生产数据库。

## 复验命令

```powershell
pnpm db:generate
pnpm check
pnpm test:unit
$env:TEST_API_PORT_BASE='13040'
pnpm test:integration
git diff --check
```

两个 Day 41 用例在 `tests/transport/realtime.test.cjs`，默认集成入口用真实 PostgreSQL、NestJS HTTP 与 Socket.IO。操作命令和安全边界见 [Day 41 排查手册](../docs/devlog/day-41.md)。

## 专项实测

1. 同一运输任务从 `TRANSPORT_CREATED` 的审计 requestId 追到已提交事件；从账本任务找到 claim、机器人及仿真 tick；真实 Socket 恢复从该事件前一位开始，接收同一 requestId 和任务 ID，ACK 日志覆盖该 seq 并记录读取耗时。日志字段检查未出现认证材料或请求内容。
2. 在载货期于隔离事务移除一行在途余额，诊断报告 `TRANSIT` 实际 0、预期 1；回滚后任务可完成且 scoped 对账一致。未在工作库模拟损坏。
3. 干跑识别 19 个旧帧，不修改数据。错误作用域、非锚点或缺 tick 帧的候选窗口被拒绝；执行保留后移除 19 个旧帧，事件行数不变，锚点与上下界内帧可正常读取。数据库拒绝删除保留锚点；请求更早的时间返回 HTTP 410 和最早可回放时间。
4. 修正前整轮新增 HTTP 登录触发共享限流，返回 429；后续为新增专项使用短期测试会话，生产认证限流不变。定向试跑还发现旧帧共用 append-only 防护；保留迁移明确限制例外只作用于演示仓的过期帧。修正后 realtime 专项 11/11 通过。

## 最终回归

- `pnpm db:generate`、`pnpm check`、最终 lint 与 `git diff --check` 通过。单测 150 项通过（模拟 59、Web 91）。
- 完整集成退出 0：Node 75 项、Jest 99 项，共 174 项通过；另有两个可选 Redis 用例跳过。独立 PostgreSQL 断库回归通过，4 个隔离库重启再对账均通过。
- 未重跑浏览器验收或测生产时延、吞吐；范围提示实测是 HTTP 410，前端检查覆盖 API 的构建和单测回归。默认沙箱首次尝试因回环端口权限未进入集成用例，允许本机隔离端口后才完成最终回归。

## 最容易失败的边界

回放帧不等于业务事件；实时补缺、日报和诊断仍需要提交事件。保留操作只删除旧帧，在同一事务提交保留基线，执行前重新检查连续事件及 tick/帧对应。未引入物理设备控制、额外记录服务、自动清理调度或 Git 发布。
