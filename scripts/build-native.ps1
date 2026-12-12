param([switch]$Test)
# Keep the Rust toolchain, package downloads and generated objects in this checkout.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$env:TEMP = (New-Item -ItemType Directory -Force -Path "$root\work\temp").FullName
$env:TMP = $env:TEMP
$env:CARGO_HOME = "$root\work\cargo"
$env:RUSTUP_HOME = "$root\work\rustup"
$env:CARGO_TARGET_DIR = "$root\work\target"
$env:PATH = "$env:CARGO_HOME\bin;$env:PATH"
$env:CARGO_INCREMENTAL = '0'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$env:LOCALAPPDATA = "$root\work\local"
$env:APPDATA = "$root\work\roaming"
$env:XDG_CACHE_HOME = "$root\work\cache"
if (-not (Test-Path -LiteralPath "$env:CARGO_HOME\bin\cargo.exe")) {
  $url = 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe'
  $installer = "$root\work\rustup-init.exe"
  Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $installer
  Invoke-WebRequest -UseBasicParsing -Uri "$url.sha256" -OutFile "$installer.sha256"
  $expected = ((Get-Content -LiteralPath "$installer.sha256" -Raw).Trim() -split '\s+')[0]
  if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $expected) { throw 'Rustup SHA-256 invalido' }
  $env:RUSTUP_INIT_SKIP_PATH_CHECK = 'yes'
  & $installer -y --no-modify-path --profile minimal --default-toolchain stable
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar o Rust local.' }
}
if ($Test) {
  & cargo.exe test --locked --release
  if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes Rust.' }
} else {
  & cargo.exe build --locked --release
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o Melwind.' }
  & node scripts/package-windows.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao empacotar o Melwind.' }
}