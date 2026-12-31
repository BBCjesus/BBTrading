# Docker 镜像部署

## 发行状态

完整镜像 `ghcr.io/bbcjesus/bbtrading:1.0.0-20261231` 已公开发布。空Docker客户端配置的匿名拉取、独立新卷首次启动、页面/API及默认设置验证通过，不要求用户登录GHCR或提供GitHub Token。本机拉取复用了已存在的镜像层缓存，不代表其他主机的完整下载速度或网络可达性。

镜像摘要：`sha256:ebbe64dcc85485004e1c9d4b7d404633f367c0a62a22316d3e6a36ec1a2a1331`。配套Compose同时指定固定版本和摘要，避免使用浮动的latest标签。

## 普通用户安装

准备 Linux x64、Docker Engine 与 Compose v2 或以上。将[镜像配置](../docker/compose.release.yaml)保存到新的安装目录并命名为 `compose.yaml`，在该目录执行：

```sh
docker compose -p bbtrading pull
docker compose -p bbtrading up -d --no-build
docker compose -p bbtrading ps
docker compose -p bbtrading exec app node backend/src/container.ts access
```

前三步依次下载镜像、启动、查看状态；等待 `healthy` 后再执行最后一步，并在部署主机浏览器打开显示的完整私有链接。首次 AI 未配置、三计划均关闭，配置模型需用户自行提供 API 或完成容器内官方 CLI 登录。此配置不构建源码、不挂载宿主源码、配置或账号，不要求宿主 Node.js/Python。

如果端口已占用，在安装目录的私有 `.env` 中设置例如 `BBTRADING_PORT=45931`，再启动；不要停止不属于该安装的进程。默认仅部署主机可访问，远程部署见[网络配置](DOCKER_NETWORK.md)。部署目录中可用 `docker compose -p bbtrading stop` 停止、`start` 继续。使用不同项目名和端口创建第二实例，不共享数据卷。

镜像仓库连通性与行情/AI服务连通性分别判断，不能保证所有网络无需代理。WSL使用时保持WSL与Docker运行，不要把主机关闭期间的自动计划视为准时执行。升级前导出应用数据并保护三个卷；不要使用会删除卷的 `down -v`。详细维护见[维护与恢复](DOCKER_MAINTENANCE.md)。

## 源码与验证范围

Docker与Windows公开版使用本仓库同一份业务源码，不维护另一套功能副本。当前同步行情搜索/分钟K线修复、10分钟出刊等待与脱敏错误、时报/日报/周报独立计划、决策卡事件视界与右键摘录、主投研AI显式附带所选事件分支。三计划新实例均关闭（时报6小时、日报09:00、周日22:00），事件视界附带默认关闭；升级保留已有设置。功能和数据边界见 [公开版说明](PUBLIC_LITE.md) 与 [报纸出刊](NEWSPAPER.md)。

Windows `20261230-115017` 包基于源码 `9b37658`。本次Docker镜像沿用该业务源码，并包含同轮同步到仓库的容器构建/初始化修复；原Windows包保持不变，不反写其源码清单。两种载荷的运行环境和容器入口不同。

已完成 WSL Ubuntu（Linux x64）下完整 `subscriptions` 镜像构建与隔离容器验证，覆盖页面/API、访问控制、默认计划、模拟出刊、Python 依赖、三家 CLI 版本启动及重启持久化；发行后另外验证了匿名拉取和新卷默认设置。真实订阅登录、真实模型调用、其他宿主及网络环境仍待验收。

每位部署者独立 Compose 项目、独立数据与登录，不是多人账户服务。需要 Linux x64 主机及 Docker Engine/Compose v2；WSL Ubuntu之外的Windows/macOS容器宿主仍待单独验证。不要求安装宿主 Node/Python。开发者首次自行构建需要访问官方基础镜像、Debian、npm 和 PyPI；普通用户只需拉取发布镜像。行情可用性另受部署网络影响。

自行构建仅供开发者及镜像维护者，步骤见[开发与高级使用](DEVELOPMENT.md#自行构建-docker-镜像)。仓库根目录的 `compose.yaml` 包含源码构建配置，普通用户应使用上面的镜像配置。

`access` 命令只在自己的终端显示私有访问链接；口令等于整个实例及已登录订阅的使用权，不截图公开、不进入日志或工单。默认地址 http://localhost:35931，仅宿主机可访问。首次进入默认自动出刊关闭（时报6小时、日报09:00、周报周日22:00）、行情增强关闭、AI未配置。访问设置页选择已登录的订阅；保存出刊模型会执行连接测试并消耗额度，开发模拟通过不代表真实调用验收。

API 出刊可使用 `core` 构建目标，在设置页填写 API Key 并测试保存。模型和密钥保存在 business 卷的 `newspaper/model.json`，权限为容器应用用户私有，以明文保存，API 只返回已保存状态。该文件排除在业务导出中，卷备份应按私密资料保护。也可在私有 `.env` 中设置原环境变量，例如 `DEEPSEEK_API_KEY`、`MIMO_API_KEY` 或自定义接入的 `BB_NEWSPAPER_API_KEY`，再执行 `docker compose -p bbtrading up -d app` 应用新环境。

三家官方 CLI 由 `subscriptions` 目标在构建时安装；候选版本在 .env 中固定。它们不在应用 Node 锁文件内，传递依赖仍由各包解析；不要称为逐字节可复现镜像。已在隔离容器中确认 Codex 0.180.0、Claude Code 2.1.318、CodeBuddy 2.161.0 可启动并返回版本；这不代表登录和真实调用通过。只需要 API 时，将 `BBTRADING_IMAGE_TARGET=core` 后构建；不在运行时偷偷安装 CLI。基础镜像使用明确版本标签，正式分发前还需记录实际 digest。

构建保留 Python 依赖与摘要校验，使用独立 BuildKit pip 缓存复用已下载内容。前端构建阶段包含 Vite 配置所需的后端共享模块及页面导入的许可文件。只读容器根目录与可写的三个状态卷分别检查权限。已有业务或登录数据缺失配置、已有配置缺失访问口令均明确停止，不自动回填默认值。

持久化使用 Compose 项目前缀下的 business/config/agents 三个命名卷。UID/GID 固定1000，不自动 chown 用户已有文件。新命名卷使用镜像预建目录权限；若改 bind mount，先由部署者准备可写目录，权限失败时明确停止。不要给多个实例复用这三个卷；第二实例使用不同 `-p`、宿主端口，镜像可复用。

启动不会打开浏览器、修改防火墙、注册系统服务或自动出刊。停止使用 `docker compose -p bbtrading stop`，继续使用 `start`；需要重建时 `up -d --build`。不要使用 `down -v`，它会删除业务和登录卷。

继续阅读：[AI 登录](DOCKER_AI_LOGIN.md)、[局域网与反代](DOCKER_NETWORK.md)、[维护恢复](DOCKER_MAINTENANCE.md)、[架构](DOCKER_ARCHITECTURE.md)。
