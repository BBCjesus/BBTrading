# BBTrading 公开版架构

## 运行链路

```mermaid
flowchart LR
  B[浏览器页面与站点存储] --> W[Web 页面与同源 API 代理]
  W --> A[Node / TypeScript API]
  A --> P[按需 Python 数据源与计算]
  A --> M[用户选择的模型 API 或订阅 CLI]
  A --> D[实例业务文件]
```

前端使用 React、TypeScript、Vite、Tailwind CSS 和 ECharts。入口为 `frontend/src/main.tsx`，公开版路由为 `frontend/src/verticals/finance/liteRouter.tsx`。后端入口为 `backend/src/api.ts`，Python 按需启动，不另建 Python Web 服务。

Windows 包自带运行环境，通过启动器提供页面与本机 API。Docker 使用 `container.ts`、`container_runtime.ts`、`container_web.ts` 提供生产 Web、回环 API 与按需子进程，见 [Docker 架构](DOCKER_ARCHITECTURE.md)。普通安装默认只监听部署设备本机。

## 业务模块

| 模块 | 主要范围 |
| --- | --- |
| 行情与自选 | 全球市场、自选分组、报价和图表，按需查询与缓存 |
| 资讯与报纸 | 快讯、宏观日历、A股公告、资料归档及三类财经报纸 |
| 投研 | 决策卡、笔记、图片、事件视界、摘录与对话 |
| AI | 用户选择模型，明确选择附带资料，调用受控产品工具 |

公开版不提供个人账户等隐藏模块，旧开关不能开启账户接口。共享数据源、计算和后端研究资源仍可被核心功能复用，不因旧目录名或界面隐藏而删除。

## 数据形态

| 内容 | 保存位置与恢复方式 |
| --- | --- |
| 自选、资料库、研究成品、资讯与报纸 | 实例业务文件，按白名单导出 |
| 决策卡、笔记、图片、对话和浏览器偏好 | 当前浏览器 IndexedDB / localStorage，使用应用导出恢复 |
| 模型与登录配置 | 当前浏览器、实例配置或官方 CLI 私有位置，按各自机制保护 |
| 网络缓存、日志、运行中间文件 | 与业务备份区分，不作为完整研究记录恢复来源 |

当前没有 SQLite 主数据库或账号云同步。同一设备换浏览器、协议、地址或端口可能进入新的站点存储；服务器卷不能替代浏览器数据导出。

## 边界与维护

普通行情和资讯取数不调用模型；AI 请求由用户接入并可能产生费用。出刊任务按实例串行，三套自动计划默认关闭。备份恢复与生成任务互斥，详见 [报纸说明](NEWSPAPER.md) 和 [备份说明](BACKUP.md)。

程序载荷、配置、业务数据、凭据和备份应分开维护。源码分支或 Git HEAD 不能代表用户正在运行的包；版本关系见 [发行清单](RELEASE_MANIFEST.md)。
