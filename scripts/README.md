# BBTrading 脚本

普通用户使用发行包内的启动/停止入口或 [Docker安装](../docs/DOCKER_QUICKSTART.md)，无需运行源码初始化脚本。

## 开发与打包

- `start-public-lite.ps1`：绑定脚本所在源码树的隔离试用入口，显式选择解释器、数据目录与端口，见 [源码试用](../docs/PUBLIC_LITE.md#本机隔离试用)。
- `package-public-windows.py`：按白名单在 `.local/packages` 生成Windows ZIP、SHA256与清单。需显式提供匹配Node/Python、依赖与许可，不安装或升级环境，不自动上传。
- `release.py`、`start-instance.ps1`：通用实例载荷管理工具，仅在明确目标路径、配置、恢复保护与停机安排后使用，不是普通用户的一键安装或恢复入口。
- 其他初始化、安装和开发脚本可能写入环境，先阅读用途和参数，不将默认路径当成已有实例。

打包不包含Git历史、本地维护材料、实例配置、业务数据、浏览器记录或登录信息。前端使用已构建产物，Python通过包内路径配置隔离外部环境。生成后从新目录解压检查，测试生成物不回收至原ZIP。发行边界见 [发布说明](../docs/DEPLOYMENT.md)。
