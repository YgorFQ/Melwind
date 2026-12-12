param([ValidateSet('start', 'install', 'test', 'package')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$env:TEMP = (New-Item -ItemType Directory -Force -Path "$root\work\temp").FullName
$env:TMP = $env:TEMP
$env:npm_config_cache = "$root\work\npm-cache"
$env:XDG_CACHE_HOME = "$root\work\cache"
$skills = Join-Path $root 'skills legal para ter'
if (-not (Test-Path -LiteralPath "$skills/electron-pro/SKILL.md") -or
    -not (Test-Path -LiteralPath "$skills/tauri-skills/skills/tauri-app-develop/SKILL.md")) {
  Write-Host 'Melwind: baixe as skills de desenvolvimento com npm.cmd run skills.'
}
$binary = Join-Path $root 'dist\Melwind\Melwind.exe'
if ($Action -eq 'install' -or -not (Test-Path 'node_modules/lucide-static/font/lucide.ttf') -or
    -not (Test-Path 'node_modules/music-metadata/package.json')) {
  & npm.cmd ci --ignore-scripts
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
if ($Action -eq 'test') {
  & node --test tests/core.test.mjs tests/jobs.test.mjs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  & "$PSScriptRoot\build-native.ps1" -Test
} elseif ($Action -eq 'package' -or ($Action -eq 'start' -and -not (Test-Path -LiteralPath $binary))) {
  & "$PSScriptRoot\build-native.ps1"
}
if ($Action -eq 'start') {
  Start-Process -FilePath $binary -WorkingDirectory $root -WindowStyle Normal
}