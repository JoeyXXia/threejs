# Day 46 验收 — WebGL 场景与 PostgreSQL 持久仿真

日期：2026-12-07（Asia/Shanghai）；源码基线 `b3e5b54228f05a3c3084933c6183f537e6029c50`。本次只增加验收夹具、测量脚本和报告；不变更状态权威、画质配置、业务约束或生产数据。

## 方法和边界

- **画面**：[夹具](../apps/web/src/qa/day46.tsx)复用 `WarehouseScene`，合成 24 个货架和三组货位/车模型。主目标为 500 货位、5 车。固定相机、画布与原始 DPR，移动用 20 秒周期弧线；各热身 5 秒、连续测量至少 60 秒。脚本主动调用 `gl.render`，固定相机也每帧绘制以便比较；不测需求渲染的省电收益、DOM 标签投影、React 提交、真实车辆插值、WebSocket 或 GPU fence。第 95 百分位采用排序后的最近秩；rAF 间隔不是 GPU 计算时间，显示刷新率也会限制结果。
- **后端**：[脚本](../scripts/day46-simulation-benchmark.mjs)用零起点临时库和现有 `demo-v1`（17 个位置），真实分配出库任务，走现有租约、版本/epoch、流水和回放事务。计入提交前后端墙钟时间（每仓 `prepare + commit`），不把空闲尝试计入 tick p95。sweep 包含每组全部被测仓的依次尝试、无候选时的读/检查；不包含正式 runner 的全库扫描、HTTP/Socket.IO 和定时器启动延迟。2×5 组用同一个进程、同一临时库，但仓状态隔离，不声称是单仓 10 台。每组结束，以 Repeatable Read 核对流水和库存；仅计已落库有效 tick 的单事件应用 JSON（现有遥测投影），不计批处理、重发、Socket.IO 帧、压缩、TLS 或物理网络流量。

## 场景实测

Windows 64 位；Chrome Headless 158.0.0.0（UA），ANGLE/D3D11，NVIDIA GeForce RTX 3060 Laptop GPU。未检测到软件渲染；本报告不含软件渲染数据。模拟视口 1024×768、设备 DPR 2，CSS 画布 960×680。CPU p95 为 rAF 时间戳到 JS 提交返回的间隔，不代表 GPU 或整个页面主线程耗时。

| 货位/车 | 预设/相机 | DPR / 实际像素 | 秒 / 帧 | 帧 p95 ms | CPU p95 ms | draw calls p95 | 三角形 p95 |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| 100/1 | 标准 / 移动 | 1.5 / 1440×1020 | 60.012 / 4499 | 13.50 | 0.70 | 10 | 6,218 |
| 500/5 | 标准 / 移动 | 1.5 / 1440×1020 | 60.012 / 4499 | 13.50 | 0.70 | 16 | 12,698 |
| 2000/10 | 标准 / 移动 | 1.5 / 1440×1020 | 60.012 / 4499 | 13.50 | 0.90 | 24 | 36,794 |
| 500/5 | 标准 / 静止 | 1.5 / 1440×1020 | 60.012 / 4499 | 13.50 | 0.80 | 16 | 12,698 |
| 500/5 | 低 / 移动 | 1 / 960×680 | 60.012 / 4499 | 13.50 | 0.60 | 13 | 6,398 |

主目标在这台机器上达到约 60 FPS 的帧间隔预算（p95 13.50 ms，小于 16.67 ms），因此保留标准画质为默认。低画质在主场景少 3 次 draw call、少约一半三角形，但没有观测到 FPS 提升。帧间隔相同不是渲染成本相同：大型样本的三角形和 draw calls 均更高；当前采样接近约 75 rAF/s 的节奏。不能外推到移动设备、真实业务页面或持续在线负载。

## 持久仿真实测

AMD Ryzen 7 5800H，Windows 10.0.26300 x64，Node 22.14.0，PostgreSQL 18.6（本机回环）。各组热身 5 秒；浏览器连续绘制结束后才开始后端测量。两仓组同一轮的 sweep p95 不能用两个 tick p95 相加得出。

| 组 | 窗口 ms / sweep 数 | sweep p95 ms / 超 250 ms 次数 | 仓 | 落库 tick | tick p95 ms | JSON p95 / 总字节 | 任务：已暂存 / 在途 / 待取 | 库存对账 |
| --- | --- | --- | --- | ---: | ---: | --- | --- | --- |
| 1 单车 | 60005.02 / 234 | 25.93 / 0 | A | 27 | 39.90 | 499 / 13,472 | 1 / 0 / 0 | 一致 |
| 5 单仓车队 | 60005.48 / 235 | 46.40 / 0 | A | 235 | 46.39 | 917 / 215,526 | 1 / 4 / 0 | 一致 |
| 10 双仓，各 5 | 60005.34 / 234 | 80.74 / 0 | A | 234 | 40.93 | 917 / 214,704 | 1 / 4 / 0 | 一致 |
| 同上，同一窗口 | — | — | B | 234 | 41.08 | 917 / 214,707 | 1 / 4 / 0 | 一致 |

任务终点按 `TransportTask` 账本阶段，不等于订单已发运。单车任务暂存后不再产生 tick；三个五车仓到窗口末各有 4 笔在途，不能用 tick 未超 250 ms 来证明任务全部完成，也不能用 60 秒样本断言已经死锁。未对生产吞吐或对外 SLA 作承诺。

## 检查结果

- `pnpm check` 通过；保留已有的 Vite 大分块提示。
- `pnpm test:unit` 通过：模拟 59、Web 95，共 154 项。
- Chrome 五组实际绘制、临时 PostgreSQL 三组实际仿真均通过基准脚本校验；后端四个被测仓全部对账一致。未重跑完整集成套件，本轮未改生产路径。

## 复验命令

在仓库根目录运行：

```powershell
pnpm check
pnpm test:unit
node scripts/day46-simulation-benchmark.mjs
git diff --check
```

后端原始统计写入本地忽略的 `reports/day46-simulation.json`；需要空闲的 15462 回环端口，脚本退出时停止自己的数据库。不要将其连接到开发库。

浏览器在独立终端运行 `pnpm --filter @warehouse-twin/web dev --port 18446`。使用 Chrome 独立会话，依次导航到同一路径，改变 query；不要并行采样：

```powershell
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day46 open 'http://127.0.0.1:18446/day46-qa.html?slots=100&cars=1' --browser chrome
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day46 run-code --filename scripts/browser-checks/day46-render.js
```

其余 query：`slots=500&cars=5`、`slots=2000&cars=10`、`slots=500&cars=5&motion=still`、`slots=500&cars=5&quality=low`。本次浏览器原始输出留在本地 `output/playwright/day-46/`。浏览器和后端均使用专用环境；不要以其他显卡的软件渲染数据替代真实硬件结果。
