# 第三方许可

继承代码的必要版权与许可声明集中保留在根目录 LICENSE。第三方依赖仍按各自随包提供的许可证使用。

产品界面、配置与日常开发文档使用 BBTrading 的独立身份；本文件不提供在线升级、原项目部署或外部仓库入口。

## BBLife 黑板编辑器

来源：BBLife `static/core/blackboard-editor.js`，以及 `static/core/app.css` 中的段落编辑样式。版权所有 © 2026 bbchaos；许可原文见 [LICENSE-BBLIFE.txt](LICENSE-BBLIFE.txt)，这是允许非商业使用和修改、限制商用的许可，不是 MIT。

复用文件：`frontend/src/verticals/finance/lib/blackboard/editor.js`、`components/paragraphMarkdown.css` 及其 React 适配 `components/ParagraphMarkdownEditor.tsx`（组件路径均相对于 `frontend/src/verticals/finance/`）。

公开版适配修改：改为模块接口；复用本项目 ReactMarkdown 的安全渲染和附件规则；直接保存现有 Markdown 原文，不引入 BBLife 存储前缀或 HTML 迁移；补充挂载/卸载清理、整篇笔记的粘贴选区接口及类型声明。其余原 MIT 继承代码和第三方依赖继续按原许可授权，不因本次复用改变。

## BBLife 设置页样式

来源：BBLife `static/core/settings.css`，版权所有 © 2026 bbchaos；沿用 [LICENSE-BBLIFE.txt](LICENSE-BBLIFE.txt)。公开版在 `frontend/src/verticals/finance/pages/publicSettings.css` 中适配其左右分栏、导航和内容排版，使用 BBTrading 主题变量及现有五类设置，补充窄屏适配；不复制 BBLife 账户或工作台功能。
