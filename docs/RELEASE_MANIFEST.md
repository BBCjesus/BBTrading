# 公开版 1.0.1 发行清单

正式发行：[v1.0.1](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.1)。本次修复股票代码、名称与拼音搜索的数据源兼容问题，并补充 Docker 访问方式及私有访问链接说明。

Windows 包和 Docker 修复层的业务源码来自 `069893963fc859aa71171ce3705cd50ce87e4814`；发行标签还包含下载地址、镜像摘要等发行元数据更新，不将这些后续文档提交反写为载荷来源。

## Windows 11 x64

- 程序包：[BBTrading-1.0.1-Windows-x64.zip](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.1/BBTrading-1.0.1-Windows-x64.zip)。
- 校验文件：[同名.zip.sha256](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.1/BBTrading-1.0.1-Windows-x64.zip.sha256)。
- 文件大小：176851248字节。
- SHA256：`a038a6edbd176715f435460422164883fa2eb86f912cf6d6a74a546085cd6761`。
- 来源与内容：以包内 `package-manifest.json` 为准，未包含未提交改动；复用 Node 24.14.1、Python 3.12.15 和原锁定依赖。

本次统一文件命名仅调整 ZIP 外部文件名，内容、大小、SHA256 及包内来源记录不变；已下载的原时间戳文件可直接改名。校验文件中的 ZIP 名称同步更新。

已核对载荷清单、独立目录解压启停、默认设置及实际股票搜索。其他设备、网络和真实模型使用依实际环境验证。安装见 [Windows说明](WINDOWS_PUBLIC_TEST.md)。

## Docker Linux amd64

- 镜像：`ghcr.io/bbcjesus/bbtrading:1.0.1`。
- 摘要：`sha256:c8020caf023e973d737b218d5cdbbfce011f96b0264d22290fd9c85577a372ff`。
- 配置：[v1.0.1 发行 Compose 原文件](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.1/compose.release-1.0.1.yaml)，保存为 `compose.yaml`。

`1.0.1` 与原日期标签 `1.0.1-20270101` 指向同一镜像摘要；原标签保留，已有实例无需因本次命名调整重新部署。

与 Windows 共用股票搜索修复。本版基于原镜像摘要 `sha256:ebbe64dcc85485004e1c9d4b7d404633f367c0a62a22316d3e6a36ec1a2a1331` 复用锁定运行时，更新搜索源码、版本元数据与前端构建产物，不升级依赖。

支持匿名拉取，已检查独立卷启停、默认设置、通过 HTTP 调用实际搜索及重启持久化；匿名拉取验证复用过已有层缓存，不代表其他网络完整下载速度。真实订阅登录与模型、其他宿主和远程代理仍需部署者验证。

## 历史发行

[v1.0.0](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.0) 的原 Windows 包和镜像保持不变；它们不包含本次搜索修复。

源码归档不含Windows便携运行环境。浏览器数据、实例业务、配置和登录状态不属于发行载荷，更新与备份见 [发布说明](DEPLOYMENT.md)。
