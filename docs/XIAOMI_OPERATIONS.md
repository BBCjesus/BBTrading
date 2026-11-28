# BBTrading 小米部署维护手册

版本：V1.0。部署基线日期：2026-11-28；运行状态依据该次部署验收记录，后续状态通过本手册的只读命令确认。

BBTrading 保留原来的 React 前端、Node API 和按需 Python 取数逻辑，增加 Linux 镜像、独立数据挂载、HTTPS、进程管理、监控和备份。业务代码沿用同一套源码；当前 Linux 适配仍在独立分支，Windows 原环境保留。

阅读顺序：先看第1至4节了解运行方式和代码差异；日常查状态看第7节；更新和恢复看第9节；接下来的工作看第10节。服务启停、手动备份、更新、恢复命令会产生实际影响，执行前核对目标和授权。

## 1 日常入口和当前版本

| 对象 | 当前配置 |
| --- | --- |
| 小米应用 | `https://192.168.5.13:5931` |
| Windows 登录入口 | `C:\Users\Lenovo\Documents\ChatGPT\小米工作站\Open-BBTrading-Xiaomi.cmd` |
| 监控入口 | 同目录 `Open-Uptime-Kuma.cmd` |
| Windows 稳定基线 | `main`，`4582d64`，已推送 |
| 部署适配分支 | `feature/xiaomi-compose`，已推送 |
| 实际运行代码 | `b977cbed00d1345ac34865162bc8cd3491e7bad6` |
| 运行镜像 | `bbtrading:b977cbe` |
| 发布身份记录 | 小米 `/srv/docker/apps/bbtrading/release.json` |
| Windows 原实例 | `H:\Engineering\BBTrading\production`，保留原数据和启动入口 |

部署时小米为Ubuntu24.04.5 LTS、i5-8250U、约7.6GiB内存，Docker29.10.0、Compose5.8.0；`/data`为独立ext4数据盘。应用与监控的内存快照见第11节，后续容量判断以当前实际输出为准。

首次使用小米入口会通过已有 SSH 身份取得受保护的访问链接，再交给浏览器。页面将链接换成登录 Cookie。直接打开不带登录状态的根地址可能出现401或“需要访问链接”，这与容器故障是两种情况。入口不在聊天或控制台显示口令。

监控面板只绑定小米的 `127.0.0.1:3001`。启动器建立临时隧道，将它映射到拯救者 `127.0.0.1:13001`；按窗口提示取得初始登录信息、清除剪贴板，使用结束后按提示关闭隧道。初始密码用 Windows DPAPI 加密，仅 Lenovo 当前用户可正常解密；修改监控密码后，这份初始密码副本会失效。

Linux的SSH用户bb、Kuma的监控管理员和BBTrading的网页访问口令属于不同认证体系，不能当成同一个账号或密码。

关闭浏览器或 SSH 不会停止小米应用。拯救者关机后，小米继续运行，但拯救者的异机备份拉取要等满足开机、登录、交流电和网络条件后才能执行。

服务也不依赖本次Codex对话保持打开；常规监控和备份由Docker、cron与Windows任务计划程序执行，不需要调用大模型。

其他局域网设备需要单独建立证书信任并完成登录；Windows当前用户的证书信任不会自动传到Mac或手机。这些设备的浏览器卡片也不会自动同步。

## 2 程序和数据如何流转

```mermaid
flowchart TD
    B[浏览器] -->|HTTPS 192.168.5.13:5931| V[Vite preview 页面与同源代理]
    V --> G[原有访问口令和来源检查]
    G -->|容器内 HTTP 127.0.0.1:8766| A[Node TypeScript API]
    A --> P[按需启动 Python 子进程]
    P --> S[外部行情与资讯来源]
    A --> D[挂载的服务器业务文件]
    A -.配置后使用.-> M[明确选择的模型接口]
    B --> I[浏览器 IndexedDB 决策卡]
    B --> L[浏览器 localStorage AI配置及部分状态]
    B -->|应用业务导出| A
    A --> E[服务器 browser-backups]
```

图中 Vite、访问检查和 API 位于**同一个 BBTrading 容器**。访问检查是原有应用中间件，未拆成第三个服务。Vite负责页面、HTTPS和同源 `/api` 转发；代理在服务端附加内部 API 令牌，浏览器不直接连接8766端口。

原Windows回环地址可满足浏览器对本地来源的信任要求，换成局域网HTTP地址后，`crypto.randomUUID()`等需要安全上下文的接口可能不可用，所以本次补上HTTPS及正常证书信任。[接口说明](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID)

Python是 Node 按需启动的子进程，负责原有取数和计算，没有单独的 Python Web 服务或 Python 容器。API进程内也保留原有业务调度。生产实例调度为 `on`，但普通资讯接收的原有暂停开关继续保留；这不等于所有资讯通道都在刷新。未配置模型的出刊任务也不能视为已完成AI验收。

模型链路是程序已有能力，部署验收没有配置凭据或进行真实模型调用。

### 2.1 哪些数据真正到了服务器

| 数据 | 权威存放位置 | 迁移和恢复含义 |
| --- | --- | --- |
| 自选、归档、服务器研究状态等 | 小米实例 `data/` | 本轮恢复2773个业务及浏览器导出文件并核对哈希 |
| 决策卡、卡内笔记、图片等 | 当前浏览器 IndexedDB | 需要在新页面来源中通过应用导入；服务器文件复制不会自动迁移 |
| 浏览器侧AI配置与密钥 | 当前浏览器 localStorage | 原地址的设置不会自动出现在新地址；业务导出排除模型凭据 |
| 浏览器业务导出 | 小米实例 `browser-backups/` | 已带入14份既有导出；导出文件存在不代表已导入当前浏览器 |
| 服务器访问口令、配置和证书 | 实例 `config/` 及独立CA目录 | 进入服务器受保护完整备份，排除在Windows异机业务包之外 |
| CLI登录 | 各CLI自己的登录环境 | 没有复制宿主或Windows登录目录进入容器 |

`http://127.0.0.1:5931` 与 `https://192.168.5.13:5931` 是不同的浏览器来源。旧页面有卡片、新页面暂时没有，并不说明旧数据被删除。两边保留独立状态，当前没有跨设备同步或自动合并机制。

服务器备份只能保护最后成功收到的浏览器业务导出，不能直接读取浏览器里的实时数据库。尚未导出的本地更改仍依赖该浏览器；迁移、重装或更换设备前先导出最新业务数据。

## 3 相较 Windows 修改了什么

运行代码差异以 `4582d64..b977cbe` 为准；之后的维护文档提交不代表镜像已重建。

### 3.1 唯一修改的既有应用文件

[`frontend/vite.config.ts`](../frontend/vite.config.ts) 新增6行：读取 `BBTRADING_TLS_CERT_FILE` 和 `BBTRADING_TLS_KEY_FILE`，要求二者配套，加载证书，并将HTTPS配置传给 `preview`。

Windows未设置这两个变量时继续使用原HTTP行为。没有改后端业务逻辑、文件数据格式、决策卡数据库名称或现有npm依赖锁。

### 3.2 新增部署文件

| 文件 | 作用 |
| --- | --- |
| [`Dockerfile`](../Dockerfile) | 组合固定摘要的官方Node/Python镜像，安装锁定依赖、构建前端，使用UID/GID1000运行 |
| [`.dockerignore`](../.dockerignore) | 排除Git元数据、本机依赖、运行数据和常见凭据文件 |
| [`deploy/compose.yaml`](../deploy/compose.yaml) | 定义镜像、端口、挂载、运行身份、重启策略、只读代码和日志轮转 |
| [`deploy/start.mjs`](../deploy/start.mjs) | 校验已准备的路径和访问口令；分别在正确目录启动API与页面服务；一方退出时停止另一方 |
| [`deploy/healthcheck.mjs`](../deploy/healthcheck.mjs) | 使用访问认证检查页面代理后的API健康，并核对实际服务证书指纹 |
| [`deploy/provision.sh`](../deploy/provision.sh) | 仅初始化一个全新的实例和CA目录，拒绝覆盖已有目标 |
| [`deploy/requirements-linux.txt`](../deploy/requirements-linux.txt) | 明确容器直接Python依赖 |
| [`deploy/python-constraints.txt`](../deploy/python-constraints.txt) | 用已巡检的Windows版本约束Python依赖解析 |
| [`deploy/backup.sh`](../deploy/backup.sh) | 运行锁、停服一致性归档、逐文件校验、恢复原运行状态 |

AGENTS、部署说明和本手册是维护文档变化，和运行逻辑修改分开识别。现阶段没有合并部署分支到 `main`，也没有切换原Windows开发工作区。

### 3.3 Linux需要处理的实际差异

| Windows方式 | 小米方式 | 原因 |
| --- | --- | --- |
| `.cmd`及PowerShell启动 | Node容器入口和Docker init | 处理Linux进程及退出信号；Python仍按需启动 |
| `.venv/Scripts/python.exe` | `/usr/local/bin/python` | 通过既有 `BBTRADING_PYTHON` 覆盖路径，不修改行情业务代码 |
| Windows用户目录 | `/instance/runtime-home` | mootdx导入会写用户目录，必须提供独立可写HOME |
| Windows本机回环HTTP | 局域网HTTPS入口 | 浏览器功能和安全上下文要求；容器API继续使用内部回环地址 |
| Windows ACL | Linux UID/GID及文件模式 | 实例归1000用户，预置私密目录700、配置和证书密钥文件600；镜像源码明确归运行用户 |
| 本机目录里的依赖和产物 | 镜像内依赖、源码和前端dist | Windows依赖目录不作为Linux运行环境复制 |

构建时发现并修复过两个容器问题：mootdx不能往只读用户目录写配置；受保护构建目录的0700权限复制进镜像后，root拥有的源码无法被普通用户读取。对应修复是独立HOME、`COPY --chown=1000:1000`，以及切换运行用户后的入口检查。前端进程也明确从 `/app/frontend` 启动，确保配置按正确工作目录解析。

## 4 新增服务和 Docker 的职责

| 组件 | 来源 | 当前职责 |
| --- | --- | --- |
| Docker与Compose | 小米已有，复用 | 镜像运行、隔离、端口和挂载管理；两个独立Compose项目 |
| Portainer | 已有，保留 | 查看Docker资源；BBTrading与Kuma的权威定义仍是各自Compose文件 |
| React、Vite、Node API、Python | BBTrading原有 | 原四个业务核心的运行链路 |
| Cookie访问门与来源检查 | 应用原有，复用 | 保护局域网页面和接口访问 |
| HTTPS与私有CA | 本轮新增配置 | Vite直接终止TLS；CA私钥不挂入应用容器 |
| Uptime Kuma 2.5.12 | 本轮新增独立服务 | 两项可用性监控；使用自己的SQLite数据库 |
| Linux cron | 系统已有，新增bb用户任务 | 应用备份、监控探测、Kuma备份 |
| Windows任务计划程序 | 系统已有，新增独立任务 | 将小米业务备份拉回拯救者 |

没有新增Nginx、Caddy、Redis、PostgreSQL或独立数据库服务器。Kuma的SQLite只保存监控状态，不是BBTrading的业务数据库。Kuma使用官方slim镜像并固定摘要，避免引入首版不需要的内置浏览器和MariaDB功能。

### 4.1 镜像容器与挂载的关系

- **镜像**保存可运行的代码、依赖与构建产物。BBTrading使用Node24.14.1、Python3.12.15；基础镜像按摘要固定，应用镜像按提交标识命名。
- **容器**是正在运行的实例。BBTrading容器内有API和页面两个主业务进程，Python按需出现。Kuma是另一个独立容器。
- **挂载**把实例目录放在镜像之外。重建容器不等于清空这些文件，但恢复或错误覆盖挂载目录仍会影响真实数据。
- BBTrading代码文件系统只读，实例目录和 `/tmp` 可写；运行身份为1000，移除额外Linux capabilities，不挂载Docker socket。Kuma也以1000运行，不挂载Docker socket。

BBTrading只发布 `192.168.5.13:5931`；8766不发布到主机。Kuma只发布 `127.0.0.1:3001`。两者Docker日志均为每文件10MB、最多3份；这不是所有宿主文件日志的通用轮转策略。

Kuma位于业务请求链路之外，停止监控面板不会直接停止BBTrading；两者由独立Compose项目管理。

`restart: unless-stopped` 会在进程退出等情况下恢复容器。人为停止的容器需要人为启动。Docker健康状态变为 `unhealthy` 本身不会自动触发重启；启动器处理子进程退出，Kuma记录可用性，持续挂起仍需排查。

### 4.2 当前 Web 服务层的取舍

目前沿用 `vite preview` 提供页面和代理，以保留原来的访问门、来源检查和内部令牌注入。Vite官方将preview定位为本地构建预览，明确不将其作为生产Web服务器。[官方说明](https://vite.dev/guide/static-deploy.html)

因此，这是一套已通过定向验收的私有部署首版，长期生产Web服务层仍应单独设计。替换时要同时保留HTTPS、认证、同源检查和API令牌保护，不能只改成静态目录托管。本文档整理不会自动替换这些组件。

### 4.3 本次实际在哪里构建

源码管理和Windows回归在拯救者进行，Linux镜像使用小米已有Docker构建：传送约4MB的受审源码归档，在小米安装镜像内依赖、执行检查和前端构建，最后生成本地镜像。没有搭建CI/CD或私有镜像仓库，也没有把包含私人源码的应用镜像推到公开仓库。GitHub保存源码版本，服务器本地Docker保存当前镜像。

这复用了现有环境，尚不是“所有镜像统一在拯救者构建”的最终流水线。后续构建频繁时，再评估把构建移回开发/构建中心，减少与小米运行服务争用资源。

构建命令使用过 `--network=host` 以及临时代理参数 `http://127.0.0.1:7890`；这只说明当时构建步骤如何取依赖，不是运行容器使用host网络，也不会自动给Docker引擎配置镜像拉取代理。运行Compose没有统一设置HTTP代理，实际出网取决于宿主现有路由和Mihomo配置；不能推定每个数据源都走同一代理。

## 5 路径和管理来源

| 位置 | 作用 |
| --- | --- |
| Windows `H:\Engineering\BBTrading\repository` | 原主仓库，main稳定基线 |
| Windows工作区 `bbtrading-deploy-20261128` | 同一Git仓库的独立worktree，部署适配分支 |
| 小米 `/srv/docker/apps/bbtrading/source` | 从指定源码包展开的构建上下文，不是日常Git工作树 |
| 小米 `/srv/docker/apps/bbtrading/production.env` | 选择镜像、实例路径、对外地址和调度状态 |
| 小米 `/srv/docker/apps/bbtrading/release.json` | 部署身份记录；当前运行状态另查容器 |
| 小米 `/data/docker/bbtrading/production-20261128/data` | 服务器业务文件 |
| 同实例 `browser-backups` | 浏览器业务导出 |
| 同实例 `config` | 配置、访问口令、服务证书和私钥 |
| 同实例 `runtime-home` | 依赖所需的独立用户目录 |
| 小米 `/data/docker/bbtrading/production-20261128-ca` | CA材料，位于应用挂载之外 |
| 小米 `/srv/docker/apps/uptime-kuma` | 监控Compose和宿主探测/备份脚本 |
| 小米 `/data/docker/uptime-kuma` | 监控SQLite与配置 |
| Windows工作区 `uptime-kuma-20261128` | 监控运维文件本机副本；private目录含加密初始登录信息 |
| Windows工作区 `bbtrading-deployment-20261128` | 环境报告、审计阶段脚本及精确运行源码包 |

本手册中的“Windows工作区”指 `C:\Users\Lenovo\Documents\ChatGPT\小米工作站`。日常启动器和Windows拉取任务依赖当前路径，不能随意改名或清空。安装阶段脚本已归档为审计记录，其中有新建目录等一次性前置条件，不作为日常维护入口重跑。

worktree共享主仓库的Git历史和分支引用，但拥有独立文件目录。部署worktree不是完整独立clone，不要因为C盘有这份目录就删除H盘主仓库。

Windows拉取入口是工作区的 `Daily-BBTrading-Pull.ps1`，调用同目录 `Pull-BBTrading-Backup.py`，使用现有 `D:\Anaconda3\python.exe`。小米宿主Python3负责探测、导出及备份等运维；应用自己的Python3.12.15位于镜像内。修改这些运行时或目录前，需要一起核对任务依赖。

拉取脚本显式按UTF8读取服务器JSON清单，避免Windows默认GBK解码导致验证失败。

BBTrading部署代码随部署分支管理。Kuma与Windows运维脚本当前主要保存在本机工作区及小米配置目录；验收后可将无秘密的脚本和模板补充到合适的版本管理位置，私密目录、备份包和实际凭据保持独立。

两个Compose项目应继续以各自文件维护。Portainer可查看状态，避免又创建一个同名Stack或手工重建同一服务造成配置漂移。

## 6 备份和监控如何配合

```mermaid
flowchart LR
    APP[小米 BBTrading] -->|03:45短暂停服一致性归档| FULL[小米完整私密备份]
    FULL --> EXP[按白名单导出业务包]
    EXP -->|20:15 SSH拉取并校验| WIN[拯救者H盘异机业务副本]
    PROBE[小米宿主每分钟探测] -->|带认证检查页面与API| APP
    PROBE -->|仅状态推送凭据| KUMA[小米 Uptime Kuma]
    KUMA -->|04:00 SQLite backup API| KB[小米监控备份]
```

| 任务 | 结果和恢复边界 |
| --- | --- |
| 每日03:45应用完整备份 | `/data/backup/bbtrading/日期/批次`；包含实例与CA。停止的实例不会因备份被自动启动；运行中的实例在归档后恢复运行。只有完整读取归档并核对成员后才写COMPLETE |
| 每日04:00 Kuma备份 | `/data/backup/uptime-kuma/日期/批次`；SQLite一致性backup API，加独立副本完整性检查，不以直接复制运行中数据库代替 |
| 每日20:15异机业务拉取 | `H:\backup\xiaomi-bbtrading\日期\批次`；包哈希和逐成员哈希验证后才写COMPLETE，凭据和私有配置不进入这个业务包 |
| 每分钟健康探测 | 宿主使用受保护认证检查页面和API，再用仅能推送状态的凭据通知Kuma；Kuma不取得业务访问口令 |
| Kuma独立HTTPS监控 | 验证证书及访问门的预期401；认证后的API健康由上一项补足 |

异机拉取任务名为 `BBTrading-Xiaomi-Pull-Daily`，需要Lenovo登录、开机、交流电和网络，不唤醒设备，允许满足条件后补跑。当前实现有有限网络重试，不代表偶发SSH超时的根因已经修复。

补跑取得服务器最新成功批次，不逐日补齐离线期间的所有历史。当前是完整批次归档和拉取，不是实时或增量同步；拯救者离线会影响异机副本的新鲜度。

小米的新任务属于bb用户crontab，不是systemd timer，单看 `systemctl list-timers` 看不到它们。它们不要求SSH会话持续登录；已有systemd备份任务继续保留。

服务器完整备份与业务实例在同一块 `/data` 数据盘上，Windows异机业务副本提供另一台设备上的业务恢复点。异机包不含服务器配置和证书私钥，数据盘整体损坏时仍要重建配置和证书，并恢复业务数据；它不是一键整机恢复包。现有Windows两项目20:00备份保护其原工程，不能替代这条服务器备份链路。

新备份家族暂未启用自动删除，旧两项目14个成功批次等既有策略保持原样。后续按增长量和恢复需求批准轮换方案，不能直接套用到所有历史目录。

外部通知按用户决定暂缓；目前不会因为有绿色监控就自动向手机发送消息。Kuma和应用在同一台主机上，本机监控也不能独立通知整台小米掉电或彻底失联；需要时再设计机外探测与通知渠道。

## 7 常用只读命令

### 7.1 从拯救者连接小米

在Windows PowerShell执行：

```powershell
ssh -i C:\Users\Lenovo\.ssh\id_ed25519_xiaomi_backup -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=10 -o ConnectionAttempts=3 -o IPQoS=none bb@192.168.5.13
```

成功后应看到小米的命令行。主机密钥不匹配时先查原因，不删除known_hosts来绕过。

### 7.2 查看服务和资源

以下在小米SSH终端执行：

```sh
cd /srv/docker/apps/bbtrading
docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml ps
docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml config --quiet
docker stats --no-stream bbtrading-app-1 uptime-kuma-app-1
docker port bbtrading-app-1
docker port uptime-kuma-app-1
```

正常预期：两项新服务为running/healthy；配置校验退出码0且无正文输出；BBTrading发布LAN5931，Kuma发布回环3001；没有宿主8766。`config --quiet`避免打印展开配置。

### 7.3 检查真实页面代理后的健康

```sh
cd /srv/docker/apps/bbtrading
docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml exec -T app node deploy/healthcheck.mjs
echo $?
```

成功时检查程序不输出口令，退出码为0。它带认证检查代理后的API，并匹配预期证书指纹；不是单纯检查进程存在。

内部检查采用固定证书指纹，不等同于浏览器的完整证书信任和有效期检查。Kuma的HTTPS探测与Windows正常TLS请求补足这一层，因此不能只看Docker的healthy就断定外部HTTPS访问正常。

### 7.4 查看版本和挂载

```sh
docker inspect --format '{{.Config.Image}} | {{.Image}} | restarts={{.RestartCount}} | started={{.State.StartedAt}}' bbtrading-app-1
docker inspect --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}' bbtrading-app-1
docker image ls --filter reference=bbtrading
```

镜像名称、不可变身份和发布记录一起判断版本。主仓库HEAD、文档HEAD和正在运行的代码不是同一个概念。

### 7.5 限量查看应用日志

```sh
cd /srv/docker/apps/bbtrading
docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml logs --tail 30 app
```

监控面板本身出现问题时：

```sh
cd /srv/docker/apps/uptime-kuma
docker compose ps
docker compose logs --tail 30 app
```

仅在本机按错误时间定位；日志可能含私人路径或上游错误，分享前先脱敏。不要整包导出，也不要打印完整env、认证文件或完整docker inspect。

### 7.6 检查备份条件与证书日期

```sh
findmnt -T /data -o TARGET,SOURCE,FSTYPE,OPTIONS
df -hT / /data
find /data/backup/bbtrading -mindepth 3 -maxdepth 3 -type f -name COMPLETE -printf '%p\n'
find /data/backup/uptime-kuma -mindepth 3 -maxdepth 3 -type f -name COMPLETE -printf '%p\n'
openssl x509 -in /data/docker/bbtrading/production-20261128/config/server.crt -noout -dates
```

只显示本轮新增的服务器定时命令：

```sh
crontab -l | grep -E '/srv/docker/apps/(bbtrading/source/deploy/backup\.sh|uptime-kuma/(bbtrading-probe|backup)\.py)'
systemctl is-enabled docker cron
systemctl is-active docker cron
```

COMPLETE表明该批次归档检查通过，不能单独证明所有恢复交互成功。证书命令只显示公开证书的日期，不读取私钥。服务证书按365天签发，CA按3650天签发；实际到期日以命令为准，证书续签不是自动完成的。

### 7.7 查看 Windows 拉取任务与回执

在拯救者PowerShell执行：

```powershell
Get-ScheduledTask -TaskName 'BBTrading-Xiaomi-Pull-Daily' | Select-Object TaskName,State
Get-ScheduledTaskInfo -TaskName 'BBTrading-Xiaomi-Pull-Daily' | Select-Object LastRunTime,LastTaskResult,NextRunTime
Get-Content -LiteralPath 'H:\backup\xiaomi-bbtrading\pull.log' -Tail 5
Get-ChildItem -LiteralPath 'H:\backup\xiaomi-bbtrading' -Filter receipt.json -Recurse | Select-Object FullName,LastWriteTime
```

任务Ready只代表可运行，实际成功看LastRunTime、LastTaskResult为0和对应批次receipt/COMPLETE。`already-verified`表示本次核对后没有更新的可拉取批次，不表示服务器刚生成了一份新备份。

## 8 会产生影响的维护命令

下列命令是操作手册，不是本次文档整理已执行的动作。先核对对象，避免与03:45备份或其他维护并发；启停会影响小米页面与后台任务。

### 8.1 重启 停止和启动 BBTrading

在小米SSH终端选择其中一个动作执行：

```sh
cd /srv/docker/apps/bbtrading
flock -n /data/backup/bbtrading/.backup.lock docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml restart app
```

停止：

```sh
cd /srv/docker/apps/bbtrading
flock -n /data/backup/bbtrading/.backup.lock docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml stop app
```

启动并等待健康：

```sh
cd /srv/docker/apps/bbtrading
flock -n /data/backup/bbtrading/.backup.lock docker compose -p bbtrading --env-file production.env -f source/deploy/compose.yaml up -d --wait --wait-timeout 90 app
```

锁被占用时不继续操作。重启命令返回后，再执行第7.3节健康检查；不要把命令退出成功当作业务已完全正常。

### 8.2 手动触发备份或异机拉取

应用完整备份会短暂停服；脚本自己持有备份锁，不要在外层再锁同一个文件：

```sh
sh /srv/docker/apps/bbtrading/source/deploy/backup.sh
```

Kuma一致性备份：

```sh
python3 -B /srv/docker/apps/uptime-kuma/backup.py
```

Windows只拉取服务器已有的最新成功批次，不会借此停服务器或触发新的完整备份：

```powershell
Start-ScheduledTask -TaskName 'BBTrading-Xiaomi-Pull-Daily'
```

之后按第7.7节读取真实回执。上述动作都可能写入新备份、日志或回执；本手册不提供清空历史、删除卷、prune或覆盖正式数据的快捷命令。

## 9 版本更新与回滚流程

### 9.1 下一次更新

1. 明确需求，在独立分支/worktree修改；读取现有代码、规则和运行版本。
2. 用相关Windows与Linux检查验证；有前端变更就重建产物。核心业务、数据结构和认证边界的取舍单独评审。
3. 提交指定源码版本，用受审源码归档构建新的唯一镜像标签；保留npm锁、Python约束和基础镜像摘要。服务器source是构建上下文，不在那里直接git pull当作发布。
4. 用独立实例、虚构数据、调度关闭验证新镜像；证书、数据目录和配置不使用正式路径。
5. 保护当前完整备份、实际镜像身份和production.env；核对备份锁、挂载、空间和回滚条件。
6. 受控修改production.env选择新镜像，执行Compose配置校验和重建；验证健康、主要业务和持久化，再更新发布记录。
7. 保留旧运行载荷和匹配数据。代码和数据都验收后，再单独决定合并主干、版本Tag与历史清理。

镜像标签应指向经过验证的指定版本，不自动追踪latest。源码推送不会部署服务。Linux目录名带20261128是实例标识，不是每天换一个实例目录的规则；若迁移实例路径，还要同步核对备份、探测、导出和Windows入口中的固定路径。

### 9.2 发生问题时如何恢复

先记录错误时间、当前镜像和受影响功能，只停止必要的新服务。第一份健康Linux基线是 `b977cbe`；早期实验镜像和 `production.env.before-image-owner-fix` 属于故障诊断资料，不能当作可用回滚目标。

恢复优先把已校验的完整备份解到全新独立目录，用匹配镜像和隔离端口、调度关闭启动验证。只有验证通过后再决定切换；不要直接解包覆盖当前实例。恢复证书或访问配置后还需核对客户端信任、访问入口和脚本路径。

Windows原实例可以作为保留环境使用，但它的数据与小米各自继续变化，切回旧界面不会自动带回小米上的新记录。需要迁回最新数据时，按单独的数据迁移方案处理，不用Git回退代替业务恢复。

服务器私密配置与CA目录受保护，常规排障不读取口令值、不把认证文件放入Git。不要通过重启Docker、重装服务或清空目录解决单个应用问题。

## 10 后续应该做什么

### 10.1 现在先完成个人试用

1. 使用小米入口核对自选、行情、图表、资讯归档、投研页面，记录失败的具体入口和时间。
2. 从原浏览器来源导出最新业务备份；新来源若已有内容先做保护，再通过应用导入并检查卡片、图片、笔记和日历。当前14份既有导出并未自动覆盖导入浏览器。
3. 在新来源配置投研AI，用明确选择的模型验证一次必要调用。密钥在应用或正常登录界面输入，不发到聊天。后台报纸出刊AI保留原“仅本机管理”限制，需要另行安排安全的管理配置方式；不会为了方便直接解除远程限制。

### 10.2 到时核验自动任务和运行观察

2026-11-29检查03:45应用备份、04:00监控备份和20:15异机拉取是否真的生成新日期批次，并读取对应回执。首份手动备份及Windows任务调度通道试跑已通过，不能据此预先宣布次日自动触发成功。

运行观察起点为2026-11-28 23:12:34北京时间，最早在2026-11-29 23:12:34后复核24小时窗口。查看两项心跳、非计划重启、异常日志、磁盘增长与客户端体验，并把03:45计划备份停机单独识别。当前不能宣称24小时不间断可用或所有外部数据源都已验证。

### 10.3 验收后优先补齐的维护工作

| 优先事项 | 目的 |
| --- | --- |
| 生产Web服务层方案 | 评估替代Vite preview，保留现有认证与代理安全机制；另行批准实现 |
| AI和原浏览器数据验收 | 确认日常核心功能与数据完整，再决定是否停止使用Windows原实例 |
| 外部告警及计划维护时段 | 选定接收渠道，并避免把例行备份短暂停机当成意外告警 |
| 新备份家族的保留和空间策略 | 在真实自动批次成功后，确定保留多少成功批次；旧历史不混入自动清理 |
| 运维脚本版本化与配置恢复清单 | 补齐镜像之外的脚本、路径依赖和配置重建步骤；私密信息保持独立 |
| 证书到期管理 | 记录实际到期日，提前续签和验证，不以跳过证书检查代替维护 |
| SSH偶发超时定位 | 根据失败时间定向检查，有限重试不替代根因分析 |
| 主干合并和发布版本 | 双环境与日常试用稳定后，将必要适配受控合入，避免长期维护两套业务代码 |

这阶段优先完成验收与恢复能力，不因服务器还有资源就新增数据库、消息队列或更多常驻服务。

## 11 本轮验证记录和资料位置

Windows和Linux分别通过47项Node fixture（使用固定或虚构数据的测试）、11项Python测试；前后端类型检查、前端构建、Linux依赖导入通过。实际验证了HTTPS、访问保护、来源检查、持久化、浏览器导出、正常停启和进程故障恢复；采样取得两个公开行情标的数据。

2773个迁移文件逐项核对，完整私密备份的2783个文件在独立目录恢复并启动隔离容器通过。Windows异机业务包约109.6MB，2773个成员校验通过；任务计划程序实际试跑退出码0。部署验收时应用约216MiB、Kuma约127MiB，这是当时快照，不是性能上限或负载承诺。

运行镜像最小适配范围为13个文件、330行新增；既有应用文件只改了上述6行TLS配置，其余为新增部署文件和文档。文档、监控与Windows运维脚本后续维护不等于运行镜像自动升级。

本机详细证据为工作区 `bbtrading-deployment-20261128/environment-report.json`，精确运行源码包在同目录 `audit/source-b977cbe.tar.gz`；一次性部署脚本也集中在audit目录。服务器发布记录在 `/srv/docker/apps/bbtrading/release.json`。这些资料记录验收时点，遇到后续变更先核对实际状态。
