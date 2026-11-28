# BBTrading 维护文档入口

更新：2026-11-28。本文档随源码迁移；本机数据、配置、环境与报告不会随 Git clone 自动恢复。

## 阅读顺序

| 顺序 | 文档 | 用途 |
| --- | --- | --- |
| 00 | [根目录 AGENTS.md](../AGENTS.md) | AI 接手规则、目录权威、分支与保护边界 |
| 01 | [架构设计](ARCHITECTURE.md) | 四个核心、技术链路、目录与数据位置 |
| 02 | [常用命令](COMMANDS.md) | 启动、预检、检查、Git 与发布入口 |
| 03 | [开发验证](DEVELOPMENT.md) | 定向测试、依赖与 Git 工作流 |
| 04 | [部署发布](DEPLOYMENT.md) | 发布载荷、停机、清单与回退 |
| 05 | [备份恢复](BACKUP.md) | 业务文件、浏览器导出、配置和凭据的不同边界 |
| 06 | [项目迁移](MIGRATION.md) | 同机换盘、换电脑及隔离恢复验收 |
| 07 | [小米维护手册](XIAOMI_OPERATIONS.md) | Windows与Linux差异、架构图、Docker、日常命令、备份、更新与待办 |

## 当前状态

- Windows主仓库：`H:/Engineering/BBTrading/repository`；原实例为同级 `production`。小米适配使用独立worktree，运行数据位于小米自己的实例目录。
- main保留稳定基线4582d64，另有feature/xiaomi-compose部署分支。私有仓库：https://github.com/BBCjesus/BBTrading 。
- 独立源码初始提交：`1bbb2c5ada7631b18ea921f755e922bf24fc49a3`，609 个文件；这是历史基线，最新状态以 Git 为准。
- Windows已部署版本以 `production/releases/active.json` 为准；小米以 `/srv/docker/apps/bbtrading/release.json` 和实际容器镜像为准，当前运行代码b977cbe。不能把文档或源码HEAD当作已部署版本。
- 核心为行情、资讯、投研和 AI；普通资讯接收开关当前暂停，见架构说明。
- 当前数据形态是业务文件与浏览器存储，没有 SQLite 主数据库，也没有账号云同步。
- Windows页面为 `http://127.0.0.1:5931`，API仅本机8766，测试端口15931/18766。小米入口为 `https://192.168.5.13:5931`，API不发布到主机。两种浏览器来源的数据各自独立。
- 已有类型检查、构建和核心定向回归证据；没有宣称全部历史测试、所有浏览器恢复交互或付费模型实测通过。

报告位于工程根的 `reports`，必要旧资料在 `protected-backups`，均不入源码 Git。旧工程已退役，不要重新建立旧路径依赖。
