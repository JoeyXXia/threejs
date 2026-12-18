# 岗位匹配与 30 分钟模拟面试

2026-12-18 检索的 12 个岗位说明样本，按技能距离而非年限、地区或投递成功率筛选。不假定用户年限、签证、地点或岗位仍在开放；不代投。Web3D 指浏览器三维，和区块链 Web3 是两回事。

| 方向/岗位原页 | 样本要求（意译） | 项目可展示 / 不能代替 |
| --- | --- | --- |
| React · [IDMe 前端工程师 III](https://job-boards.greenhouse.io/idme/jobs/7856370003) | React/TS、状态型界面、测试与可访问性 | 快照和降级 / 生产设计系统与 WCAG 验收 |
| React · [D3 前端工程师（应届）](https://job-boards.greenhouse.io/d3/jobs/4915213008) | React/TS、Next.js、响应式与可访问性 | React 和运行时契约 / Next.js、SEO 和区块链经验 |
| React · [StockX 供应链前端](https://job-boards.greenhouse.io/stockx/jobs/8942720002) | React/TS、物流与运营工具 | 2D 台账和出入库实录 / 商业规模、国际化 |
| Web3D · [VIVAR 全栈 WebGL](https://www.vivar.im/en/careers/fullstack-webgl) | Three.js/R3F、实例化、资产管线和跨设备优化 | 实例化、拾取、资源诊断 / CAD/glTF 压缩与设备矩阵 |
| Web3D · [FortyFive 三维图形工程师](https://jobs.ashbyhq.com/fortyfive/f7d24e81-7ff7-4cc0-a388-f8129053ef42) | WebGL、空间变换、shader/GPU 与神经渲染 | 坐标、三维可视化 / shader、3DGS、GPU 管线 |
| Web3D · [Bask Health WebGL 设计工程](https://apply.workable.com/bask-health-1/j/0D56AE2788/apply) | 互动 WebGL/Three.js 作品 | R3F 交互、2D 回退 / 专业创意动效设计 |
| 数字孪生 · [GlobalLogic 数字孪生专家](https://careers.hitachi.com/fde-nvidia-digital-twin-expert/job/IRC309464) | Omniverse、OpenUSD、工厂仿真 | 合成仓业务状态映射 / 工业数据与物理准确性 |
| 数字孪生 · [Caterpillar 数字孪生工程师](https://careers.caterpillar.com/en/jobs/r0000395108/digital-twin-engineer/) | 仿真、模型验证、Omniverse、C++/Python | 软件仿真规则验收 / 设备数据相关验证 |
| 全栈 · [Wireless Logic Billing Automation](https://job-boards.greenhouse.io/wirelesslogic/jobs/4999013101) | NestJS、React、PostgreSQL 与事件处理 | 事务、Redis 报表重试 / Kafka/RabbitMQ 与生产迁移 |
| 全栈 · [Ashley Digital 全栈](https://job-boards.greenhouse.io/ashleydigital/jobs/6212833004) | Node/TypeScript、React、关系库 | API、权限与端到端验收 / 跨业务的生产经验 |
| 全栈 · [Splitero 全栈工程师](https://job-boards.greenhouse.io/splitero/jobs/5473851008) | Node/TypeScript、PostgreSQL、React 协作 | 库存一致性和数据库故障 / 行业集成和云部署 |
| 全栈 · [OneImaging 全栈人才储备](https://job-boards.greenhouse.io/oneimaging/jobs/4018408009) | React/Node/PostgreSQL、认证和审计 | 仓级权限和审计 / 医疗合规和生产安全流程 |

查阅说明：FortyFive、Bask Health 与 Caterpillar 使用招聘原页公开索引中的描述，直开正文受渲染/访问限制，不计为开放状态确认；OneImaging 是人才储备，不计即时招聘。其他样本也只用于技能对照。

## 已证明、理解、待补

- **已证明：**本项目有 React 状态、2D/3D、拾取、库存事务与对账、断库恢复与事件补缺证据。优先用 [业务演示](../reports/day-52-acceptance.md) 投运营类 React/全栈方向；Web3D 岗位另讲 [实例化与测量口径](../reports/day-43-acceptance.md)，不要把 draw calls 降低写成 FPS 提升。
- **有设计或练习、未证实生产能力：**先按仓并行、再评估同仓粗锁；讨论跨区许可与回滚 [Day 54](day-54-scaling-design.md)，真实部署仅讲 [Day 55 流程](releases/v1.0.0-draft.md)。
- **待补：**先做一个有键盘/读屏断言的 2D 操作样本；下一步为一份明确许可的 glTF 在两类设备测资源及帧时；工业孪生方向则独立学习 OpenUSD/遥测校验，不包装为这次项目的现场经验。

## 30 分钟模拟面试题纲（待个人练习）

先不看答案自己讲；结束再用 [技术故事](interview-stories.md)核对。以下是练习结构，不是已进行的真人面试或评分。

| 分钟 | 题目与追问 | 自检标准 |
| --- | --- | --- |
| 0–4 | 用 90 秒介绍；从数据库讲到 3D。 | 能说明合成数据、权威库存和显示位姿。 |
| 4–11 | 已提交发运但响应丢了，怎么保证不重扣？带货故障时货在哪里？ | 说清幂等键、在途库位、暂存与发运；指出断库证据。 |
| 11–17 | 收到 10 却还没收到 8，为什么不能跳？回放为什么不复用实时状态？ | 确认水位、补缺/重新取快照、旧布局与只读。 |
| 17–23 | 为什么绘制调用变少但帧间隔没变？无 WebGL 怎么继续？ | 交代对照环境与量纲，解释业务 ID 和 2D。 |
| 23–28 | 两仓各 25 与一仓 50 有何区别？哪里争锁？ | 区分按仓并行与同一冲突域，不承诺活性或真实硬件。 |
| 28–30 | 哪个决定最重要？重来删什么？AI 帮了哪里？ | 能指出亲自做过的环节，不把参考解或历史测量写成个人成绩。 |
