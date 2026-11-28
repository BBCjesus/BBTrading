# BBTrading 项目协作约定

适用本仓库及相关本机实例。更新：2026-11-28。默认中文；用户当前指令优先，已有具体授权持续有效，工具审批仍须遵守。

## 接手先读

先读 README、[维护文档入口](docs/README.md)，再按任务读相关文档和代码。唯一源码为 `H:/Engineering/BBTrading/repository`；涉及正式实例时核对 `production/releases/active.json` 和相关报告，不能把 Git HEAD 当作运行版本。不要自动读取或输出真实 config、API Key、Token、Cookie、浏览器私人正文或 CLI 登录文件。

## 当前架构与边界

- 小米 Compose 部署适配位于 `deploy/` 和根 Dockerfile，详见 `deploy/README.md`。Windows 默认入口和 HTTP 行为不变；TLS 仅在显式设置证书路径时启用。容器不挂载主机 CLI 登录；浏览器投研 AI 与后台出刊 AI 的配置边界仍独立。双平台 fixture 验证不能代替真实浏览器导入、AI 联调或 24 小时运行验收。
- 中文维护总入口为 `docs/XIAOMI_OPERATIONS.md`，含架构、Windows差异、分设备命令、备份和待办。当前Vite preview页面服务的长期生产替代需单独评估，不因本次文档整理更换运行组件；文档更新不触发镜像重建。

- 核心是行情、资讯、投研、AI。前端入口 `frontend/src/main.tsx`，路由 `frontend/src/verticals/finance/liteRouter.tsx`；后端入口 `backend/src/api.ts`。
- React/TypeScript/Vite 前端，本机 Node/TypeScript API，Python 按需子进程；不引入无需求的数据库、微服务、常驻服务或公网能力。
- repository 是唯一源码；production/app 是发布载荷，不日常修改或反向覆盖源码。production/config、data、.browser-backups、runtime、.venv、logs、releases 各自独立。
- 当前没有 SQLite 主数据库。业务文件在 production/data；决策卡及卡内内容主要在浏览器 IndexedDB，AI 配置与部分状态在 localStorage。Git、业务文件和浏览器备份互不替代。
- 正式 UI/API：127.0.0.1:5931/8766；测试：15931/18766。相同浏览器配置与页面来源是兼容边界，改主机名或端口可能看不到原记录。
- 浏览器数据库名、存储键和备份事件名属于兼容契约，不按品牌文案全局替换。出刊 AI 与投研 AI 各自明确配置，不静默切模型。
- 普通资讯接收当前暂停（NEWS_RECEIVING_PAUSED）；报纸和归档有独立通道。不能因本次维护自行打开资讯或调度。
- 旧工程已退役，禁止重新依赖旧路径。必要历史恢复资料在工程根 protected-backups，验证证据在 reports；不因未入 Git 自动删除。

## Git、开发与发布

- main 为 Windows 稳定基线；小米适配使用独立 feature/xiaomi-compose 分支和工作目录。远端为私有仓库 BBCjesus/BBTrading。没有强制 develop；分支不等于运行实例。
- 独立历史根提交为 1bbb2c5ada7631b18ea921f755e922bf24fc49a3。保留历史，不强推、不 reset --hard、不覆盖未提交成果。不改全局身份/认证掩盖权限问题。
- 提交前查实际状态与差异，仅暂存审查过的具体文件。提交、推送按本次授权范围执行，不能把过去一次上传授权延伸为以后自动上传。
- 测试使用明确的隔离配置和虚构数据，不连接 production/data，不真实调用付费模型。小改动定向验证；跨模块按影响扩大范围，不反复全量巡检。
- 沿用已验证依赖和锁文件，不自动升级。Node/Python 与依赖位于实例外部环境；缺失时停止说明，不偷偷安装。
- 正式前端读取构建产物；相关代码变更需要构建和受控发布。scripts/release.py 按白名单同步 app，检查端口、现役文件摘要与锁文件；不是自动依赖安装或数据回滚工具。
- 发布前先完成必要检查并保护现役载荷，停机/重要服务重启需已有具体授权。不得整目录镜像 production，不覆盖 config、data、浏览器导出与环境。
- 文档修改不自动发布或重启。运行版本以 active.json 为准，备份是否成功以实际归档与校验记录为准。

## 数据、安全与恢复

源码不存真实配置、令牌、浏览器档案、环境、日志、备份或工程报告。保留 LICENSE 和 THIRD_PARTY_NOTICES.md；不恢复旧作者界面、旧产品资产或原项目更新流程。

恢复先到新隔离位置验证。正式覆盖、删除、数据迁移、网络/权限变更或外部上传，必须有具体授权；先明确数据范围和保护方式。不把 Git 回退当数据恢复，不把业务导出当模型凭据备份。外部备份系统不在本仓库，非本次任务不改调度或触发上传。

## 文档维护与交接习惯

每次项目任务收尾都检查根目录 AGENTS.md：没有则创建，有则维护。架构、目录、分支策略、数据边界、启动/发布/恢复方式或已确认暂缓事项发生变化时，同步 README 和相关 docs。普通小修复不堆积流水账，不为“更新过”写无意义改动。

记录已完成项、实际验证范围、未验证项与下一步；区分历史证据与本轮检查。长任务交接写明当前分支/提交、未提交改动、关键文件与待处理事项。遇路径、数据或摘要不符，停止相关操作保留现场，不自动初始化空数据、恢复覆盖或扩大任务。


## 备份接手补充（2026-11-28）

小米部署补充：运行代码基线 b977cbe，镜像 bbtrading:b977cbe，实际以 /srv/docker/apps/bbtrading/release.json 和容器镜像为准，后续文档提交不代表已重建镜像。配置在 /srv/docker/apps/bbtrading，实例 /data/docker/bbtrading/production-20261128，入口 https://192.168.5.13:5931；API 不发布至主机。Docker/cron 开机启用，用户1000，独立可写 HOME，代码只读。Windows 原实例和数据继续保留，各来源不自动同步。

已通过双平台47项Node和11项Python fixture、HTTPS/访问保护、持久化、故障恢复及2783文件真实备份隔离恢复。AI按用户决定后配；后台出刊模型仍受原远程模式锁定，不为部署放宽权限。浏览器新来源导入和24小时观察尚未验收；观察起点2026-11-28 23:12:34北京时间，需区分计划维护和异常。

新应用03:45一致性备份会短暂停服（本轮约15秒），Kuma 04:00使用SQLite backup API；两项首次手动备份已验证，真实每日自动触发回执待查。应用副本在/data/backup/bbtrading，Kuma在/data/backup/uptime-kuma。Windows新增独立BBTrading-Xiaomi-Pull-Daily每日20:15拉取经校验业务包至H:/backup/xiaomi-bbtrading，任务试跑返回0；需用户登录、交流电和网络，不唤醒。服务器私密配置/证书私钥不进入此异机业务包，盘损恢复需重建配置。未改现有两项目备份，不自动清理旧批次。

Kuma 2.5.12仅127.0.0.1:3001，通过SSH隧道使用，两项监控已UP，外部通知用户暂缓；不挂载Docker socket或业务访问口令。交接明细在Windows工作区小米工作站/bbtrading-deployment-20261128/environment-report.json。首次健康Linux版本是b977cbe；旧实验镜像及production.env.before-image-owner-fix仅作诊断，不当作可用回滚目标。

外部备份现已归档production及唯一repository；BBTrading另保留现役发布清单。本轮本机完整备份和隔离文件/数据库恢复验证完成，未上传，下一异机批次待现有日任务2026-11-29 20:00执行并核验。报告：工程根 reports/backup-review-20261128-201119-9fd4c6f3/local-backup-verification.json。保留现有日期结构和轮换，不创建legion-baselines、不自动删除历史或覆盖正式数据。

私密配置不在普通业务包；BBLife私密保护目录权限较宽，用户明确暂缓调整；独立异机/离线配置保护仍有缺口。真实浏览器导入与环境重建未验证。详细边界见docs/BACKUP.md的迁移后备份复核，勿将本机成功或远端预检当成新异机批次完成。


项目备份现行策略（2026-11-28）：每天20:00北京时间，小米保留14次成功批次；项目任务名称Legion-Xiaomi-Projects-Daily，实际触发器Daily，旧Weekly任务已移除。WSL月度/2次不变。此次未触发上传或历史删除，改动及回滚记录见当前工作区backup-daily-20261128。
