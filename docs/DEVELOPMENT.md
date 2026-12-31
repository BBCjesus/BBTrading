# 开发与高级使用

## 选择开发环境

开发工作都需要修改项目源码，可以在宿主机运行，也可以使用 Docker 提供运行环境。代码编辑器可以位于宿主机，构建与执行放在容器中。

| 方式 | 环境与修改流程 | 适合的场景 |
| --- | --- | --- |
| 本地源码运行 | 自行准备 Node.js、Python 和匹配依赖，修改源码后按需重启服务或重新构建前端 | 频繁修改页面、调试程序 |
| 使用现有 Docker 方案开发 | 在源码目录修改代码，再重新构建镜像并重建独立测试容器 | 检查 Linux 依赖、打包与部署行为 |

当前 Dockerfile 在镜像构建阶段复制源码并生成前端产物，Compose 只挂载业务、配置和登录状态卷。因此编辑宿主机源码后，需要重新构建镜像才能让容器使用新代码。已完成 WSL Ubuntu 下的隔离容器验证，真实订阅登录与模型调用仍待验收，具体步骤见 [Docker 安装](DOCKER_QUICKSTART.md)。

## 本地源码运行

需要 Node.js 22.18 或以上、Python 及匹配依赖，Node 依赖按前后端各自的 `package-lock.json` 准备。Windows 隔离启动入口为 `scripts/start-public-lite.ps1`，须显式指定已有 Python 解释器，前端读取 `frontend/dist`。源码启动前先构建前端，具体依赖边界和启动方式见 [公开版隔离试用](PUBLIC_LITE.md#本机隔离试用)。

开发与部署都应使用独立配置和测试数据。共享相同业务源码，可以让修改分别通过 Windows 与 Docker 验证。以下保留本机工程的既有维护约定。

## 自行构建 Docker 镜像

本节供开发者及镜像维护者使用。普通用户使用已发布的GHCR镜像，下载地址和运行入口见[首页 Docker 安装](../README.md#docker-安装)。

取得仓库访问权限后，在 Linux x64 主机安装 Docker Engine、Compose 和 Git，然后执行以下命令。

```sh
git clone https://github.com/BBCjesus/BBTrading.git
cd BBTrading
cp docker/.env.example .env
docker compose -p bbtrading build
docker compose -p bbtrading up -d
docker compose -p bbtrading ps
docker compose -p bbtrading exec app node backend/src/container.ts access
```

构建需要访问 Docker Hub、Debian、npm 和 PyPI。代码和依赖由 Dockerfile 打包进镜像，修改源码后须重新构建。最后一条命令在本人终端显示私有访问链接，默认仅供宿主机访问。订阅工具登录、持久化和部署细节见 [Docker 安装](DOCKER_QUICKSTART.md)。

## 本机开发与验证约定

源码按独立工作树维护，当前公开版仅在 `H:/Engineering/BBTrading/public-worktree` 修改和验证。下文旧实例历史不作为本工作树的启动依据，公开版隔离试用见 [PUBLIC_LITE](PUBLIC_LITE.md)。

```powershell
Set-Location H:\Engineering\BBTrading\public-worktree
npm.cmd run typecheck --prefix frontend
npm.cmd run typecheck --prefix backend
npm.cmd run build --prefix frontend
node --test --test-concurrency=1 backend/test/productConfig.test.ts backend/test/instance_paths.test.ts backend/test/startup_health.test.ts backend/test/update_check.test.ts
```

依赖沿用现有 package-lock 和已安装包，不自动 npm update 或 pip upgrade。运行 Python 检查用 test-environment/.venv/Scripts/python.exe，不依赖旧目录解释器。新增环境的重建清单保存在工程 reports 下；依赖变动需要更新项目锁定资料。

test-environment/启动测试.cmd 使用独立虚构数据与端口，关闭调度，不调用真实 AI。前端修改需要重新构建才能进入正式载荷。一般功能只运行相关测试；工程改名覆盖类型、构建、配置解析、启动、路径与浏览器备份契约。

新增功能先在独立功能分支开发，经必要检查后，保留独立测试环境供用户试用。测试使用独立配置、虚构数据及 15931/18766 端口，不接正式数据；自动测试或临时页面验证不能代替用户试用。用户确认后再提交、合并到本地 main，并按受控发布流程更新正式环境。不要在用户试用确认前发布新功能。

原源码 18 个未提交路径已包含在本次候选来源中；本次没有把它们当作旧稳定版本丢弃。迁移前源码、Git 历史和历史文档留在 protected-backups/before-20261128 中，不复制进新的日常文档。

当前保留范围为行情、资讯、投研与 AI；从真实浏览器入口不可达的旧 UI 及其专属测试已退役。共享数据源、计算与后端研究能力仍保留。

## Git 日常维护

main 保存稳定源码。新增功能使用独立功能分支，不预建无用分支；用户试用确认后将功能提交合并到本地 main。提交前查看 git status、git diff，只暂存本次明确的文件，然后检查 git diff --cached 和 git diff --cached --check。

不要自动 git add .、强推、重写已有历史或复制其他项目的 .git。Git 操作仅在当前聊天绑定的工作树内进行；production/app 是发布载荷，不能当作第二个源码仓库。

远端仓库和推送范围明确后才上传。真实数据、用户配置、令牌、浏览器资料、环境、日志和备份不进入 Git。发布仍走 docs/DEPLOYMENT.md 的受控流程，push 不会自动部署或迁移数据。
