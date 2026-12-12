param([ValidateSet('start', 'install', 'test', 'package')][string]$Action = 'start')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$work = New-Item -Path (Join-Path $root 'work') -ItemType Directory -Force
$env:TEMP = (New-Item -Path (Join-Path $work.FullName 'temp') -ItemType Directory -Force).FullName
$env:TMP = $env:TEMP
$env:npm_config_cache = Join-Path $work.FullName 'npm-cache'
$env:electron_config_cache = Join-Path $work.FullName 'electron-cache'
$env:XDG_CACHE_HOME = Join-Path $work.FullName 'cache'
$env:ELECTRON_OVERRIDE_DIST_PATH = $null
$env:ELECTRON_RUN_AS_NODE = $null
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'

if ($Action -eq 'install' -or -not (Test-Path -LiteralPath $electron)) {
  $npm = Get-Command npm.cmd
  if (Test-Path -LiteralPath 'package-lock.json') {
    & $npm.Source ci
  } else {
    & $npm.Source install
  }
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  if (-not (Test-Path -LiteralPath $electron)) {
    & node '.\node_modules\electron\install.js'
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }
}

switch ($Action) {
  'start' { Start-Process -FilePath $electron -ArgumentList '.' -WorkingDirectory $root -WindowStyle Normal }
  'test' {
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & npm.cmd run test:desktop
  }
  'package' { & npm.cmd run package:windows }
}

exit $LASTEXITCODE
