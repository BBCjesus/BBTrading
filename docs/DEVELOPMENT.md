# 开发与高级使用

## 环境与源码运行

需要 Node.js 22.18或以上、Python 3.12及匹配依赖。Node 依赖使用前后端各自的 `package-lock.json`，修改依赖时更新相应锁定资料，不用自动升级掩盖环境问题。

Windows 源码启动使用 `scripts/start-public-lite.ps1`，显式传入已准备好的 Python 解释器，读取 `frontend/dist` 和源码树内独立试用目录。完整命令见 [公开版隔离试用](PUBLIC_LITE.md#本机隔离试用)。普通用户使用预构建 [Windows 包](WINDOWS_PUBLIC_TEST.md) 或 [Docker 镜像](DOCKER_QUICKSTART.md)。

## 自行构建 Docker 镜像

在 Linux x64 主机准备 Docker Engine、Compose v2与Git：

```sh
git clone https://github.com/BBCjesus/BBTrading.git
cd BBTrading
cp docker/.env.example .env
docker compose -p bbtrading-dev build
docker compose -p bbtrading-dev up -d
docker compose -p bbtrading-dev ps
docker compose -p bbtrading-dev exec app node backend/src/container.ts access
```

使用独立项目名、端口和虚构数据，与已有安装分开。构建需要访问基础镜像、Debian、npm和PyPI。Dockerfile在构建时复制源码与前端产物，运行配置只挂载状态卷；修改宿主源码后须重新构建镜像与重建测试容器。

根目录 `compose.yaml` 为源码构建入口，普通部署使用 `docker/compose.release.yaml`。按需设置 `BBTRADING_IMAGE_TARGET=core` 可自行构建仅API模式；已发布完整镜像不因修改这个变量而自动变成另一种镜像。登录与持久化见 [Docker 安装](DOCKER_QUICKSTART.md)。

## 修改与验证

首次安装向导位于根目录 `install.sh`，安装后的管理入口为 `docker/manage.sh`，复用发行Compose且不构建镜像。修改这些脚本时可运行 `python -B -m unittest discover -s scripts/tests -p test_docker_install.py -v`；测试仅使用虚构目录和模拟Docker/IP/端口命令，不拉镜像、不操作真实实例。测试需要Bash，Windows可通过环境变量 `BBTRADING_TEST_BASH` 指定已有Git Bash解释器。

Compose项目名隔离和启动参数参照官方 [项目名说明](https://docs.docker.com/compose/how-tos/project-name/) 与 [compose up](https://docs.docker.com/reference/cli/docker/compose/up/)。安装及管理命令显式使用记录的项目名，不依赖当前目录名或终端继承的Compose项目名。

先读入口、相关代码和现有测试。只修改服务于任务的内容，保留存储格式、IndexedDB名称与旧字段兼容，不顺手重构或更新依赖。

在当前工作区运行与改动直接相关的类型检查、定向测试和构建，命令见 [常用命令](COMMANDS.md)。Bug先复现失败路径，再修复并复验；模拟模型、模拟时间和虚构业务用于开发检查，不把它们说成真实订阅或异机验收。

测试显式绑定当前源码、独立配置、数据、构建产物和端口。不要使用已有实例、私人记录或真实模型完成自动回归；不要按进程名批量关闭Node/Python。

## Git 与发布

`main` 为稳定公开版入口。提交前审查状态与差异，只暂存相关文件；不自动合并其他工作区、不重置未提交成果、不强推或重写历史。推送源码不会更新已安装程序或迁移用户数据。

发行遵循 [发布说明](DEPLOYMENT.md)，保留匹配源码、清单和载荷摘要。真实配置、凭据、浏览器业务、运行环境、日志、备份和本地维护过程不进入Git。维护者个人上下文读取根目录 [协作约定](../AGENTS.md) 指定的本地入口，不写进公开文档。
