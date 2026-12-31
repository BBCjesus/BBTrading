# BBTrading 维护文档入口

Docker 自托管文档：[安装](DOCKER_QUICKSTART.md) → [AI 登录](DOCKER_AI_LOGIN.md) → [网络与反代](DOCKER_NETWORK.md) → [维护恢复](DOCKER_MAINTENANCE.md) → [架构](DOCKER_ARCHITECTURE.md)。Linux x64公开镜像已发布至GHCR，匿名拉取和独立新卷启动通过；真实订阅登录与模型调用仍待验收。普通部署使用[镜像配置](../docker/compose.release.yaml)，源码构建见[开发与高级使用](DEVELOPMENT.md)。

Windows 11 x64 便携包与校验文件已发布，见 [v1.0.0 下载与发行说明](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.0)；安装步骤见 [Windows 使用说明](WINDOWS_PUBLIC_TEST.md)。

更新：2026-12-31。本文档随源码迁移；本机数据、配置、环境与报告不会随 Git clone 自动恢复。

## 阅读顺序

公开版用户使用文档见 [使用帮助](PUBLIC_USER_GUIDE.md)，同一文档在设置的“帮助”页直接显示。完整导入导出工具及实际数据位置见“数据与备份”；网站、GitHub及联系邮箱见“关于”。

报纸三套独立自动计划、旧24小时兼容、串行调度和备份边界见 [报纸出刊](NEWSPAPER.md)。

| 顺序 | 文档 | 用途 |
| --- | --- | --- |
| 00 | [根目录 AGENTS.md](../AGENTS.md) | AI 接手规则、目录权威、分支与保护边界 |
| 01 | [架构设计](ARCHITECTURE.md) | 四个核心、技术链路、目录与数据位置 |
| 02 | [常用命令](COMMANDS.md) | 启动、预检、检查、Git 与发布入口 |
| 03 | [开发验证](DEVELOPMENT.md) | 定向测试、依赖与 Git 工作流 |
| 04 | [部署发布](DEPLOYMENT.md) | 发布载荷、停机、清单与回退 |
| 05 | [备份恢复](BACKUP.md) | 业务文件、浏览器导出、配置和凭据的不同边界 |
| 06 | [项目迁移](MIGRATION.md) | 同机换盘、换电脑及隔离恢复验收 |
| 按需 | [个人账户](ACCOUNTS.md) | 期初、出入金、总资产及盈亏计算口径 |
| 按需 | [Win11 公开版测试包](WINDOWS_PUBLIC_TEST.md) | 解压即用、本机启动停止与独立数据边界 |

## 当前状态

- 本工作树当前开发公开版，功能范围、旧数据保护及本轮试用方式以 [PUBLIC_LITE](PUBLIC_LITE.md) 为准；下文旧测试端口和账户描述不作为本工作树启动依据。

- 源码按独立工作树维护：`H:/Engineering/BBTrading/repository` 保留 `main`；`H:/Engineering/BBTrading/bb-worktree` 用于 `bb` 自用完整版；`H:/Engineering/BBTrading/public-worktree` 用于 `feature/public-lite` 公开版开发，经确认后合并到 `main`。各聊天只修改绑定的工作树，不自动合并或推送。
- 测试必须显式绑定当前工作树、独立配置、虚构数据、构建产物和端口；旧 scripts/start-instance.ps1 的 test 模式默认指向 repository（main），不得直接用它验证 bb 或公开版。此次目录迁移未安装依赖、未启动测试、未修改正式实例或数据；正式发布仍需具体授权。
- 唯一正式实例：`H:/Engineering/BBTrading/production`；当前正式使用 bb，版本以现役发布清单为准。
- 稳定分支为 `main`，跟踪 `origin/main`；新增功能使用独立功能分支，经独立测试环境试用确认后合并和发布。源码仓库已公开：[BBCjesus/BBTrading](https://github.com/BBCjesus/BBTrading)。
- 独立源码初始提交：`1bbb2c5ada7631b18ea921f755e922bf24fc49a3`，609 个文件；这是历史基线，最新状态以 Git 为准。
- 已部署版本以 `production/releases/active.json` 为准，不能把 Git HEAD 当作已部署版本。
- 核心为行情、资讯、投研和 AI；公开版资讯、宏观日历与A股公告已开放页面按需取数，报纸支持手动出刊、自定义范围和默认关闭的自动计划。
- 当前数据形态是业务文件与浏览器存储，没有 SQLite 主数据库，也没有账号云同步。
- 正式页面固定 `http://127.0.0.1:5931`；API 仅本机 `8766`。测试端口为 `15931/18766`。
- 已有类型检查、构建和核心定向回归证据；没有宣称全部历史测试、所有浏览器恢复交互或付费模型实测通过。

报告位于工程根的 `reports`，必要旧资料在 `protected-backups`，均不入源码 Git。旧工程已退役，不要重新建立旧路径依赖。
