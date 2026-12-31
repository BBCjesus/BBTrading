# Docker 自托管架构

单用户独立Compose实例，Linux amd64，固定非root UID/GID1000。一个服务包含生产Node Web入口、回环Node API、按需Python与订阅CLI；不增加数据库或多租户系统。前端预构建，运行不使用Vite开发/preview服务。

定向审查修复：前端构建阶段复制Vite配置所引用的backend/src；登录管理命令与执行命令共用可执行文件解析及订阅环境白名单，各家HOME/XDG独立；已有业务缺失配置或已有配置缺失访问口令时拒绝重新初始化；Web处理/api根路径查询及内部凭据文件读取失败，后者返回502而不泄露错误或退出服务。

本次只读查询官方PyPI/npm元数据，Python固定依赖在Linux/Python3.12标记下无版本约束冲突，均有兼容x64 wheel，三家固定CLI版本存在。新增/扩展容器5项、已有订阅4项定向回归通过，后端类型检查通过。这不证明基础镜像拉取、npm原生组件、真实登录或容器沙箱成功，仍禁止据此宣称可直接部署。

```mermaid
flowchart LR
  B[浏览器 IndexedDB/localStorage] --> P[用户自己的 HTTPS 反向代理或局域网入口]
  P --> W[Web :8080 访问口令与来源验证]
  W --> A[回环 API :8765 Bearer验证]
  A --> Y[Python 数据源]
  A --> C[官方订阅 CLI 受控产品工具]
  A --> D[business 卷]
  C --> L[agents 私有登录卷]
```

Web重用已有访问门，外部Origin校验后才改写成API接受的回环Origin；移除浏览器cookie、外部Authorization与转发头，注入内部API凭据。内部API端口不映射。域名固定公开Origin并检查精确代理来源。SPA回退只用于页面，不对缺失静态资源返回HTML，路径穿越与隐藏文件拒绝。备份上传代理采用流式传输，原API容量保护继续生效。

/state/data承载服务器业务与保护副本；/state/config保存实例配置和访问口令；/state/agents分别保存Codex、Claude、CodeBuddy状态。api.token与出刊计划沿用原数据相对路径，不做存储迁移。三个卷整体保护，不能因分类遗漏业务目录内的配置。浏览器存储不在卷中。首次只创建不存在的配置，已有损坏配置拒绝启动；后续读取不重置计划。默认自动关闭/6小时、增强关闭、AI未配置。

启动先校验状态/前端产物与配置，再启动API并等待鉴权健康检查，通过后开放Web。正常SIGTERM关闭Web、停止API进程组；CLI自身复用现有POSIX进程组清理，超时整组终止。Compose init处理进程回收，15秒停止宽限。真正Docker PID1、Landlock/沙箱与code-mode host在容器限制下的行为待验收，不能以模拟代替，也不预先放宽capabilities。

实现：backend/src/container.ts、container_runtime.ts、container_web.ts。自托管环境只额外开放出刊模型配置；远程分享原有锁定、程序路径修改限制、模型地址规则与公开版产品边界保留。保存模型会真实连接测试，模拟开发不执行该真实路径。

Node/Python基础版本与应用Node锁文件沿用。docker/requirements-linux-x64.lock.txt来自已验证Windows包的完整版本清单，已通过本次Linux x64镜像安装。mootdx声明py-mini-racer，AkShare声明mini-racer，两者重叠py_mini_racer模块；构建明确让现代实现最后安装并做pip check、导入与JS执行检查。历史研究锁不改，ARM64不宣称支持。

既有验收：后端类型检查、Compose YAML结构检查；新增Web/状态/订阅环境、已有模型目录及出刊计划共11项定向测试通过。已有CLI模拟回归中三家认证和调用路径通过；Windows沙盒内两项进程树清理失败，沙盒外定向复验2项通过，不修改原CLI运行逻辑。本次补充WSL Ubuntu下完整镜像构建、隔离容器启停、模拟出刊、CLI版本启动及重启持久化验证；容器初始化修复后6项容器测试与后端类型检查通过。没有宣称全量历史测试通过。尚缺真实登录续期、反代、真实模型与异机恢复。许可见根目录四份许可及docker/README-runtime.md；个人构建不等于已获准再分发含第三方CLI的镜像。

本次提交前核对官方npm的Codex0.180.0元数据可用，两条Docker候选均固定此版本，与bb受控Code Mode最低版本一致。不以元数据存在代替Linux构建、登录或沙箱验收。

公开版Docker与Windows公开版共用业务源码。bb候选仍在独立功能分支，端口、Compose项目和卷独立。本次公开版容器修复随部署文档同步，`1.0.0-20261231`镜像已发布至GHCR；匿名拉取与独立新卷启动通过，真实订阅仍待验收。普通用户使用 `docker/compose.release.yaml` 拉取固定摘要，根目录 `compose.yaml` 保留给源码构建。
