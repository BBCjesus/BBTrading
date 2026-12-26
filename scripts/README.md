# BBTrading 脚本

日常正式启动使用 production/启动BBTrading.cmd；隔离测试使用 test-environment/启动测试.cmd。两者调用 start-instance.ps1 并明确传入实例根，不依赖终端当前目录。

start.ps1、start 与初始化/安装脚本用于开发及现有代码兼容；不得作为正式数据接管入口。安装脚本会写环境，需明确任务后使用。旧免安装包工具已从当前工程退役移除；当前发布使用 release.py，没有自动上传工作流。

## 公开版 Win11 测试包

`package-public-windows.py` 只在当前工作树 `.local/packages` 生成本地 ZIP，不发布、上传或访问正式数据。显式传入已验证的 Node 可执行文件及对应官方许可证、匹配的 Python 基础目录和 site-packages，沿用已安装版本，不安装或升级依赖。

源码按白名单采集，前端仅携带当前构建和预览所需配置；不携带开发 README/AGENTS、Git 历史、实例配置、业务数据、浏览器记录或登录信息。Python 通过包内 `_pth` 隔离系统和用户 site；依赖自带许可随包保留。生成 ZIP、SHA256 和文件摘要清单后，须从新目录解压验证包内运行环境、启动、代理和停止流程。用户使用说明见 [Win11 公开版测试包](../docs/WINDOWS_PUBLIC_TEST.md)。
