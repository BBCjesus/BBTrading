# BBTrading 脚本

日常正式启动使用 production/启动BBTrading.cmd；隔离测试使用 test-environment/启动测试.cmd。两者调用 start-instance.ps1 并明确传入实例根，不依赖终端当前目录。

start.ps1、start 与初始化/安装脚本用于开发及现有代码兼容；不得作为正式数据接管入口。安装脚本会写环境，需明确任务后使用。旧免安装包工具与其对应测试已归档到保护区；当前发布使用 release.py，没有自动上传工作流。
