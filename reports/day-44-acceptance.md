# Day 44 验收 — 画质档位与资源生命周期

日期：2026-12-03（Asia/Shanghai）；基线 `f1e49146d936d2643b9eba03f9940c59d2af4787`。Chrome 158.0.8127.37，Windows x64。范围仅为仓库场景、当前页面的画质选项和隔离 QA。

## 复验

```powershell
pnpm check
pnpm test:unit
pnpm qa:browser # 独立终端，等 QA READY
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day44 open http://127.0.0.1:15174/day43-qa.html --browser chrome
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day44 snapshot
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day44 run-code --filename scripts/browser-checks/day44-lifecycle.js
npx --yes --package @playwright/cli playwright-cli --config scripts/browser-checks/day44-no-webgl.json -s=warehouse-day44-cold open http://127.0.0.1:15174 --browser chrome
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day44-cold snapshot
npx --yes --package @playwright/cli playwright-cli -s=warehouse-day44-cold run-code --filename scripts/browser-checks/cold-webgl.js
```

结束后关闭两个命名会话，在 QA 终端输入 `stop`。原始浏览器输出留在本地忽略目录 `output/playwright/day-44/`。

## 实测

| 检查 | 实际结果 |
| --- | --- |
| 标准档连续 6 次渲染、卸载并重挂 | 每次 renderer 都为 6 geometries / 3 textures；每次卸载后探针登记的旧几何、阴影目标、上下文均归 0，再启动下一轮。 |
| 设备 DPR 模拟为 2 | 标准档实际 1.5；高档 2、阴影开启、8 个标签；低配 1、无阴影、0 个标签。 |
| 高档切低配（同一画布） | 可观察的阴影目标从 1 降为 0；renderer textures 从 3 降为 1。低配真实鼠标点击 `slot-20` 返回同一 ID；最终卸载探针全部归 0。 |
| 真实应用冷启动，无 WebGL | 浏览器实测 WebGL2 不可用，显示 3D 降级提示；2D 表有 17 个货位，可点选 `QC-01` 查看待检详情。 |
| 真实应用相机回归 | [既有拾取脚本](../scripts/browser-checks/raycast.js) 通过：透视能选中两个指定货位，俯视遮挡不误选，空位仍可点击。 |

第一次试跑在高档切低配后拿不到正确拾取。实际 DPR 和阴影状态已生效，但正交相机的世界边界被 R3F 配置覆盖；改为自定义相机由 `CameraRig` 管理投影后复测通过。标准档资源样本未选中货位，因此标签列为 0；选中优先与数量上限另由单测覆盖。

## 口径与范围

- 生命周期夹具使用 400 货位、24 座货架；记录每个实际渲染后的 `gl.info.memory`，并通过旧对象的 `dispose` / `webglcontextlost` 观察已登记几何、阴影目标和上下文是否退出。不是只比较新 Canvas 默认数值。
- GPU 信息是 Three 当前 renderer 的对象计数，不是进程显存、字节数或长时间无泄漏的证明。未测 FPS、生产负载、其他浏览器或后台完整集成套件。本轮无后端代码变更；无 WebGL 验收走真实的隔离 API/PostgreSQL。
- `pnpm check`、`pnpm test:unit` 和 `git diff --check` 通过；153 项单测（模拟 59、Web 94）。
