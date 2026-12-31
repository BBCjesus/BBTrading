# 常用命令

## 普通使用

Windows 使用包内“启动公开版.cmd”和“停止公开版.cmd”，见 [Windows 说明](WINDOWS_PUBLIC_TEST.md)。Docker 在自己的安装目录使用：

```sh
docker compose -p bbtrading ps
docker compose -p bbtrading stop
docker compose -p bbtrading start
docker compose -p bbtrading exec app node backend/src/container.ts access
```

最后一条显示私有访问链接，不应复制到公开反馈。升级与备份见 [Docker 维护](DOCKER_MAINTENANCE.md)。

## 源码检查

在源码根目录执行，先准备符合版本要求的 Node.js 与依赖：

```powershell
node --version
npm.cmd run typecheck --prefix frontend
npm.cmd run typecheck --prefix backend
npm.cmd run build --prefix frontend
git status --short --branch
git diff --stat
git diff --check
```

构建写入 `frontend/dist`，不自动更新已安装实例。按改动范围选相关测试，例如容器入口修改可运行：

```powershell
node --test --test-concurrency=1 backend/test/container.test.ts
```

具体测试文件以当前源码为准；不要因文档修改运行全部应用测试。开发启动与镜像构建见 [开发指南](DEVELOPMENT.md)，源码试用入口见 [公开版说明](PUBLIC_LITE.md#本机隔离试用)。

## Git

提交前审查实际差异，只暂存本次文件，再检查暂存内容与格式。提交、合并、推送和发行分别按维护流程执行；不要强推、重写历史或把真实数据、日志、本地维护材料提交到仓库。
