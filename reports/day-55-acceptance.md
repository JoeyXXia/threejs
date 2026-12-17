# Day 55 验收 — v1.0.0 发布学习演练（未发布）

日期：2026-12-17（Asia/Shanghai）。本地与远程基线均为 `37129481106dad30a324efcc1672e8a8abf99c04`；未发现远程 `v1.0.0`，候选 `v0.7.0-rc.1` 的已解引用提交为 `1ed49ef330dfdc8cf1227a8404bfb0914b397ed4`。

| 门槛 | 本轮证据 |
| --- | --- |
| CI 与本机启动 | GitHub API 核验 [warehouse-checks](https://github.com/JoeyXXia/threejs/actions/runs/49688852763) 对基线 SHA 成功，冻结安装、生成、检查、单测、集成步骤均为 success。不是未来的正式发布提交。当前工作区运行 `pnpm db:generate`、`pnpm check`、`pnpm smoke` 均通过；已有 Vite 大分块提醒仍在。冒烟验证启动、健康、404、HTML、React 模块与 API 代理，不代表上线。 |
| 三个入口 | [业务录像](day-52-business.webm)（205.500 秒）和[技术录像](day-52-technical.webm)（154.083 秒）哈希与 Day 52 一致；另在回环页面用 Chrome 每段解码 12 个抽样时间点，均为 1440×1100。只读回放的流程证据见 [Day 52](day-52-acceptance.md)，干净复现入口为 [Day 50](day-50-acceptance.md)。未将历史录像当作公网业务验证。 |
| 环境、资产与秘密 | 检查跟踪模板只含本机地址与密码占位；`.env` 与 `.local/` 忽略。对 HEAD 文本树做常见私钥、GitHub/AWS/Google/API token 签名扫描，无匹配；不覆盖 Git 全历史、自定义凭据或二进制。仅见合成场景与仓库自有媒体来源描述；未发现项目级 LICENSE，不代表已取得重新分发的许可证。 |
| 发布与回滚 | [发行说明草案](../docs/releases/v1.0.0-draft.md)已写明限制与恢复入口。公网目标及授权未提供；没有目标外部证书、真实用户隔离、同源 WSS 或深链复验。未公开任何服务、未创建 Git 标签或 GitHub Release。 |

用户确认本阶段只学习发布原理和步骤。Day 55 按演练范围验收；正式发布、部署及外部验证未执行，不再作为本项目进度阻塞。产品代码、原有改动和 PDF 保持原状。

发布草案、开发日志与验收报告共 20 处相对引用（含锚点）通过检查。

本机 `pnpm test:unit` 通过 154 项（模拟 59、Web 95）。本轮曾实际停止临时 PostgreSQL：未提交的 tick 27 未保留，从 tick 26 / seq 30 恢复；epoch 1 → 2，旧 runner 被拒，最后落库两笔搬运动作且对账一致。该断库实验结果与集成套件总结果分开记录。

本机 `pnpm test:integration` 退出 0：78 项 Node + 99 项 Jest/Supertest，共 177 项通过、0 跳过。启用了本机真实 Redis：暂停后保留待办、恢复后处理；BullMQ 提交后 ACK 前退出并重投仍只保留一个结果。四个隔离 PostgreSQL 库重启后的现存、预占、在途与暂存对账均通过。Jest 报告本地旧检出目录中有同名包，未阻断此次运行；保留该目录不改用户材料。
