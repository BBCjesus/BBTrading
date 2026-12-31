# 公开版 1.0.0 发行清单

正式发行：[v1.0.0](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.0)。源码标签指向 `60172768a85dabd2aee6f75da8d91a4b2640d549`；后续文档修改不代表已重新构建下列载荷。

## Windows 11 x64

- 程序包：[BBTrading-public-win11-x64-20261230-115017.zip](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.0/BBTrading-public-win11-x64-20261230-115017.zip)。
- 校验文件：[同名.zip.sha256](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.0/BBTrading-public-win11-x64-20261230-115017.zip.sha256)。
- 文件大小：176852430字节。
- SHA256：`b37bbe9687e261a23f2dd9a902199b327588142ce2b190ec1275ed2768bbbefa`。
- 原包来源：`9b37658533c422d4ff4786b4f7be4ce925f8396e`，以包内 `package-manifest.json` 为准，不将后续源码或文档提交反写成原包来源。

已核对载荷清单、独立目录解压启停、默认设置及匿名完整下载摘要。其他设备、网络和真实模型使用依实际环境验证。安装见 [Windows说明](WINDOWS_PUBLIC_TEST.md)。

## Docker Linux amd64

- 镜像：`ghcr.io/bbcjesus/bbtrading:1.0.0-20261231`。
- 摘要：`sha256:ebbe64dcc85485004e1c9d4b7d404633f367c0a62a22316d3e6a36ec1a2a1331`。
- 配置：[v1.0.0 发行 Compose 原文件](https://raw.githubusercontent.com/BBCjesus/BBTrading/v1.0.0/docker/compose.release.yaml)，保存为 `compose.yaml`。

与Windows共用公开版业务源码，另包含容器入口与构建/初始化修复。支持匿名拉取，已检查WSL Ubuntu/Linux x64下构建、独立卷启停、默认设置、模拟出刊及重启持久化；匿名拉取验证复用过已有层缓存，不代表其他网络完整下载速度。真实订阅登录与模型、其他宿主和远程代理仍需部署者验证。

源码归档不含Windows便携运行环境。浏览器数据、实例业务、配置和登录状态不属于发行载荷，更新与备份见 [发布说明](DEPLOYMENT.md)。
