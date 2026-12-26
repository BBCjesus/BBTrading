param(
  [Parameter(Mandatory=$true,ParameterSetName='Start')][string]$Python,
  [string]$Node,
  [Parameter(Mandatory=$true,ParameterSetName='Stop')][switch]$Stop,
  [ValidateRange(1024,65535)][int]$UiPort = 25931,
  [ValidateRange(1024,65535)][int]$ApiPort = 28766,
  [switch]$CheckOnly,
  [switch]$OpenBrowser,
  [switch]$ShowStartup
)
# 只启动脚本所在工作树的隔离试用，不使用旧 start-instance.ps1 的 test 默认路径。
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$instance = Join-Path $repo '.local\public-lite'
$stateFile = Join-Path $instance 'processes.json'
$stopFile = Join-Path $instance 'stop.request'
if ($Stop) {
  if (-not (Test-Path -LiteralPath $stateFile)) { throw '没有本工作树的试用进程记录。' }
  $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
  if ($state.repo -ne $repo -or -not $state.session) { throw '试用进程记录与本工作树不符，未停止任何进程。' }
  $state.session | Set-Content -LiteralPath $stopFile -Encoding UTF8
  Write-Output '已请求停止本工作树的本次试用进程。'
  exit 0
}
$script:startupForm = $null
$script:startupLabel = $null
$script:startupWasShown = $false
function Update-StartupHint([string]$Text) {
  Write-Output $Text
  if ($script:startupLabel) { $script:startupLabel.Text = $Text; $script:startupForm.Refresh(); [Windows.Forms.Application]::DoEvents() }
}
function Close-StartupHint {
  if ($script:startupForm) { $script:startupForm.Close(); $script:startupForm.Dispose(); $script:startupForm=$null; $script:startupLabel=$null }
}
if (($ShowStartup -or $OpenBrowser) -and -not $CheckOnly) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $script:startupForm = New-Object Windows.Forms.Form
    $script:startupForm.Text = 'BBTrading 正在启动'
    $script:startupForm.ClientSize = New-Object Drawing.Size(430,145)
    $script:startupForm.StartPosition = 'CenterScreen'
    $script:startupForm.FormBorderStyle = 'FixedDialog'
    $script:startupForm.ControlBox = $false
    $script:startupLabel = New-Object Windows.Forms.Label
    $script:startupLabel.Location = New-Object Drawing.Point(22,20)
    $script:startupLabel.Size = New-Object Drawing.Size(390,55)
    $script:startupLabel.Text = '正在打开 BBTrading，请稍候，不要重复点击启动。'
    $progress = New-Object Windows.Forms.ProgressBar
    $progress.Location = New-Object Drawing.Point(22,90)
    $progress.Size = New-Object Drawing.Size(386,20)
    $progress.Style = 'Marquee'
    $script:startupForm.Controls.Add($script:startupLabel)
    $script:startupForm.Controls.Add($progress)
    $script:startupForm.Show()
    [Windows.Forms.Application]::DoEvents()
    $script:startupWasShown = $script:startupForm.Visible
  } catch { Close-StartupHint; Write-Output '正在打开 BBTrading，请稍候…' }
}
try {
Update-StartupHint '正在检查运行环境，请稍候…'
$pythonPath = (Resolve-Path -LiteralPath $Python).Path
$nodePath = if ($Node) { (Resolve-Path -LiteralPath $Node).Path } else { (Get-Command node.exe -ErrorAction Stop).Source }
if ($UiPort -eq $ApiPort -or $UiPort -in @(5931,8766,15931,18766) -or $ApiPort -in @(5931,8766,15931,18766)) { throw '端口不能相同，也不能使用自用正式或候选测试端口。' }
foreach ($relative in @('frontend\dist\index.html','frontend\node_modules\vite\bin\vite.js','backend\src\api.ts')) {
  if (-not (Test-Path -LiteralPath (Join-Path $repo $relative) -PathType Leaf)) { throw "缺少本工作树依赖或构建产物：$relative" }
}
& $nodePath (Join-Path $repo 'scripts\check-node.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Node 预检失败。' }
if ($CheckOnly) {
  & $pythonPath -I -B -c 'import requests, pandas, akshare, baostock, numpy'
} else {
  & $pythonPath -I -B -c "import importlib.util; assert all(importlib.util.find_spec(name) for name in ('requests', 'pandas', 'akshare', 'baostock', 'numpy')), 'missing market dependency'"
}
if ($LASTEXITCODE -ne 0) { throw '所选 Python 缺少现有行情依赖；未安装或升级任何 Python 包。' }
if ($CheckOnly) { Write-Output "公开版预检通过：$repo；端口 $UiPort/$ApiPort"; exit 0 }
foreach ($name in @('config','data','browser-backups','logs')) {
  New-Item -ItemType Directory -Path (Join-Path $instance $name) -Force | Out-Null
}
$userConfig = Join-Path $instance 'config\user.json'
if (-not (Test-Path -LiteralPath $userConfig)) {
  [IO.File]::WriteAllText($userConfig, '{"provider":{"profile":null}}', [Text.UTF8Encoding]::new($false))
}
$env:BBTRADING_INSTANCE_ROOT = $instance
$env:BBTRADING_REPO_ROOT = $repo
$env:BBTRADING_DATA_ROOT = Join-Path $instance 'data'
$env:BBTRADING_USER_CONFIG = $userConfig
$env:BBTRADING_BROWSER_BACKUP_ROOT = Join-Path $instance 'browser-backups'
$env:BBTRADING_PYTHON = $pythonPath
$env:BBTRADING_UI_PORT = "$UiPort"
$env:BBTRADING_API_PORT = "$ApiPort"
$env:BBTRADING_SCHEDULER = 'off'
$env:BBTRADING_REMOTE = '0'
$env:BBTRADING_LAN = '0'
$env:BBTRADING_PERSONAL_ACCOUNTS = '0'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONIOENCODING = 'utf-8'
# 不继承其他实例的端口口令或后台默认模型来源；本实例自行生成口令且不输出。
Remove-Item Env:BBTRADING_API_TOKEN,Env:BBTRADING_PROVIDER -ErrorAction SilentlyContinue
Update-StartupHint '正在确认本机服务状态…'
& $nodePath (Join-Path $repo 'backend\src\startup_health.ts') --same-installation "$UiPort"
if ($LASTEXITCODE -eq 0) {
  Close-StartupHint
  Write-Output "公开版已在运行：http://127.0.0.1:$UiPort"
  if ($OpenBrowser) { Start-Process "http://127.0.0.1:$UiPort" -WindowStyle Hidden }
  return
}
$listeners = @()
try {
  foreach ($port in @($UiPort,$ApiPort)) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
    $listener.Start(); $listeners += $listener
  }
} finally { foreach ($listener in $listeners) { $listener.Stop() } }

$logs = Join-Path $instance 'logs'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$children = @()
$session = [Guid]::NewGuid().ToString()
try {
  Update-StartupHint '正在启动本机服务，行情将在工作台内继续加载…'
  $api = Start-Process -FilePath $nodePath -ArgumentList @('backend/src/api.ts','--port',"$ApiPort",'--host','127.0.0.1') -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$stamp-api.out.log") -RedirectStandardError (Join-Path $logs "$stamp-api.err.log")
  $children += $api
  $ui = Start-Process -FilePath $nodePath -ArgumentList @('node_modules/vite/bin/vite.js','preview') -WorkingDirectory (Join-Path $repo 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$stamp-ui.out.log") -RedirectStandardError (Join-Path $logs "$stamp-ui.err.log")
  $children += $ui
  @{ repo=$repo; instance=$instance; uiPort=$UiPort; apiPort=$ApiPort; supervisor=$PID; api=$api.Id; ui=$ui.Id; session=$session; startupHintShown=$script:startupWasShown; startedAt=(Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $stateFile -Encoding UTF8
  $ready = $false
  for ($attempt=0; $attempt -lt 40; $attempt++) {
    foreach ($child in $children) { $child.Refresh(); if ($child.HasExited) { throw '试用进程退出，请查看独立日志。' } }
    & $nodePath (Join-Path $repo 'backend\src\startup_health.ts')
    if ($LASTEXITCODE -eq 0) { $ready=$true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw '隔离试用健康检查超时。' }
  if ($OpenBrowser) { Update-StartupHint '工作台已就绪，正在打开页面…' } else { Update-StartupHint '工作台已就绪。' }
  Close-StartupHint
  Write-Output "公开版试用：http://127.0.0.1:$UiPort（仅本机；出刊自动计划以报纸页设置为准）"
  if ($OpenBrowser) { Start-Process "http://127.0.0.1:$UiPort" -WindowStyle Hidden }
  while ($true) {
    Start-Sleep -Seconds 1
    if ((Test-Path -LiteralPath $stopFile) -and (Get-Content -LiteralPath $stopFile -Raw).Trim() -eq $session) { break }
    foreach ($child in $children) { $child.Refresh(); if ($child.HasExited) { throw '试用进程已退出。' } }
  }
} finally {
  foreach ($child in $children) {
    $child.Refresh()
    if (-not $child.HasExited) { Stop-Process -Id $child.Id -ErrorAction SilentlyContinue }
  }
}

} catch {
  $message = $_.Exception.Message
  Close-StartupHint
  if ($ShowStartup -or $OpenBrowser) {
    try { Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.MessageBox]::Show("启动失败：$message" + [Environment]::NewLine + '请保留启动窗口中的错误信息，日志位于本实例 .local/public-lite/logs。', 'BBTrading 启动失败', 'OK', 'Error') | Out-Null } catch { }
  }
  throw
} finally { Close-StartupHint }
