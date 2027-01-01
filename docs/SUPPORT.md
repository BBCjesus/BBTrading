# 反馈与常见问题

问题与建议：[GitHub Issues](https://github.com/BBCjesus/BBTrading/issues)；邮箱：bbchaos@yeah.net。提交前查看 [更新记录](../CHANGELOG.md)、[发行清单](RELEASE_MANIFEST.md)和对应平台安装文档。

## 报告问题

建议使用虚构内容，提供：

```text
BBTrading版本或下载包名称：
安装方式：Windows便携包 / Docker镜像 / 源码开发
系统与架构：
浏览器与版本：
镜像标签或源码提交（适用时）：
复现步骤：
预期结果：
实际结果与错误提示：
是否每次出现：
```

不要公开提交API Key、Token、Cookie、私有访问链接、真实配置、CLI登录文件或完整业务备份。截图和日志先遮盖私人内容与机器身份。怀疑凭据暴露时先通过服务商处理失效或更换，不在公开工单粘贴原值。

## 常见问题

| 问题 | 处理方向 |
| --- | --- |
| 找不到Windows程序包 | 从 [Releases](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.1) 下载指定ZIP，Source code不是便携包 |
| 下载镜像失败 | 核对Linux amd64、网络与Docker访问GHCR能力；普通拉取无需GitHub Token，见 [Docker安装](DOCKER_QUICKSTART.md) |
| Docker已启动但其他设备打不开 | 默认只监听部署主机本机；另一台设备的localhost指向它自身，见 [网络说明](DOCKER_NETWORK.md) |
| 关闭网页后程序仍运行 | Windows使用停止入口，Docker停止对应Compose项目 |
| 换浏览器或端口后卡片不见 | 进入了新的站点存储；保留原环境，从原地址导出再导入，见 [备份说明](BACKUP.md) |
| AI不能使用或出刊失败 | 分别核对投研与出刊配置、官方登录、额度和安全错误类别；失败不保存新刊，已有刊物保留 |
| 行情或资讯缺失 | 核对页面来源、数据时间及当前网络；不保证所有市场/周期在所有网络可用 |
| 自动出刊没有执行 | 确认对应刊物开关、下次时间、程序运行及资料覆盖；停机或休眠不准时运行，见 [报纸说明](NEWSPAPER.md) |
| 更新后与源码截图不同 | 以实际下载包或镜像版本为准，开发分支修改不代表已经进入发行包 |

功能建议请说明实际场景、目前如何处理及期望结果。遇到数据恢复问题先保留原目录与提示，不反复覆盖或清空浏览器。
