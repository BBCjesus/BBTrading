# BBTrading 小米 Docker 部署

完整中文维护手册：[架构 代码差异 常用命令和后续待办](../docs/XIAOMI_OPERATIONS.md)。

## 当前运行基线

- Windows稳定基线：main的4582d64；部署适配分支：feature/xiaomi-compose。
- 实际运行代码：b977cbe；镜像：bbtrading:b977cbe。后续文档提交不代表镜像已重建。
- 局域网入口：https://192.168.5.13:5931。
- 配置：/srv/docker/apps/bbtrading；实例：/data/docker/bbtrading/production-20261128。
- 发布记录：/srv/docker/apps/bbtrading/release.json；实际健康、启动时间和重启次数另查容器。
- Node24.14.1、Python3.12.15；源码、依赖及构建产物在镜像内，业务数据独立挂载。

## 维护前先看

手册第7节为只读检查，第8节为会产生影响的维护命令，第9节为更新和回滚流程。手动备份与启停不得并发；备份脚本自己持有锁。

03:45应用完整备份会短暂停服，本轮约15秒；04:00监控使用SQLite一致性备份；Windows20:15将经校验的业务包拉回H盘。新备份家族暂不自动删除，异机业务包不包含服务器配置和证书私钥。

当前沿用Vite preview承担页面、HTTPS及同源代理。长期生产Web服务层另行评估，详见手册第4.2节。原有访问门和后台出刊模型的远程限制继续保留。

## 验收与回滚边界

双平台定向回归、持久化、故障恢复及真实备份隔离恢复已通过；AI由用户之后配置，原浏览器数据未自动覆盖导入，24小时观察和首次每日自动备份回执尚待核验。

第一份健康Linux基线是b977cbe。早期实验镜像及production.env.before-image-owner-fix仅保留为诊断资料，不能当作健康回滚目标。恢复先到新目录验证；Windows和小米数据不自动同步或合并。
