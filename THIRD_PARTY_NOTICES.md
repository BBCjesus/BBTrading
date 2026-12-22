# 第三方许可

继承代码的必要版权与许可声明集中保留在根目录 LICENSE。第三方依赖仍按各自随包提供的许可证使用。

产品界面、配置与日常开发文档使用 BBTrading 的独立身份；本文件不提供在线升级、原项目部署或外部仓库入口。

## BBLife 黑板编辑器

来源：BBLife `static/core/blackboard-editor.js` 和 `static/core/app.css` 中的段落编辑样式，版权所有 © 2026 bbchaos。许可原文见 [LICENSE-BBLIFE.txt](LICENSE-BBLIFE.txt)，允许非商业使用和修改，限制商用。

复用文件：`frontend/src/verticals/finance/lib/blackboard/editor.js`、`components/paragraphMarkdown.css` 和 React 适配 `components/ParagraphMarkdownEditor.tsx`（组件路径相对于 `frontend/src/verticals/finance/`）。从公开版移植到 bb 决策区：模块接口、安全 Markdown 渲染、整篇笔记图片粘贴选区及生命周期清理；保留原 Markdown 和 attachment 图片格式，不迁移存储。其余继承代码和第三方依赖的许可不变。
