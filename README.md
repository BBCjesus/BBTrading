# BBTrading

个人投研工作台：行情与自选、资讯与报纸、决策卡、研究记录及明确选择的 AI 接入。

BB 自用版投研支持结合用户条件讨论具体投资方案，保留事实、引用、计算和工具权限校验；回答范围与验证说明见 [投研规则](docs/RESEARCH_POLICY.md)。

个人账户支持币安（USDT）和 A 股（人民币），按月份记录出入金，并根据平台账单手动登记已实现净盈亏，不包含持仓浮盈浮亏。使用与计算口径见 [账户说明](docs/ACCOUNTS.md)。

当前维护全功能自用版，账户模块内置，无需实例功能开关；业务数据独立保存在当前实例。现有事件视界、日历、感悟纪律及投研 GPT 工作流保持可用。

本机工程根为 `H:/Engineering/BBTrading`。开发源码位于下述独立工作树；日常使用运行 `production/启动BBTrading.cmd`。正式地址为 `http://127.0.0.1:5931`，API 只监听本机 `8766`。源码修改不会自动发布到正式实例。

前端在 `frontend`，本机研究服务在 `backend`；`research` 保存研究方法及运行所需技能资源；计算、回测、数据源和模型模板各有明确目录。版本由 `backend/package.json` 提供，当前独立工程基线为 1.0.0。

真实配置、令牌、业务数据、浏览器导出、环境与日志都位于源码树外。决策卡仍在浏览器 IndexedDB 中；Git 和服务器业务文件都不能替代浏览器备份。浏览器模型凭据保留在原浏览器本地存储，不进入业务导出。

时报、日报、周报均支持手动选择范围和独立自动出刊计划，日报可选每天整点、周报可选星期与整点。新增计划默认关闭，按独立保存的出刊 AI 配置生成；周期、额度及数据边界见 [出刊说明](docs/NEWSPAPER.md)。

设置分为数据与备份、AI 设置、行情与资讯、帮助和关于。完整应用备份合并本机白名单业务文件与当前浏览器数据，包含个人账户、决策卡及感悟纪律；模型凭据和出刊计划独立保留。导入、撤销和旧备份兼容边界见 [设置与完整备份](docs/SETTINGS_BACKUP.md)。

开发与验证见 [DEVELOPMENT](docs/DEVELOPMENT.md)，工程边界见 [ARCHITECTURE](docs/ARCHITECTURE.md)，运行与发布见 [DEPLOYMENT](docs/DEPLOYMENT.md)，保护与恢复见 [BACKUP](docs/BACKUP.md)。第三方许可见 LICENSE 与 THIRD_PARTY_NOTICES.md。

源码以独立 Git 历史管理，依赖版本保持不变。Git 不部署正式实例；远端配置与同步状态以实际 Git 输出为准。

## 开发目录（2026-12-16）

源码按独立工作树维护：`H:/Engineering/BBTrading/repository` 保留 `main`；`H:/Engineering/BBTrading/bb-worktree` 用于 `bb` 自用完整版；`H:/Engineering/BBTrading/public-worktree` 用于 `feature/public-lite` 精简版开发，经确认后合并到 `main`。各聊天只修改绑定的工作树，不自动合并或推送。

测试必须显式绑定当前工作树、独立配置、虚构数据、构建产物和端口；旧 scripts/start-instance.ps1 的 test 模式默认指向 repository（main），不得直接用它验证 bb 或精简版。此次目录迁移未安装依赖、未启动测试、未修改正式实例或数据；正式发布仍需具体授权。

## 维护入口

完整阅读顺序见 [维护文档](docs/README.md)，直接操作见 [常用命令](docs/COMMANDS.md)，换盘或换电脑见 [项目迁移](docs/MIGRATION.md)。后续 AI 先读根目录 [AGENTS.md](AGENTS.md)。

私有源码仓库：[BBCjesus/BBTrading](https://github.com/BBCjesus/BBTrading)。当前自用稳定分支为 bb，main 保留原基线用于后续公开精简版整理，目前未交付公开版；分支、运行实例和业务备份相互独立。

自用新增功能先在独立分支开发，并保留独立测试环境供用户试用；确认后提交、合并本地 bb，再受控发布正式环境。小型低风险维护按授权定向检查。远端推送按具体授权执行。


备份复核（2026-11-28）：外部采集包含production与repository；本轮新增本机完整备份并做隔离文件/数据库验证，未上传。下一异机批次待现有日任务执行后核验，私密配置独立保护仍有缺口。详见docs/BACKUP.md的迁移后备份复核；不新建长期基线目录、不自动清理历史。


项目备份现行策略（2026-11-28）：每天20:00北京时间，小米保留14次成功批次；项目任务名称Legion-Xiaomi-Projects-Daily，实际触发器Daily，旧Weekly任务已移除。WSL月度/2次不变。此次未触发上传或历史删除，改动及回滚记录见当前工作区backup-daily-20261128。


## 最新备份方案（2026-11-30已实施，优先于旧备份交接）

W1每天20:00/14次，仅完整保护BBLife、BBTrading、BBTools。含全部Git分支与登记worktree的已保存修改、实际数据实例、SQLite一致性快照、浏览器有效导出、配置私密包及离线运行恢复材料。旧H:/GPT五项目及六个WSL项目退出W1；W2完整WSL月度/2次保留。
BBTools真实数据在test-environment主/园艺/财务三个实例，均已纳入；笑杯无自动导出，用户确认当前无需要保存历史。私密包以独立归档和受限目录权限保护，未静态加密，不进入Git。原BBLife宽权限旧保护区按用户决定不改。
W3 Windows拉取已停用；小米BBTrading应用备份保持暂停，Kuma备份已暂停但监控不停止；Portainer、系统默认备份继续，BBLife验证不加定时。个人资料不新增备份，历史资料不清理。
11月30日W1已成功上传并取回，在新目录重建3个Python环境，7个Git工作目录和数据恢复通过，6次隔离HTTP启动检查通过，测试进程已关闭；未覆盖正式数据或调用付费模型，未执行真实浏览器覆盖导入。今天基线恢复优先用小米/home/bb/legion-backup/recovery-tools-20261130.zip修订工具；不覆盖日期批次。
用户查看总览：C:/Users/Lenovo/Documents/ChatGPT/小米工作站/备份现状与恢复指南-20261130.txt；实施与回滚证据：backup-consolidation-20261130。新机器须先准备Windows及匹配基础Python；不宣称Windows整机或账号登录可直接恢复。
