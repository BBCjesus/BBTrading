# BBTrading

当前功能已由用户确认作为公开发行版。Windows 便携包从已提交源码生成，包内 `sourceCommit` 可与 GitHub main 核对。公开版 Docker 与 Windows 共用业务源码，Docker 的镜像构建和容器运行仍待验收。

Docker 自托管候选（Linux x64、独立 Compose 实例）见 [安装](docs/DOCKER_QUICKSTART.md)、[订阅登录](docs/DOCKER_AI_LOGIN.md)、[局域网与域名反代](docs/DOCKER_NETWORK.md)、[维护恢复](docs/DOCKER_MAINTENANCE.md)和[架构](docs/DOCKER_ARCHITECTURE.md)。当前仅模拟验证，未构建镜像或验收容器、真实登录；Windows 试用和正式实例保持独立。

公开版采用分范围许可：自有原创新增与修改适用 [自有内容许可](LICENSE-PUBLIC.md)，复用黑板适用 [BBLife 许可](LICENSE-BBLIFE.txt)；原 MIT 继承代码及第三方授权继续保留，见 LICENSE 和 THIRD_PARTY_NOTICES.md。对外称“源码公开、限制商用”，不宣称整个项目统一受限或统一采用 MIT。

公开版投研工作台：行情与自选、资讯与报纸、基础投研、决策卡、事件视界、研究记录及明确选择的投研 GPT。可在资讯搜索、AI回答等页面选中文字，右键添加到进行中决策的事件视界。

设置按数据与备份、AI、行情资讯、帮助和关于五类组织。可导出包含当前浏览器与本机业务数据的完整JSON备份，兼容旧浏览器备份，并可撤销上次导入。撤销会回到导入前，导入后新修改不会合并，操作前请先导出。AI密钥、模型配置与自动出刊计划不进入备份。范围和容量限制见设置及 [备份说明](docs/BACKUP.md)。

本分支不提供个人账户、日历关注、感悟纪律及其 AI 上下文与日历导入入口。事件视界保存在决策卡中，可整理主题、分支和条目；节点AI沿用投研AI配置，按用户发送的问题调用。投研 GPT 保留资料查询、研究分析与历史复盘，不提供针对个人的具体交易执行指令。旧数据保留与独立试用见 [公开版说明](docs/PUBLIC_LITE.md)。

主投研AI的“附带当前决策卡”可明确勾选事件视界并选择分支，默认关闭；预览与本轮发送使用同一份内容，只取当前卡片。旧隐藏选择不会因升级自动生效。

Windows 11 x64 解压即用包的使用与数据位置见 [Win11 使用说明](docs/WINDOWS_PUBLIC_TEST.md)。包内`package-manifest.json`记录源码基线、是否包含未提交修改和逐文件摘要；本轮行情及出刊修复按用户授权直接生成未提交源码试用包，安装包保留生成时的清单；源码同步按后续独立授权执行。换目录启动、默认设置与随包环境隔离在本机验证，异机运行仍需用户在机械革命确认。包不包含实例数据或 AI 凭据，不代表已创建GitHub Release、对外上传安装包或改变仓库可见性。

当前源码包含Codex受控工具的`exec/wait`编排误拦修复及投研切页等待计时修复，保留工具白名单与命令执行拦截；模拟回归通过，真实模型仍待试用。旧`20261223-204453`试用包不包含这两项修复，请使用按本轮提交生成的新包。

当前源码支持国内源资讯、宏观日历和A股自选公告的页面按需获取。报纸保留手动范围，并提供时报、日报、周报三套独立自动计划：时报新实例默认关闭/6小时，新增日报关闭/09:00、周报关闭/周日22:00；升级不自动开启或调用AI，三套计划可同时启用并串行执行，详见 [报纸出刊](docs/NEWSPAPER.md)。首次进入会提示收藏页面。另有国内优先行情、默认关闭的美股个股与币安合约增强入口，以及设置中的只读来源说明；增强开关不限制 GPT。独立本机试用说明见 [本轮改进](docs/PUBLIC_LITE.md)。最新已按具体授权生成`20261229-165742`Win11试用包，包含三计划和事件视界资料功能；源码同步按本轮Git授权执行，正式实例不随之发布。

本机工程根为 `H:/Engineering/BBTrading`。开发源码位于下述独立工作树；日常使用运行 `production/启动BBTrading.cmd`。正式地址为 `http://127.0.0.1:5931`，API 只监听本机 `8766`。源码修改不会自动发布到正式实例。

前端在 `frontend`，本机研究服务在 `backend`；`research` 保存研究方法及运行所需技能资源；计算、回测、数据源和模型模板各有明确目录。版本由 `backend/package.json` 提供，当前独立工程基线为 1.0.0。

真实配置、令牌、业务数据、浏览器导出、环境与日志都位于源码树外。决策卡仍在浏览器 IndexedDB 中；Git 和服务器业务文件都不能替代浏览器备份。浏览器模型凭据保留在原浏览器本地存储，不进入业务导出。

开发与验证见 [DEVELOPMENT](docs/DEVELOPMENT.md)，工程边界见 [ARCHITECTURE](docs/ARCHITECTURE.md)，运行与发布见 [DEPLOYMENT](docs/DEPLOYMENT.md)，保护与恢复见 [BACKUP](docs/BACKUP.md)。第三方许可见 LICENSE 与 THIRD_PARTY_NOTICES.md。

源码以独立 Git 历史管理，依赖版本保持不变。Git 不部署正式实例；远端配置与同步状态以实际 Git 输出为准。

## 开发目录（2026-12-16）

源码按独立工作树维护：`H:/Engineering/BBTrading/repository` 保留 `main`；`H:/Engineering/BBTrading/bb-worktree` 用于 `bb` 自用完整版；`H:/Engineering/BBTrading/public-worktree` 用于 `feature/public-lite` 公开版开发，经确认后合并到 `main`。各聊天只修改绑定的工作树，不自动合并或推送。

测试必须显式绑定当前工作树、独立配置、虚构数据、构建产物和端口；旧 scripts/start-instance.ps1 的 test 模式默认指向 repository（main），不得直接用它验证 bb 或公开版。此次目录迁移未安装依赖、未启动测试、未修改正式实例或数据；正式发布仍需具体授权。

## 维护入口

完整阅读顺序见 [维护文档](docs/README.md)，直接操作见 [常用命令](docs/COMMANDS.md)，换盘或换电脑见 [项目迁移](docs/MIGRATION.md)。后续 AI 先读根目录 [AGENTS.md](AGENTS.md)。

私有源码仓库：[BBCjesus/BBTrading](https://github.com/BBCjesus/BBTrading)。本工作树使用 feature/public-lite；本机正式实例继续运行 bb。分支、运行实例和业务备份相互独立。

新增功能先在独立分支开发，并保留独立测试环境供用户试用；确认后提交、合并本地 main，再受控发布正式环境。远端推送按具体授权执行。


备份复核（2026-11-28）：外部采集包含production与repository；本轮新增本机完整备份并做隔离文件/数据库验证，未上传。下一异机批次待现有日任务执行后核验，私密配置独立保护仍有缺口。详见docs/BACKUP.md的迁移后备份复核；不新建长期基线目录、不自动清理历史。


项目备份现行策略（2026-11-28）：每天20:00北京时间，小米保留14次成功批次；项目任务名称Legion-Xiaomi-Projects-Daily，实际触发器Daily，旧Weekly任务已移除。WSL月度/2次不变。此次未触发上传或历史删除，改动及回滚记录见当前工作区backup-daily-20261128。


## 最新备份方案（2026-11-30已实施，优先于旧备份交接）

W1每天20:00/14次，仅完整保护BBLife、BBTrading、BBTools。含全部Git分支与登记worktree的已保存修改、实际数据实例、SQLite一致性快照、浏览器有效导出、配置私密包及离线运行恢复材料。旧H:/GPT五项目及六个WSL项目退出W1；W2完整WSL月度/2次保留。
BBTools真实数据在test-environment主/园艺/财务三个实例，均已纳入；笑杯无自动导出，用户确认当前无需要保存历史。私密包以独立归档和受限目录权限保护，未静态加密，不进入Git。原BBLife宽权限旧保护区按用户决定不改。
W3 Windows拉取已停用；小米BBTrading应用备份保持暂停，Kuma备份已暂停但监控不停止；Portainer、系统默认备份继续，BBLife验证不加定时。个人资料不新增备份，历史资料不清理。
11月30日W1已成功上传并取回，在新目录重建3个Python环境，7个Git工作目录和数据恢复通过，6次隔离HTTP启动检查通过，测试进程已关闭；未覆盖正式数据或调用付费模型，未执行真实浏览器覆盖导入。今天基线恢复优先用小米/home/bb/legion-backup/recovery-tools-20261130.zip修订工具；不覆盖日期批次。
用户查看总览：C:/Users/Lenovo/Documents/ChatGPT/小米工作站/备份现状与恢复指南-20261130.txt；实施与回滚证据：backup-consolidation-20261130。新机器须先准备Windows及匹配基础Python；不宣称Windows整机或账号登录可直接恢复。
