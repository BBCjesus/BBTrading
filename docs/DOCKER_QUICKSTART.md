# Docker 自托管安装

Docker与Windows公开版使用本仓库同一份业务源码，不维护另一套功能副本。当前同步行情搜索/分钟K线修复、10分钟出刊等待与脱敏错误、时报/日报/周报独立计划、决策卡事件视界与右键摘录、主投研AI显式附带所选事件分支。三计划新实例均关闭（时报6小时、日报09:00、周日22:00），事件视界附带默认关闭；升级保留已有设置。功能和数据边界见 [公开版说明](PUBLIC_LITE.md) 与 [报纸出刊](NEWSPAPER.md)。

Windows `20261229-165742`包生成时仍标记包含未提交源码，基线为fd2ca65；本轮核对其294项现有应用源码/前端产物与当前工作树摘要一致。后续Git提交不会反写旧ZIP清单，旧包的基线记录继续如实保留。Docker从对应提交构建即可获取相同业务功能，但当前仍未构建或运行容器，不能宣称已交付可运行镜像。

状态：Linux x64 候选实现；当前只有本机模拟和定向测试证据，尚未构建镜像或运行容器，不能称为已验收安装包。镜像不在远端仓库，以下命令用于后续获准的本地构建和试用。

每位部署者独立 Compose 项目、独立数据与登录，不是多人账户服务。需要 Linux x64 主机及 Docker Engine/Compose v2；Windows/macOS 上的 Linux 容器宿主仍待单独验证。不要求安装宿主 Node/Python。首次构建需要访问官方基础镜像、Debian、npm 和 PyPI；行情可用性另受部署网络影响。

在取得源码的目录执行（仓库当前访问权限不因本文改变）：

```sh
cp docker/.env.example .env
docker compose -p bbtrading build
docker compose -p bbtrading up -d
docker compose -p bbtrading ps
docker compose -p bbtrading exec app node backend/src/container.ts access
```

最后一条只在自己的终端显示私有访问链接；口令等于整个实例及已登录订阅的使用权，不截图公开、不进入日志或工单。默认地址 http://localhost:35931，仅宿主机可访问。首次进入默认自动出刊关闭/6小时、行情增强关闭、AI未配置。访问设置页选择已登录的订阅；保存出刊模型会执行连接测试并消耗额度，开发模拟通过不代表真实调用验收。

API 出刊可使用 `core` 构建目标，在设置页填写 API Key 并测试保存。模型和密钥保存在 business 卷的 `newspaper/model.json`，权限为容器应用用户私有，以明文保存，API 只返回已保存状态。该文件排除在业务导出中，卷备份应按私密资料保护。也可在私有 `.env` 中设置原环境变量，例如 `DEEPSEEK_API_KEY`、`MIMO_API_KEY` 或自定义接入的 `BB_NEWSPAPER_API_KEY`，再执行 `docker compose -p bbtrading up -d app` 应用新环境。

三家官方 CLI 由 `subscriptions` 目标在构建时安装；候选版本在 .env 中固定。它们不在应用 Node 锁文件内，传递依赖仍由各包解析；不要称为逐字节可复现镜像。版本存在性、隔离参数与 Linux 二进制可用性均待首次构建确认。只需要 API 时，将 `BBTRADING_IMAGE_TARGET=core` 后构建；不在运行时偷偷安装 CLI。基础镜像使用明确版本标签，正式分发前还需记录实际 digest。

补充：本轮已通过官方npm/PyPI元数据核对固定版本存在性、Python依赖约束及Linux x64 wheel；上文Linux二进制与隔离参数仍待实际构建/容器验收。前端构建阶段包含Vite配置所需的后端共享模块。已有业务或登录数据缺失配置、已有配置缺失访问口令均明确停止，不自动回填默认值。

持久化使用 Compose 项目前缀下的 business/config/agents 三个命名卷。UID/GID 固定1000，不自动 chown 用户已有文件。新命名卷使用镜像预建目录权限；若改 bind mount，先由部署者准备可写目录，权限失败时明确停止。不要给多个实例复用这三个卷；第二实例使用不同 `-p`、宿主端口，镜像可复用。

启动不会打开浏览器、修改防火墙、注册系统服务或自动出刊。停止使用 `docker compose -p bbtrading stop`，继续使用 `start`；需要重建时 `up -d --build`。不要使用 `down -v`，它会删除业务和登录卷。

继续阅读：[AI 登录](DOCKER_AI_LOGIN.md)、[局域网与反代](DOCKER_NETWORK.md)、[维护恢复](DOCKER_MAINTENANCE.md)、[架构](DOCKER_ARCHITECTURE.md)。
