# BBTrading 公开版

把行情、自选、资讯和 AI 投研放在一起的个人研究工作台。

[项目介绍](#项目介绍) · [主要功能](#主要功能) · [快速开始](#快速开始) · [项目架构](#项目架构) · [数据与使用边界](#数据与使用边界) · [更新与下载](#更新与下载) · [许可与联系](#许可与联系)

## 项目介绍

BBTrading 公开版面向希望自己整理市场资料、记录研究判断的个人用户。你可以查看行情和资讯，用决策卡记录分析过程，把新闻摘录整理进事件视界，再通过自己接入的 AI 查询资料、讨论问题或生成财经报纸。

提供 Windows 11 x64 便携包与 Linux x64 Docker 部署两种使用方式，均通过浏览器访问。数据保存在部署设备和当前浏览器中，模型由用户自行选择并配置。两种方式的下载状态见[快速开始](#快速开始)。

## 主要功能

| 功能 | 可以做什么 |
| --- | --- |
| 行情与图表 | 查看 A 股、亚太、美股指数及商品宏观行情，按标的支持的周期查看 K 线和走势 |
| 自选与分组 | 搜索代码、名称或拼音添加标的，用分组整理关注列表 |
| 资讯与公告 | 查看财经快讯、宏观日历和 A 股自选公告，跳转原文核对来源 |
| 时报、日报与周报 | 按所选时段生成报纸，分别设置自动计划，查看往期和引用来源 |
| 决策卡与事件视界 | 记录研究、笔记和图片，用分支整理资料，将页面选中文字右键加入主题 |
| 投研 AI | 通过自己配置的模型 API 或本机订阅 CLI 查询资料、研究分析和历史复盘，可明确选择附带当前决策卡资料 |
| 数据导入导出 | 导出浏览器与本机业务数据，支持导入及撤销上次导入，方便备份和换设备 |

美股个股和币安合约行情入口属于默认关闭的增强功能，可按需开启。行情周期、来源和延迟以页面提示为准。更多操作见[使用帮助](docs/PUBLIC_USER_GUIDE.md)。

## 快速开始

### 环境与使用方式

| 方式 | 环境要求 | 当前状态与说明 |
| --- | --- | --- |
| Windows 便携包 | Windows 11 x64、浏览器；包内自带 Node.js 和 Python | [下载 1.0.0 发行包](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.0/BBTrading-public-win11-x64-20261230-115017.zip)，已完成本机解压启停验证 |
| Docker 部署 | Linux x64、Docker Engine 和 Compose v2 或以上；安装向导另需 Bash 和 Git | GHCR 公开镜像支持匿名拉取；可用向导首次安装，也可手动配置。见 [Docker 安装](#docker-安装) |

行情、资讯获取和在线 AI 调用需要网络。模型 API 或订阅 CLI 的账号、密钥及费用由用户自行管理。

### Windows 解压与启动

下载 [Windows 程序包](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.0/BBTrading-public-win11-x64-20261230-115017.zip)与 [SHA256 校验文件](https://github.com/BBCjesus/BBTrading/releases/download/v1.0.0/BBTrading-public-win11-x64-20261230-115017.zip.sha256)，发行说明见 [v1.0.0](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.0)。取得完整程序包后，按以下步骤使用。

1. 确认下载的是 **BBTrading-public-win11-x64-日期时间.zip** 程序包，内含 `runtime`、`scripts` 和启动文件。GitHub 的 **Code → Download ZIP** 或 **Source code** 归档仅包含源码，需要另行准备运行环境和构建产物。
2. 右键 ZIP，选择“全部解压缩”，放到一个新的可写目录。进入解压后的程序文件夹，双击 **启动公开版.cmd**。
3. 等待启动提示完成，浏览器会自动打开。也可访问 <http://127.0.0.1:35931>，使用期间保持启动窗口打开。
4. 首次进入可先查看行情、添加自选，或进入“投研”新建决策卡。完整操作说明在“设置 → 帮助”。
5. 需要使用 AI 时，进入“设置 → AI 设置”，分别配置投研 AI 和出刊 AI。模型连接测试及实际调用可能消耗额度。
6. 使用结束后，在本次运行的程序目录双击 **停止公开版.cmd**。切换到新包前，先停止旧包，避免端口占用。

首次使用时 AI 尚未配置，三套自动出刊计划及行情增强均关闭。出刊需要所选时段内已有可用资讯；手动选择历史日期只筛选已取得的资料。需要自动出刊时，在对应刊物中明确开启计划，程序运行期间才会执行。

详细安装、数据位置与更新注意事项见 [Windows 使用说明](docs/WINDOWS_PUBLIC_TEST.md)，出刊范围和自动计划见[报纸说明](docs/NEWSPAPER.md)。

### Docker 安装

Docker 版面向 Linux x64 主机，普通用户拉取预构建镜像即可启动。已完成 WSL Ubuntu 下的镜像构建、隔离容器启停和模拟出刊验证；真实订阅登录与真实模型调用仍待验收。

公开镜像 `ghcr.io/bbcjesus/bbtrading:1.0.0-20261231` 已发布，支持匿名拉取，无需 GitHub Token 或登录 GHCR。

安装前需准备 Docker Engine、Compose v2 或以上，确认 `docker version` 和 `docker compose version` 可运行。宿主机无需另装 Node.js 或 Python。部署主机需要能访问镜像下载地址，使用行情、资讯与 AI 时还需访问各自的数据或模型服务。

推荐首次安装使用向导，先按使用场景选择访问方式：

| 向导选项 | 地址示例 | 适用场景 | 需要准备 |
| --- | --- | --- | --- |
| **1. 仅部署主机（默认）** | `http://127.0.0.1:35931` | 在部署主机上使用；也可通过 SSH 隧道从自己的电脑访问，例如临时测试云服务器 | 本机浏览器；远程访问需已有 SSH 连接能力 |
| **2. 可信局域网 HTTP** | `http://192.168.1.20:35931` | 家里电脑、手机访问同一可信局域网中的 NAS 或服务器 | 部署主机实际的私有 IPv4 和可用端口；无需域名或证书 |
| **3. 域名与已有 HTTPS 反向代理** | `https://trading.example.com` | 通过固定域名访问，包括公网使用 | 域名、位于部署主机的 HTTPS 反向代理、证书及容器实际看到的精确代理 IPv4 |

`127.0.0.1` 指当前设备自身：在自己电脑的浏览器中打开它，不会直接连接远程服务器。方式 `1` 的远程访问需先建立 SSH 隧道；方式 `2` 使用 HTTP，仅用于可信局域网，不能填写公网 IP。需要公网直接访问时选择方式 `3`；向导不会替你配置域名、证书、反向代理或防火墙。详细配置见[网络与反向代理](docs/DOCKER_NETWORK.md)。

在 Linux Bash 中执行：

```sh
git clone https://github.com/BBCjesus/BBTrading.git
cd BBTrading
bash install.sh
```

按提示选择新的安装目录、访问方式和端口，输入 `yes` 后拉取固定摘要镜像并启动。方括号内的默认值可直接回车采用：安装目录为 `~/bbtrading`，访问方式为 `1`，端口为 `35931`。方式 `2` 另需填写局域网 IPv4，方式 `3` 另需填写域名和可信代理 IPv4。向导不安装 Docker，不覆盖已有目录。

安装成功后程序已经启动，并显示私有访问链接。**私有访问链接是这个实例的进入凭证**：公开版无需注册账号，程序通过链接中的 `access` 参数验证访问权限；拿到链接的人可以使用实例及已配置的 AI，请勿公开分享。

首次打开：

1. 复制终端显示的**完整链接**，包括 `?access=…` 部分，在浏览器中打开。只打开 IP 或域名首页时，可能会看到“需要访问链接”。
2. 方式 `1` 在部署主机的浏览器中打开；远程使用时，先建立到该主机端口的 SSH 隧道并保持连接，再在自己电脑的浏览器打开完整链接。方式 `2` 或 `3` 在能访问相应局域网地址或域名的设备上打开。
3. 验证通过后，浏览器会保存访问 Cookie，地址栏会去掉 `access` 参数。凭证仍有效时可直接打开首页；换浏览器、清除 Cookie 或凭证失效后，需再次使用有效的完整链接。

需要重新查看链接时，在部署主机执行（自选安装目录时替换路径）：

```sh
bash ~/bbtrading/manage.sh access
```

之后使用安装目录中的管理入口：

```sh
bash ~/bbtrading/manage.sh status
bash ~/bbtrading/manage.sh stop
bash ~/bbtrading/manage.sh start
```

自选安装目录时替换上述路径。安装配置与 Compose 文件保存在该目录；业务、配置和登录状态仍保存在独立 Docker 命名卷，浏览器记录需另外导出。详细操作与失败处理见 [Docker 安装](docs/DOCKER_QUICKSTART.md)。

不使用向导时，也可手动安装：

1. 建立独立安装目录，将[镜像部署配置原文件](https://raw.githubusercontent.com/BBCjesus/BBTrading/v1.0.0/docker/compose.release.yaml)保存为该目录内的 `compose.yaml`。此方式无需下载整份源码，勿将 GitHub 网页另存为 HTML。
2. 在该目录的终端执行：

   ```sh
   docker compose -p bbtrading pull
   docker compose -p bbtrading up -d --no-build
   docker compose -p bbtrading ps
   ```

3. 等待状态显示 `healthy`，再取得私有访问链接：

   ```sh
   docker compose -p bbtrading exec app node backend/src/container.ts access
   ```

4. 按上面的首次打开步骤，在浏览器中打开包含 `?access=…` 的完整链接；默认方式的远程访问需先建立 SSH 隧道。进入“设置 → AI 设置”分别配置投研和出刊。首次进入 AI 未配置，三套自动出刊计划均关闭。
5. 停止使用 `docker compose -p bbtrading stop`，下次继续使用 `docker compose -p bbtrading start`。

配套配置使用固定版本并锁定镜像摘要。宿主机不需要下载 npm、PyPI 依赖或编译程序；仓库根目录的 `compose.yaml` 属于开发者构建入口，普通部署请使用上面链接的镜像配置。更多操作见 [Docker 安装](docs/DOCKER_QUICKSTART.md)。

使用时请注意：

- **网络可达性。** 拉取镜像需要能访问发布仓库；没有代理的网络能否下载取决于当地与仓库的连通情况，不能保证所有网络均可直连。镜像下载和程序访问行情、资讯、AI 是不同连接，拉取成功不代表所有服务都可用。
- **访问地址。** 默认只监听部署主机的 `127.0.0.1:35931`。在另一台电脑上打开 `localhost` 会访问那台电脑自身；远程访问应按[网络配置](docs/DOCKER_NETWORK.md)设置。私有访问链接可使用整个实例及已登录订阅，请勿公开分享。
- **数据与更新。** 使用独立业务、配置和登录状态卷；更新镜像应保留原卷。不要执行 `docker compose down -v`，该命令会删除数据卷。浏览器中的决策卡和对话还需通过应用导出备份，详见[维护与恢复](docs/DOCKER_MAINTENANCE.md)。
- **AI 与自动出刊。** 用户自行配置 API 或在容器内完成受支持的订阅登录；Windows 的登录状态不会自动带入 Docker。默认不启用自动出刊，配置及连接测试可能消耗模型额度。
- **WSL 试用。** 需要保持 WSL 与 Docker 运行；WSL 退出、主机休眠或关机会中断访问和出刊计划。其他 Linux 主机、ARM 设备及真实订阅登录不因本次本机试用而视为已验收。

自行构建镜像的开发者可查看[开发与高级使用](docs/DEVELOPMENT.md#自行构建-docker-镜像)和 [Docker 构建说明](docs/DOCKER_QUICKSTART.md)。

## 项目架构

前端采用 **React、TypeScript、Vite、Tailwind CSS 和 ECharts**，后端采用 **Node.js 与 TypeScript**，通过按需启动的 Python 子进程取数和计算。业务数据使用本机文件与浏览器存储。

```text
浏览器页面 → Node.js API → Python 数据源与计算 / 模型 API 或订阅 CLI

frontend/     页面、图表与浏览器侧数据管理
backend/      API、研究编排、报纸与模型接入
research/     研究方法、技能资源与取数脚本
providers/    模型服务商模板
calc/         计算模块
backtest/     回测与研究工具模块
datasources/  数据源定义
scripts/      启动、打包与维护脚本
docs/         使用与开发文档
```

本地源码运行、Docker 开发环境的区别及验证方式见[开发与高级使用](docs/DEVELOPMENT.md)。架构细节见[项目架构](docs/ARCHITECTURE.md)，其他资料见[维护文档](docs/README.md)。

## 数据与使用边界

- **数据保存在两处。** 自选、资料库和报纸等业务文件保存在当前实例目录；决策卡、笔记、图片和对话等保存在当前浏览器。更换浏览器、访问地址或端口后，原浏览器记录不会自动出现。实际数据位置可在“设置 → 数据与备份”查看。
- **换设备前先导出。** 完整 JSON 导出覆盖当前浏览器和本机业务白名单。导入会替换对应数据，操作前应先备份目标环境。模型配置、API 密钥、CLI 登录凭据、自动出刊计划和运行环境需要另外保护或重新配置。详见[数据导出与恢复](docs/PUBLIC_USER_GUIDE.md#数据导出)。
- **AI 会访问所选服务。** 模型处理所发送的问题、检索结果和附带资料，使用前请核对预览与服务商条款。投研 API 配置保存在当前浏览器，出刊 API 密钥以明文保存在实例本机，文件权限限制为当前运行用户；请保护实例目录和设备访问权限。
- **Windows 默认仅本机访问。** Docker 自托管的访问口令、持久化卷、网络和反向代理由部署者管理，其运行验收状态见 Docker 文档。
- **资料和模型都有局限。** 行情与资讯可能延迟、缺失或获取失败，AI 回答可能出错。请核对原始来源、价格时间和实际覆盖范围。公开版用于资料查询、研究分析和复盘，投资判断由使用者自行作出。

## 更新与下载

当前公开版版本为 **1.0.0**。Windows 程序包与校验文件已发布，见 [v1.0.0 下载与发行说明](https://github.com/BBCjesus/BBTrading/releases/tag/v1.0.0)；Docker 公开镜像 `1.0.0-20261231` 已发布至 GHCR，安装步骤见[Docker 安装](#docker-安装)。

版本变化见 [CHANGELOG.md](CHANGELOG.md)，两种载荷的来源与摘要见[发行清单](docs/RELEASE_MANIFEST.md)。Windows 包内的 `package-manifest.json` 记录源码提交、未提交改动标记与载荷摘要，压缩包旁的 `.sha256` 文件可用于核对下载完整性。

## 许可与联系

本软件及其中的行情、资讯和 AI 输出仅供资料整理与研究参考，不构成投资建议或收益承诺。使用者应独立核实信息并承担投资决策风险，重要数据请自行备份。

BBTrading 公开版采用分范围许可，属于**源码公开、限制商用**的混合许可项目。自有原创内容允许个人非商业使用，销售、收费托管、代部署或商业集成等用途需另行取得作者书面授权。继承代码和第三方组件分别遵循其原有许可，具体适用范围以许可原文为准。

| 内容 | 许可与说明 |
| --- | --- |
| 公开版自有原创内容 | [LICENSE-PUBLIC.md](LICENSE-PUBLIC.md) |
| 继承代码 | [MIT LICENSE](LICENSE) |
| 复用的 BBLife 内容 | [LICENSE-BBLIFE.txt](LICENSE-BBLIFE.txt) |
| 第三方及复用说明 | [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |

- 网站：[www.bbchaos.com](https://www.bbchaos.com)
- 问题与建议：[GitHub Issues](https://github.com/BBCjesus/BBTrading/issues)，提交前可查看[反馈与常见问题](docs/SUPPORT.md)
- 邮箱：bbchaos@yeah.net

反馈问题时请提供版本、使用方式、复现步骤和错误提示，截图前遮盖密钥、登录凭据与私人业务数据。

## 球球了 🥺

每一粒米都将成为我射向美国经济的子弹 🔫💥

| 微信 | 支付宝 | 币安 |
| :---: | :---: | :---: |
| <img src="docs/assets/support/wechat-appreciation.jpg" alt="微信赞赏码" width="240"> | <img src="docs/assets/support/alipay-receive.jpg" alt="支付宝收款码" width="240"> | <img src="docs/assets/support/binance-pay.png" alt="币安收款码" width="240"> |
