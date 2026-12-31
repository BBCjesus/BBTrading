# Docker 自托管架构

Linux amd64的单用户独立Compose实例，使用非root UID/GID1000。单个服务包含生产Node Web入口、回环Node API、按需Python与官方订阅CLI，不新增数据库或多租户服务，运行不使用Vite开发服务器。

```mermaid
flowchart LR
  B[浏览器与站点存储] --> W[Web :8080 访问控制]
  W --> A[容器回环 API :8765]
  A --> Y[按需 Python 数据源]
  A --> C[官方 CLI 与受控产品工具]
  A --> D[business 卷]
  C --> L[agents 私有状态卷]
```

## 入口与访问

实现位于 `backend/src/container.ts`、`container_runtime.ts` 和 `container_web.ts`。启动先校验状态、配置和前端产物，再启动API并等待鉴权健康检查，最后开放Web。SIGTERM关闭Web并清理API及子进程，Compose init负责回收进程。

宿主只映射Web端口，API不对外映射。Web校验访问口令、来源及代理身份，移除外部凭据后注入内部API凭据；缺失静态资源不回退成HTML，隐藏路径与越界访问被拒绝。远程配置不放宽产品工具、程序路径或模型地址边界，见 [网络说明](DOCKER_NETWORK.md)。

## 状态与权限

| 容器目录 | 内容 |
| --- | --- |
| `/state/data` | 服务器业务、应用恢复前副本、业务目录内模型配置与计划 |
| `/state/config` | 实例配置、访问口令 |
| `/state/agents` | Codex、Claude、CodeBuddy各自的登录与配置 |

根文件系统只读，三个状态子卷可写，临时文件使用受限tmpfs。已有业务缺失实例配置、损坏配置或缺失访问口令时拒绝初始化，不自动生成空配置替换。UID/GID固定，绑定宿主目录时由部署者准备合适权限，不自动改变已有目录所有权。

三家CLI各用独立HOME/XDG目录，登录入口与实际调用共享可执行文件解析及环境白名单，不共享其他服务凭据。登录状态不进入应用业务导出；浏览器存储也不在容器卷里。

## 构建与发行

Node/Python和应用依赖按项目锁定资料准备。`docker/requirements-linux-x64.lock.txt`用于Linux/Python3.12依赖；构建进行依赖、导入和JS执行检查，第三方CLI使用固定直接版本，其传递依赖不等同于逐字节可复现。

构建上下文使用白名单，排除本地维护材料、宿主依赖、实例数据、凭据和测试生成物。前端在构建阶段生成，源码修改后须重建镜像。

普通安装使用 [发行 Compose](../docker/compose.release.yaml) 拉取固定标签与摘要；根目录Compose保留给 [源码构建](DEVELOPMENT.md#自行构建-docker-镜像)。发行范围和已验证平台见 [发行清单](RELEASE_MANIFEST.md)，登录见 [AI配置](DOCKER_AI_LOGIN.md)，卷保护与回退见 [维护说明](DOCKER_MAINTENANCE.md)。
