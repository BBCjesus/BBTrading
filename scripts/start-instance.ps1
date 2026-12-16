param(
  [Parameter(Mandatory=$true)][string]$InstanceRoot,
  [switch]$NoOpen,
  [switch]$CheckOnly,
  [switch]$PauseJobs
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$instance = (Resolve-Path -LiteralPath $InstanceRoot).Path
$instanceFile = Join-Path $instance 'config\instance.json'
if (-not (Test-Path -LiteralPath $instanceFile -PathType Leaf)) { throw '缺少实例配置，拒绝初始化。' }
$cfg = Get-Content -LiteralPath $instanceFile -Raw -Encoding UTF8 | ConvertFrom-Json
function InstancePath([string]$Relative) {
  if ([string]::IsNullOrWhiteSpace($Relative) -or [IO.Path]::IsPathRooted($Relative)) { throw '实例路径必须明确写成实例根内的相对路径。' }
  $resolved = [IO.Path]::GetFullPath((Join-Path $instance $Relative))
  if (-not $resolved.StartsWith($instance.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw '实例路径越界。' }
  return $resolved
}
$app = if ($cfg.mode -eq 'test') {
  $source = [IO.Path]::GetFullPath((Join-Path $instance '..\repository'))
  if (-not (Test-Path -LiteralPath (Join-Path $source 'bbtrading.config.json'))) { throw '找不到测试源码。' }
  $source
} elseif ($cfg.mode -eq 'production') { InstancePath 'app' } else { throw '未知实例类型。' }
$data = InstancePath $cfg.dataRoot
$userConfig = InstancePath $cfg.userConfig
$browserBackups = InstancePath $cfg.browserBackupRoot
$python = InstancePath $cfg.python
$node = InstancePath $cfg.node
foreach ($folder in @($data, $browserBackups, (Join-Path $app 'frontend\dist'))) {
  if (-not (Test-Path -LiteralPath $folder -PathType Container)) { throw "缺少必要目录：$folder" }
}
foreach ($file in @($python, $node, $userConfig, (Join-Path $app 'backend\src\api.ts'), (Join-Path $app 'frontend\node_modules\vite\bin\vite.js'))) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "缺少必要文件：$file" }
}
foreach ($port in @($cfg.uiPort, $cfg.apiPort)) {
  if ($port -lt 1024 -or $port -gt 65535) { throw '实例端口无效。' }
}
if ($cfg.uiPort -eq $cfg.apiPort) { throw '页面与 API 必须使用不同端口。' }
$env:BBTRADING_INSTANCE_ROOT = $instance
$env:BBTRADING_REPO_ROOT = $app
$env:BBTRADING_DATA_ROOT = $data
$env:BBTRADING_USER_CONFIG = $userConfig
$env:BBTRADING_BROWSER_BACKUP_ROOT = $browserBackups
$env:BBTRADING_PYTHON = $python
$env:BBTRADING_UI_PORT = "$($cfg.uiPort)"
$env:BBTRADING_API_PORT = "$($cfg.apiPort)"
$env:BBTRADING_REMOTE = '0'
$env:BBTRADING_LAN = '0'
$env:BBTRADING_SCHEDULER = if ($PauseJobs -or $cfg.mode -eq 'test') { 'off' } else { "$($cfg.scheduler)" }
$env:BBTRADING_PERSONAL_ACCOUNTS = if (($cfg.features.personalAccounts -is [bool]) -and $cfg.features.personalAccounts) { '1' } else { '0' }
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONIOENCODING = 'utf-8'
& $node (Join-Path $app 'scripts\check-node.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Node 运行时预检未通过。' }
if ($CheckOnly) { Write-Host "BBTrading $($cfg.mode) 实例预检通过。"; exit 0 }
$url = "http://127.0.0.1:$($cfg.uiPort)"
& $node (Join-Path $app 'backend\src\startup_health.ts') --same-installation "$($cfg.uiPort)"
if ($LASTEXITCODE -eq 0) {
  Write-Host "BBTrading 已在运行：$url"
  if (-not $NoOpen) { Start-Process $url }
  exit 0
}
# Validate both fixed ports before spawning either process.
$listeners = @()
try {
  foreach ($port in @($cfg.uiPort, $cfg.apiPort)) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, [int]$port)
    $listener.Start(); $listeners += $listener
  }
} finally { foreach ($listener in $listeners) { $listener.Stop() } }
$logs = Join-Path $instance 'logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$api = $null; $ui = $null
try {
  $api = Start-Process -FilePath $node -ArgumentList @('backend/src/api.ts','--port',"$($cfg.apiPort)",'--host','127.0.0.1') -WorkingDirectory $app -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$stamp-api.out.log") -RedirectStandardError (Join-Path $logs "$stamp-api.err.log")
  $ui = Start-Process -FilePath $node -ArgumentList @('node_modules/vite/bin/vite.js','preview') -WorkingDirectory (Join-Path $app 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs "$stamp-ui.out.log") -RedirectStandardError (Join-Path $logs "$stamp-ui.err.log")
  $deadline = [DateTime]::UtcNow.AddSeconds(60)
  $ready = $false
  while ([DateTime]::UtcNow -lt $deadline) {
    $api.Refresh(); $ui.Refresh()
    if ($api.HasExited -or $ui.HasExited) { throw 'BBTrading 启动失败，请查看本实例 logs。' }
    & $node (Join-Path $app 'backend\src\startup_health.ts')
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 300
  }
  if (-not $ready) { throw 'BBTrading 健康检查超时。' }
  Write-Host "BBTrading 已启动：$url（关闭本窗口即停止）"
  if (-not $NoOpen) { Start-Process $url }
  while ($true) {
    Start-Sleep -Milliseconds 500
    $api.Refresh(); $ui.Refresh()
    if ($api.HasExited -or $ui.HasExited) { throw 'BBTrading 子进程已退出。' }
  }
} finally {
  foreach ($child in @($ui, $api)) {
    if ($null -ne $child) {
      $child.Refresh()
      if (-not $child.HasExited) { & taskkill.exe /PID $child.Id /T /F *> $null }
    }
  }
}
