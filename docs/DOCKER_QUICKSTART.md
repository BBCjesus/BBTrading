# Docker 镜像安装

## 支持范围

需要 Linux x64（amd64）、Docker Engine、Compose v2或以上及可访问GitHub/GHCR的网络。已发布完整镜像 `ghcr.io/bbcjesus/bbtrading:1.0.0-20261231`，支持匿名拉取，无需GitHub账号或Token。宿主无需Node.js、Python或源码构建。

固定摘要为 `sha256:ebbe64dcc85485004e1c9d4b7d404633f367c0a62a22316d3e6a36ec1a2a1331`，发行配置同时锁定标签与摘要。ARM架构不在当前支持范围，更多载荷信息见 [发行清单](RELEASE_MANIFEST.md)。

## 安装与启动

1. 建立新的独立安装目录，下载 [发行版 Compose 配置](https://raw.githubusercontent.com/BBCjesus/BBTrading/v1.0.0/docker/compose.release.yaml)，保存为 `compose.yaml`。不要将GitHub网页另存成HTML；文件应以 `services:` 配置开头（注释除外）。
2. 在该目录执行：

   ```sh
   docker compose -p bbtrading pull
   docker compose -p bbtrading up -d --no-build
   docker compose -p bbtrading ps
   ```

3. 等待状态为 `healthy`，取得私有访问链接：

   ```sh
   docker compose -p bbtrading exec app node backend/src/container.ts access
   ```

4. 在部署主机浏览器打开终端显示的完整链接。首次AI未配置、增强与三套自动出刊均关闭，在设置页按需配置模型或通过 [官方CLI流程登录](DOCKER_AI_LOGIN.md)。

默认只监听宿主 `127.0.0.1:35931`。在另一台电脑打开localhost不会连接部署主机；局域网与域名配置见 [网络说明](DOCKER_NETWORK.md)。私有访问链接具有实例使用权，不截图公开。

端口冲突时，在自己的安装目录 `.env` 设置例如 `BBTRADING_PORT=45931` 后重新应用配置，不停止其他实例。第二实例须另用项目名、端口和三个独立卷。下载镜像与访问行情/AI是不同连接，不能保证所有网络均可直连。

## 日常启停

```sh
docker compose -p bbtrading stop
docker compose -p bbtrading start
docker compose -p bbtrading ps
```

保持Docker和宿主运行，程序关闭或休眠时自动计划不能准时执行。不默认注册宿主服务、修改防火墙或自动启用计划。WSL部署还需保持WSL运行。

## 数据与更新

使用 business/config/agents 三个命名卷，分别保存业务、实例配置及官方CLI登录。浏览器中的卡片与对话另存于站点存储；备份必须同时考虑两处。不要执行 `docker compose down -v`，该命令会删除卷。

更新时保留项目名、端口和原卷，使用目标版本配套配置后执行 `pull` 与 `up -d --no-build`。应用导出不含模型密钥、登录和计划，私有配置须另行保护。详细流程见 [维护与恢复](DOCKER_MAINTENANCE.md)。

## AI 与开发

已发布完整镜像包含订阅CLI，也支持页面配置API；Windows登录状态不会自动带入容器。出刊API密钥保存在业务卷的 `newspaper/model.json`，采用应用用户私有权限、以明文保存，不随业务JSON导出。真实订阅登录、模型和远程访问仍需在部署者的设备验证。

源码构建仅供开发者，见 [自行构建镜像](DEVELOPMENT.md#自行构建-docker-镜像)。根目录 `compose.yaml` 是构建入口，普通用户使用本页的发行配置；修改构建目标变量不会改变已经下载的发行镜像。
