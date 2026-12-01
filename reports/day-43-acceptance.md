# Day 43 验收 — 货架与货箱实例化

日期：2026-12-01（Asia/Shanghai）；基线 `5c243080cefbc754429dc0941f9bece1fe2c16c0`（Day 42 / v0.6）。仅修改仓库场景的渲染与拾取，无 API、数据库、机器人控制或同步协议变更。

## 同条件实测

Windows x64，Chrome 158.0.8127.37，ANGLE D3D11 / NVIDIA GeForce RTX 3060 Laptop GPU。两次用同一独立 Chrome 会话、Vite 开发页面、合成布局 44×29、24 个四层横板货架、400 货位、俯视正交相机（位置约 [22, 70.4, 14.5]、zoom 1），画布 960×680、DPR 1。关闭区域、服务点和热力，无车辆，无选中描边；两次保留原阴影设置。每次先热身 20 帧，再取 45 样本；每帧在 `requestAnimationFrame` 中调用同一个 `gl.render`，不把 demand 空闲当帧。

| 观测项 | 逐对象基线 | 实例化 |
| --- | ---: | ---: |
| Three renderer draw calls（每次渲染） | 1,052 | 9 |
| Three renderer triangles（同口径） | 11,006 | 11,006 |
| CPU 提交到 `gl.render` 返回，p50 / p95 | 6.6 / 7.9 ms | 0.5 / 0.7 ms |
| rAF 帧间隔，p50 / p95 | 13.3 / 13.5 ms | 13.3 / 13.5 ms |

draw calls 降低约 99.1%，同样的三角形数。CPU 返回耗时不是 GPU 执行耗时；帧间隔没有表现出改善，不据此承诺 FPS。仅单机固定样本，没有测长时运行、低端设备、不同浏览器、全仓动态任务或生产吞吐。

## 可观察验收

- 真实鼠标点击：全量点中 `slot-20` 与 `slot-21`；筛选后仍能点中 `slot-21`，被隐藏的 `slot-20` 不返回旧 ID；倒序、Canvas 重建后 ID 仍对应真实位置。
- 原空位 `slot-21` 切到有预占库存，从线框批次进入实心批次，真实拾取仍选同一业务货位，选中描边存在。实际实例缓冲线性 RGB 从 `0.39676,0.50289,0.47353` 改为 `0.04817,0.18447,0.43415`。
- 普通演示仓的独立 PostgreSQL/NestJS/Chrome 环境：既有 [3D 拾取脚本](../scripts/browser-checks/raycast.js) 真实点击打开 `R01-1-L1` 与 `R02-3-L2` 详情；俯视时货架顶层遮住背后货位而不误选，仍能点击 `CH-01` 空位。既有 [2D 详情脚本](../scripts/browser-checks/selection.js) 用 seed 20261102 抽查 10 位，业务 ID、数量和批次与 API 对齐，并通过空位、待检场景。
- `pnpm check`、`pnpm test:unit` 和 `git diff --check` 通过。152 项单测（模拟 59、Web 93）；新增两例用 Three Raycaster 检查过滤/排序/重建及旧包围体失效，并检查单个颜色变化不更新矩阵、单位置变化只标记对应矩阵范围。初次类型检查发现显式传入可选回调的 `undefined` 与严格 TS 设置不兼容，已改为只在回调存在时传入。

## 复验入口

```powershell
pnpm check
pnpm test:unit
pnpm --filter @warehouse-twin/web dev --port 18443
# 另一终端，从仓库根目录运行
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day43 open http://127.0.0.1:18443/day43-qa.html --browser chrome
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day43 snapshot
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day43 run-code --filename scripts/browser-checks/day43-instancing.js
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day43 close
```

基线在替换货架/货位网格之前测得。若需重跑，在独立本地副本用基线提交的 `WarehouseScene.tsx`，复制本轮 HTML、夹具及 CLI 脚本，仅补 `onCreated` 透传探针（导入 `RootState`、新增可选 prop、解构并传给 Canvas）。保留原货架/货位 JSX，使用相同浏览器、窗口、DPR、地图和脚本。夹具 HTML 不进入应用默认构建入口；原始数据在本地忽略目录 `output/playwright/day-43`。

真实仓库详情按 [既有 Playwright 说明](../scripts/browser-checks/README.md) 启动 `pnpm qa:browser`，运行 `raycast.js` 和 `selection.js`。本轮未重跑完整后端集成套件；API 与数据库没有代码变更，后端在真实应用浏览器验收中使用。
