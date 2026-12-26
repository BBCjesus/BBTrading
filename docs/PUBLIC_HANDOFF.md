# 公开版维护交接

当前源码在`H:/Engineering/BBTrading/public-worktree`的`feature/public-lite`；本地main工作树为`H:/Engineering/BBTrading/repository`。用户已授权提交本轮公开版、在干净main工作树快进合并并推送GitHub main，另制作对应提交的Win11解压即用包。实际提交以Git记录及包内`package-manifest.json`为准，不再把初始基线`61cd1a4`当成最新开发状态。不得覆盖或重置未提交成果。

bb、自用正式实例、配置和真实数据保持独立；本次没有修改仓库可见性、创建GitHub Release或上传安装包的授权。打包输出、环境、凭据、实例数据与验证报告保留在本树忽略目录`.local`，不进入Git。

公开版保留行情、自选、国内来源资讯/日历/公告、投研与报纸；不提供个人账户、事件视界、日历关注、感悟纪律入口。旧数据兼容和完整导入导出/撤销导入保留，模型凭据与自动计划不进入业务备份。功能、证据及限制见`PUBLIC_LITE.md`，用户说明见`PUBLIC_USER_GUIDE.md`，Win11启动与数据说明见`WINDOWS_PUBLIC_TEST.md`。

本机试用为`http://127.0.0.1:25931`，API28766，源码、构建与数据绑定本树及`.local/public-lite`；包使用35931/38766及其自身目录。启动使用`scripts/start-public-lite.ps1`显式传入匹配的Python和Node，不使用旧test默认路径。验证只用独立浏览器及虚构数据，不能覆盖用户试用记录。

近期修复包括Codex非空受控MCP的`exec/wait`编排适配及投研切卡/切页等待计时，保持工具白名单和公开版回答边界；模拟CLI、独立页面及定向测试通过，不等于真实模型验收。旧`20261223-204453`包不含后续修复，使用本轮新包。自动到点出刊、真实模型行为及机械革命异机运行仍需用户确认；不得替用户开启自动计划或调用真实模型。

已知验证限制：扩展`backend/test/chat.test.ts`有4项旧提示词/逐行过滤/模型配置断言与现有实现不一致，本轮未为此改变运行逻辑。不要把定向测试通过宣称为全部历史测试通过。后续按具体反馈修复，不重复全量巡检或顺手改动无关功能。

许可分范围保留`LICENSE`、`LICENSE-PUBLIC.md`、`LICENSE-BBLIFE.txt`与`THIRD_PARTY_NOTICES.md`；包中另带运行环境和依赖自有许可。不得宣称全部代码统一禁止商用或统一采用MIT。
