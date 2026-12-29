# BBTrading 当前架构

更新：2026-11-28。当前独立工程版本 1.0.0，Windows 本机运行，核心为行情、资讯、投研与 AI。

## 1. 运行链路

```mermaid
flowchart TD
    U[浏览器：BBTrading 页面] --> F[前端页面服务：127.0.0.1:5931]
    F -->|同源 /api 代理，服务端附加 API 令牌| N[Node / TypeScript：127.0.0.1:8766]
    N --> P[实例独立 Python：按需执行取数与计算]
    P --> S[外部行情与资讯数据源]
    N --> A[明确选择的模型 API 或本机订阅 CLI]
    N --> D[production/data：业务文件及归档]
    U --> I[浏览器 IndexedDB：决策卡及卡内记录]
    U --> L[浏览器 localStorage：AI 配置及部分状态]
    U -->|应用级业务导出，经本机 API| B[production/.browser-backups]
```

前端为 React、TypeScript、Vite、Tailwind CSS，行情图表使用 ECharts。正式页面由 Vite preview 提供，后端通过 Node 直接执行 TypeScript；Python 作为子进程按需执行，不另设 Python Web 服务。

正式运行使用独立 Node 24.14.1、Python 3.12.15。前端通过本机同源代理访问后端，后端令牌由页面服务附加，不作为页面中的公开令牌。两个端口均绑定 127.0.0.1，不作为公网服务。

## 2. 四个核心

| 核心 | 页面入口 | 主要实现 | 数据与调用方式 |
| --- | --- | --- | --- |
| 行情 | `/` | MarketBoard、WatchBoard、market_board.ts、market_board.py | 按需取数、内存缓存与重复请求合并；自选和分组存文件 |
| 资讯 | `/news` | News、news_hub、news_archive、newspaper | 普通资讯、日历、自选资讯、报纸及归档分别处理；出刊按配置使用 AI |
| 投研 | `/investment` | DecisionWorkspace、decisionWorkspace、MarkdownEditor、PositionPlans | 决策卡、文字、图片、日历、交易记录及卡内 AI 对话主要存于浏览器 IndexedDB |
| AI | `/settings/ai` 及投研/资讯中的调用入口 | llmStore、aiConnection、investmentAi、backend engines 与受控工具 | 用户明确选择 API 或本机订阅 CLI；出刊与投研各自选择接入配置 |

独立账户入口 `/accounts` 为个人资金记录：前端 `pages/Accounts.tsx`，后端 `finance/personal_accounts.ts`，通过 `GET/POST /accounts` 读写实例 `data/personal-accounts.json`。预置币安（USDT）和 A 股（CNY），按北京时间月份汇总出入金及净投入；已实现净盈亏由用户按账单独立填写，每账户每月一条，不通过资产估值、资金流或决策卡交易推算，不连接券商或交易所。旧资产数据保留但不进入新界面。详见 [账户说明](ACCOUNTS.md)。

bb 自用版个人账户为内置功能，已移除实例开关、功能标记接口及对应导航/路由拦截；普通 API 鉴权保留。现有投研模块和 GPT 工作流维持自用行为。公开精简版后续另行整理，不引入账号或许可系统。

浏览器组装入口是 `frontend/src/main.tsx`，路由在 `frontend/src/verticals/finance/liteRouter.tsx`。服务入口是 `backend/src/api.ts`。从实际浏览器入口不可达的旧 UI 及其专属测试已退役；四个核心需要的后端共享能力继续保留。

**当前启用状态：**用户已确认恢复普通资讯按页面请求取数（`NEWS_RECEIVING_PAUSED=false`），支持页面刷新，不依赖报纸出刊、不调用AI。旧提醒调度继续停用，其他归档和后台任务沿用原开关；不因恢复页面取数而开启。

时报、日报、周报自动计划各自独立，均保留手动范围；新增日报、周报默认关闭，旧时报设置不变。三套计划串行执行、按刊物和时间范围去重，不启动原固定时点补刊循环，也不受通用调度开关代管。只有用户保存开启后，才从下一时点使用已保存出刊 AI；普通资讯及归档原有边界保持。详见 [出刊说明](NEWSPAPER.md)。

## 3. 数据不是统一的 SQLite 数据库

当前使用“业务文件 + 浏览器存储 + 内存缓存”，未建立 BBLife 那样的后端 SQLite 主数据库，也没有新增数据库服务器。

| 内容 | 存放位置 | 恢复边界 |
| --- | --- | --- |
| 自选标的和分组 | `production/data/watch-board.json` | 随正式业务文件保护和恢复，带 revision 冲突检查 |
| 资讯、报纸、后端会话与研究状态 | `production/data` 下对应业务目录 | 文件格式保持兼容；部分原始响应和快照是证据或缓存，不能一概当垃圾清除 |
| 决策卡及卡内内容 | 当前浏览器 IndexedDB `bb-investment-workspace` | 使用原浏览器配置和相同页面来源，或从应用业务导出恢复 |
| AI 接入配置、API Key、部分对话/界面状态 | 当前浏览器 localStorage | 不通过 Git 恢复；敏感配置不包含在应用业务导出白名单中 |
| 后台出刊模型选择 | 正式数据目录中的出刊状态文件；凭据按环境或 CLI 登录机制提供 | 与浏览器中的临时调用配置分开管理 |
| CLI 登录 | 用户本机对应 CLI 自己的登录目录 | 不复制进项目，不上传 GitHub |
| 行情和部分请求缓存 | 后端进程内存，另有业务侧快照/原始响应 | 进程重启后内存缓存重建；不是行情历史数据库 |
| 浏览器业务导出 | `production/.browser-backups` | 应用白名单导出，包含支持的业务记录，排除模型凭据 |

页面来源继续使用 `http://127.0.0.1:5931`。同一浏览器配置中的现有记录可继续读取；更换浏览器配置、主机名或端口会改变存储边界。当前没有账号云同步，登录账号不会自动同步决策卡或模型配置。

## 4. 工程目录与权威来源

```text
H:/Engineering/BBTrading/
  repository/                  唯一开发源码；bb 自用稳定线，main 保留基线
    frontend/                  前端源码、测试及构建配置
    backend/                   本机 API、研究编排、AI 与受控工具
    research/                  研究方法、技能资源及取数脚本
    datasources/               数据源注册及通用定义
    calc/                      计算模块
    backtest/                  回测及研究工具依赖
    providers/                 无密钥模型模板
    knowledge/                 通用知识模板
    assets/                    BBTrading 产品标识
    scripts/                   启动、发布及维护脚本
    docs/                      当前架构、开发、部署、备份说明
    bbtrading.config.json       无密钥通用配置
    LICENSE                    必要开源许可声明
  production/                  唯一正式实例
    app/                       受审运行载荷与构建产物
    config/                    instance.json、user.json
    data/                      真实业务文件及必要本机令牌
    .browser-backups/          浏览器业务导出
    runtime/                   独立 Node / Python 基础运行时
    .venv/                     独立 Python 依赖环境
    logs/                      运行日志
    releases/                  发布清单和版本记录
    启动BBTrading.cmd
  test-environment/            独立测试配置、数据和环境；15931/18766，调度关闭
  protected-backups/           必要迁移前恢复资料，不参与日常运行
  reports/                    验证证据和当前本地归档
```

日常只编辑 repository；production/app 是发布载荷，不反向覆盖源码。旧 `H:/GPT/BB-Trading` 已在路径隔离验证后退役删除，旧源码/Git 历史仅留在保护资料中。

## 5. 配置与启动

配置链为：通用产品配置 → 明确的私有用户配置 → 当前进程环境 → 调用参数。正式启动器明确选择实例根、数据根、用户配置、浏览器导出位置、Python 和固定端口。

`BBTRADING_PYTHON` 指向正式实例 `.venv/Scripts/python.exe`。行情和资讯适配器优先使用该实例解释器；不能再假设源码/发布载荷内有 `.venv`。

缺少必要目录、配置、解释器或产物时拒绝启动，不回退创建另一份空白正式数据。启动不自动安装依赖、升级、改变数据格式或迁移浏览器存储。测试实例使用独立数据与端口，关闭后台调度。

## 6. 发布、Git 与备份

```text
repository 修改
  → 相关检查和必要构建
  → 停止正式实例
  → scripts/release.py 按白名单发布
  → production/app + releases/active.json
  → 启动并验证正式实例
```

发布记录文件 SHA256；可记录来源 Git 提交标识；以实际发布清单为准。发布脚本拒绝覆盖被额外修改的现役载荷，依赖锁变化需先准备并验证环境。发布不覆盖真实 data、config、浏览器导出和依赖环境。

Git 只保存源码、测试、无密钥定义/模板、产品资源和维护文档。`production`、测试运行数据、环境、凭据、浏览器资料、日志、备份和工程报告不进入源码仓库；node_modules、dist、.venv 等生成内容由忽略规则排除。独立源码基线已上传私有仓库 BBCjesus/BBTrading，当前自用稳定分支为 bb，main 保留原基线。Git 推送不部署正式实例；后续上传仍按具体授权执行。

现役备份已选择新的正式实例，并覆盖权威源码目录；普通业务归档排除运行环境、令牌和私有配置。浏览器业务导出单独保护，私有配置和令牌通过本机保护资料另行保留。已做本地归档及独立恢复核对；未把业务备份成功当作浏览器凭据或 CLI 登录也已备份。

## 7. 当前边界

- 本机单用户工作台；未新增系统服务、自启、网络规则或公网部署。
- 保留原有存储格式和浏览器标识，没有在本次整理中转为后端数据库。
- 模型选择和调用保持明确，测试不使用真实模型做付费联调。
- Codex 受控投研使用独立 Code Mode host（CLI 至少 0.180.0），嵌套工具仅包含指定 MCP 的白名单；排除内建 functions、clock、collaboration 命名空间。host 不可用时禁止降级，普通无工具对话仍关闭 host。原生离线验证入口为 `backend/test/codex_code_mode.integration.test.ts`，显式设置 `BBTRADING_CODEX_OFFLINE_BIN` 后运行，使用隔离登录目录和本机模拟服务，不访问真实模型。
- 产品界面、配置和日常文档使用 BBTrading 身份；必要许可集中在 LICENSE。
- 后续若要跨设备同步，或把决策卡迁到后端数据库，需要另行设计保存、冲突、迁移与恢复机制。
