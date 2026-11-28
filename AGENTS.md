# BBTrading 协作规则

- 默认中文；以 BBTrading 实际页面及已确认需求为准。入口为 frontend/src/verticals/finance/liteRouter.tsx，后端为 backend/src/api.ts。
- repository 是唯一开发源码；production/app 是发布载荷，不在里面日常修改。正式实例数据和配置禁止用源码同步覆盖。
- 修改前只读相关入口和依赖。小改动定向验证；跨路径的工程改动做类型检查、构建和相关回归，不默认全量巡检。
- 测试使用 test-environment 的明确配置、独立端口与虚构数据，关闭后台调度。测试不得连接 production/data，不读取或输出凭据。
- frontend 的 dist 和各端 node_modules 是生成产物，不入 Git。真实配置、令牌、浏览器资料、备份、日志和环境始终留在源码树外。
- 浏览器存储键和 IndexedDB 名称属于兼容契约，不当作品牌文案全局替换。出刊 AI 与投研 AI 保持各自明确配置，不静默改模型。
- 不自动升级依赖、不运行全局认证配置、不上传文件。重要数据变更按用户已授予的范围执行，新的实质取舍再确认。
- 保留 LICENSE 和 THIRD_PARTY_NOTICES.md。当前工程不检查第三方项目更新，不使用原项目发布流程。
