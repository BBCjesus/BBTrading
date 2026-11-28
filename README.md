# BBTrading

个人投研工作台：行情与自选、资讯与报纸、决策卡、研究记录及明确选择的 AI 接入。

本机工程根为 `H:/Engineering/BBTrading`。`repository` 是唯一开发源码；日常使用运行 `production/启动BBTrading.cmd`。正式地址为 `http://127.0.0.1:5931`，API 只监听本机 `8766`。源码修改不会自动发布到正式实例。

小米Server私有部署入口为 `https://192.168.5.13:5931`，使用独立部署分支和数据目录，Windows原环境保留。架构、实际代码差异、Docker、常用命令和后续待办见[小米维护手册](docs/XIAOMI_OPERATIONS.md)。浏览器来源不同，决策卡和AI配置不会自动同步。

前端在 `frontend`，本机研究服务在 `backend`；`research` 保存研究方法及运行所需技能资源；计算、回测、数据源和模型模板各有明确目录。版本由 `backend/package.json` 提供，当前独立工程基线为 1.0.0。

真实配置、令牌、业务数据、浏览器导出、环境与日志都位于源码树外。决策卡仍在浏览器 IndexedDB 中；Git 和服务器业务文件都不能替代浏览器备份。浏览器模型凭据保留在原浏览器本地存储，不进入业务导出。

开发与验证见 [DEVELOPMENT](docs/DEVELOPMENT.md)，工程边界见 [ARCHITECTURE](docs/ARCHITECTURE.md)，运行与发布见 [DEPLOYMENT](docs/DEPLOYMENT.md)，保护与恢复见 [BACKUP](docs/BACKUP.md)。第三方许可见 LICENSE 与 THIRD_PARTY_NOTICES.md。

源码以独立 Git 历史管理，依赖版本保持不变。Git 不部署正式实例；远端配置与同步状态以实际 Git 输出为准。

## 维护入口

完整阅读顺序见 [维护文档](docs/README.md)，直接操作见 [常用命令](docs/COMMANDS.md)，换盘或换电脑见 [项目迁移](docs/MIGRATION.md)。后续 AI 先读根目录 [AGENTS.md](AGENTS.md)。

私有源码仓库：[BBCjesus/BBTrading](https://github.com/BBCjesus/BBTrading)。当前使用 main；分支、运行实例和业务备份相互独立。


备份复核（2026-11-28）：外部采集包含production与repository；本轮新增本机完整备份并做隔离文件/数据库验证，未上传。下一异机批次待现有日任务执行后核验，私密配置独立保护仍有缺口。详见docs/BACKUP.md的迁移后备份复核；不新建长期基线目录、不自动清理历史。


项目备份现行策略（2026-11-28）：每天20:00北京时间，小米保留14次成功批次；项目任务名称Legion-Xiaomi-Projects-Daily，实际触发器Daily，旧Weekly任务已移除。WSL月度/2次不变。此次未触发上传或历史删除，改动及回滚记录见当前工作区backup-daily-20261128。
