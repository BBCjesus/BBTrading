# Docker 维护与恢复

安装状态和支持边界见[快速入门](DOCKER_QUICKSTART.md)。普通用户使用[预构建镜像配置](../docker/compose.release.yaml)，无需在部署主机编译源码。保留原Compose文件、.env、镜像版本/摘要及实际CLI版本，不使用latest自动更新；新CLI版本应验证隔离参数和事件协议。运行时不自动安装依赖或修改宿主环境。Compose未设置自动重启策略，由部署者决定运行周期；未启动时自动出刊不会准时执行。

通过首次向导安装的实例，日常使用安装目录内 `bash manage.sh status|start|stop|logs|access`。该入口读取本目录保存的随机项目名；不要直接套用下文手动安装默认的 `-p bbtrading`。升级前记录安装目录内 `.bbtrading-project` 的项目名，在同一目录使用该名字替换示例中的 `bbtrading`，保留 `.env`、Compose配置及三个原卷。`install.sh` 只创建新安装，不用于已有实例的升级或修复。

日常查看：`docker compose -p bbtrading ps`、`docker compose -p bbtrading logs --tail=100 app`。健康检查验证内部API和Web访问门，不调用模型、不抓行情。日志轮换10MiB×3；错误不输出token。访问链接仅用专门access命令在私有终端查看。遇401检查访问cookie；域名403核对公开地址、Host和代理真实来源；CLI不可用先检查官方登录和版本，勿直接放宽工具限制或启用privileged。

升级前先在原浏览器导出完整JSON，再保护business/config/agents三个卷和私有.env。停止写入后分别归档，限制访问权限；卷不加密，agents与配置含凭据，不能公开上传。业务JSON不含模型凭据和出刊计划。仅做卷备份会漏掉浏览器IndexedDB/localStorage；多个浏览器分别导出。原保护副本和未完成恢复任务也保留在business卷，不自行清理。

升级流程：记录旧镜像版本与ID → 完成备份并验证可读 → 获取目标版本的配套镜像配置并核对差异 → 在原安装目录执行 `docker compose -p bbtrading pull` → 按本人的维护安排执行 `docker compose -p bbtrading up -d --no-build` → 检查健康、旧数据及页面来源 → 必要时试用。更新会重建应用容器并短暂中断访问，应保持原项目名、端口和三个卷，不重置模型、自动计划或首次提示。`down`通常保留卷，`down -v`删除卷，不能把后者用于普通升级。不同Compose项目不复用卷。开发者自行构建见[开发与高级使用](DEVELOPMENT.md#自行构建-docker-镜像)。

回退前判断新版是否改变数据格式：只换旧镜像不等于数据回滚。优先用新项目名、独立卷、独立端口恢复保护副本验证；确认后再按部署者授权恢复原实例。禁止把测试/空数据写回原卷。应用JSON导入替换范围、撤销与容量限制仍见[备份说明](BACKUP.md)。恢复密钥和订阅登录与业务恢复是两件事。

已完成 WSL Ubuntu 下的隔离容器启停和重启持久化验证，未执行真实升级或备份恢复；上述流程是维护约定，尚不构成异机恢复验收。
