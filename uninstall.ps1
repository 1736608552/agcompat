# 无限N代-反重力 · 卸载（完整回到原样）

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
chcp 65001 > $null 2>&1

$Kit = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$Cli = Join-Path $Kit 'bin\agarmor.mjs'

Write-Host '==============================================' -ForegroundColor Yellow
Write-Host '  无限N代-反重力 · 卸载' -ForegroundColor Yellow
Write-Host '==============================================' -ForegroundColor Yellow
Write-Host ''

if (-not (Test-Path $Cli)) { Write-Host '安装包不完整（缺 bin\agarmor.mjs）' -ForegroundColor Red; Read-Host '按回车退出'; exit 1 }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host '没检测到 Node.js' -ForegroundColor Red; Read-Host '按回车退出'; exit 1 }

$go = Read-Host '会还原 exe / asar / 规则 / 钩子 / 设置，并停掉代理。继续？[y/N]'
if ($go -notmatch '^[Yy]') { Write-Host '已取消'; exit 0 }

Write-Host ''
Write-Host '[*] 关闭 Antigravity' -ForegroundColor Cyan
Get-Process -Name 'Antigravity', 'language_server' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3

Write-Host '[*] 逐层还原' -ForegroundColor Cyan
& node $Cli uninstall --apply
$code = $LASTEXITCODE

try {
  $lnk = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\无限N代-反重力-代理.lnk'
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host '[*] 已移除开机自启' -ForegroundColor Cyan }
} catch {}

Write-Host ''
Write-Host '[*] 重启 Antigravity' -ForegroundColor Cyan
& node $Cli app start | Out-Null

Write-Host ''
if ($code -eq 0) { Write-Host '[√] 已卸载，宿主回到未装甲状态。' -ForegroundColor Green }
else { Write-Host '[!] 有层没还原成功（看上面输出）；可重跑或手动核对。' -ForegroundColor Yellow }
Write-Host ''
Read-Host '按回车退出'
