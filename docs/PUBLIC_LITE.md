# 公开版范围与开发入口

## 功能范围

保留行情、自选与分组、资讯/宏观日历/A股公告、时报/日报/周报、决策卡、事件视界和投研 AI。选中文字可以通过右键添加研究摘录；决策卡 AI 的事件视界资料须明确勾选并预览，默认不附带。

不提供个人账户、日历关注、感悟纪律及其 AI 上下文入口。个人账户 HTTP 接口固定返回404，旧环境开关不能启用，详见 [兼容边界](ACCOUNTS.md)。不提供交易下单或账户云同步。

美股个股和币安合约入口属于默认关闭的行情增强；不限制 AI 资料查询。行情默认红涨绿跌，自选保留用户主动设置。来源与可用周期以界面显示为准，不拼接不同来源的 K 线。

投研 AI 由用户自行配置，用于资料查询、研究分析和历史复盘。边界提示词不保证模型输出准确；使用前核对预览，模型调用可能消耗额度。

## 存储与兼容

沿用 IndexedDB 名称和旧存储键，隐藏字段保留。旧持仓流水可归档到 `legacyPositionLedger`，不参与当前金额计算。数据导出覆盖浏览器和本机业务白名单，模型配置、密钥、CLI 登录与自动计划另行保护，详见 [备份说明](BACKUP.md)。

新实例 AI 未配置、行情增强和三套自动出刊计划关闭。时报默认6小时，日报09:00，周报周日22:00；升级保留已有设置，见 [报纸说明](NEWSPAPER.md)。

## 本机隔离试用

以下供开发者使用，普通用户下载 [Windows 包](WINDOWS_PUBLIC_TEST.md) 或使用 [Docker 镜像](DOCKER_QUICKSTART.md)。需要 Node.js 22.18或以上、Python 3.12及匹配依赖，源码前后端依赖分别按锁文件准备。

在当前源码根目录的 PowerShell 中执行：

```powershell
npm.cmd run build --prefix frontend
$testPython = (Get-Command python.exe -ErrorAction Stop).Source
& .\scripts\start-public-lite.ps1 -Python $testPython -UiPort 25931 -ApiPort 28766 -CheckOnly
& .\scripts\start-public-lite.ps1 -Python $testPython -UiPort 25931 -ApiPort 28766 -OpenBrowser
```

先确认该解释器包含所需依赖；检查不通过时按实际提示处理，不借用真实实例的配置或数据。启动器绑定脚本所在源码树、`frontend/dist` 和该树 `.local/public-lite`，端口占用时拒绝启动。已有同目录试用数据会继续使用；全新虚构验证应使用独立测试环境，不能用真实记录做覆盖恢复实验。

停止当前源码树的试用：

```powershell
& .\scripts\start-public-lite.ps1 -Stop
```

不要通过旧通用启动器的默认 test 模式推断源码目录。启动器不会代替用户开启自动计划，模型真实调用需另行配置。更多开发步骤见 [开发指南](DEVELOPMENT.md)。
