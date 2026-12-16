# 常用命令

适用 Windows PowerShell。本机工程根：`H:\Engineering\BBTrading`。先区分命令是否会启动进程、写产物、替换载荷或上传；下面是操作手册，本次文档整理不执行这些运维动作。

## 日常启动与只读预检

桌面 BBTrading 快捷方式或正式启动文件：

```powershell
& 'H:\Engineering\BBTrading\production\启动BBTrading.cmd'
```

仅核对正式实例的目录、配置与运行时，不启动服务、不验证所有业务健康：

```powershell
& 'H:\Engineering\BBTrading\repository\scripts\start-instance.ps1' -InstanceRoot 'H:\Engineering\BBTrading\production' -CheckOnly
```

启动隔离测试（会运行进程，使用测试数据，关闭后台调度）：

```powershell
& 'H:\Engineering\BBTrading\test-environment\启动测试.cmd'
```

正式启动器持有子进程，关闭其启动窗口会停止该次启动的服务。不要全局结束全部 Node/Python 进程。若端口冲突，先查占用者，不自动换端口或杀进程：

```powershell
Get-NetTCPConnection -State Listen -LocalPort 5931,8766 -ErrorAction SilentlyContinue |
    Select-Object LocalAddress,LocalPort,OwningProcess
```

## 开发检查

在仓库执行。Node 需满足项目版本要求；本机正式运行时版本为 24.14.1。若终端 Node 不匹配，先选择已验证运行时，不升级依赖来解决。

```powershell
Set-Location 'H:\Engineering\BBTrading\repository'
node --version
npm.cmd run typecheck --prefix frontend
npm.cmd run typecheck --prefix backend
npm.cmd run build --prefix frontend
node --test --test-concurrency=1 backend/test/instance_paths.test.ts backend/test/instance_python.test.ts
& '..\test-environment\.venv\Scripts\python.exe' -B -m unittest discover -s scripts/tests -p test_release.py
```

构建会改写 `frontend/dist`；它不入 Git，也不自动进入正式实例。按修改范围选择检查，不要求每次把本节全部运行一遍。各命令退出码 0 才表示该项通过。

## Git 状态、分支与提交

```powershell
Set-Location 'H:\Engineering\BBTrading\repository'
git status --short --branch
git branch -a
git log -5 --oneline
git diff --stat
git diff
```

当前 `bb` 为全功能自用稳定分支，`main` 暂保留原基线，后续再整理公开精简版。独立任务从 bb 使用 `git switch -c feature/<任务名>`；完成后按授权合并回 bb，不自动同步到 main。提交时用实际文件路径替换占位符：

```powershell
git add -- <本次已审查文件路径>
git diff --cached --check
git diff --cached
git commit -m "<说明本次变更>"
```

仅在上传已获授权且明确目标分支后执行推送，例如 `git push origin bb`（当前处于 bb 时）。本机自用维护不自动创建或更新远端分支。不使用 `git add .` 代替审查，不强推、不重写历史、不输出凭据。遇 dubious ownership，先确认执行身份和真实目录；不要设置全局 `safe.directory=*`。

## 发布与备份

发布操作会替换正式 app。先完成相关验证、构建并确认可停机；当前实例停止后执行：

```powershell
Set-Location 'H:\Engineering\BBTrading\repository'
& '..\test-environment\.venv\Scripts\python.exe' -B .\scripts\release.py --instance ..\production --label bbtrading-YYYYMMDD-HHMMSS
```

标签替换为本次唯一时间标识；脚本没有 dry-run 或自动数据回滚功能。发布后启动正式实例并核对页面、实际路径和清单。完整边界见 [部署说明](DEPLOYMENT.md)。

现有外部备份系统的预检命令如下；会检查本地浏览器导出、磁盘和远端可达性，并可能写预检日志，但不创建备份归档或上传：

```powershell
& 'C:\Users\Lenovo\Documents\ChatGPT\本地电脑配置修改\backup-system\Run-Backup.ps1' -Kind projects -Check
```

去掉 `-Check` 会打包并上传多个项目，不能当作 BBTrading 单项目本地备份命令。恢复与迁移见 [备份恢复](BACKUP.md) 和 [项目迁移](MIGRATION.md)。
