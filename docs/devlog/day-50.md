# Day 50 — 干净环境回归

日期：2026-12-10（Asia/Shanghai）。入口为已确认的 GitHub main / `v0.7.0-rc.1`：`1ed49ef330dfdc8cf1227a8404bfb0914b397ed4`。不动候选标签，不部署公网，不进入 Day 51。

1. **重建**：Windows 原生 tar 解包时对部分计划文档的中文文件名报错，改用无硬链接的独立 Git clone 并分离检出指定提交。新目录没有原工作区的环境文件、依赖、包缓存或开发数据。
2. **启动缺口**：Windows 便携数据库原来所有副本默认共用同一 TEMP 数据目录，新副本的随机密码可能与既有角色不匹配。增加显式 `WAREHOUSE_LOCAL_PG_PROFILE`，按源码路径和 profile 分库；默认路径及 Docker 卷不变。
3. **回归**：核对迁移、重复 seed、代理登录、已有测试、真实 Redis、三个独立浏览器流程与生产构建长测。业务、授权与库存仍以数据库提交与对账为准。见 [Day 50 验收报告](../../reports/day-50-acceptance.md)。
