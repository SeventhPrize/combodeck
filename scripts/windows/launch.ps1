# ComboDeck launcher for Windows (throwaway until the Phase 3.5 installers; decision 0036).
# Starts the built app, rebuilding it first if the sources are newer than the build.
# Usage: launch.ps1 [deck]   (a .combodeck folder or a .cdh file)
param([string]$Deck)

$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$app = Join-Path $repo 'packages\app'
$log = Join-Path $env:TEMP 'combodeck-launch.log'

# Node and pnpm: the user PATH, else the toolchain's usual place.
$node = Join-Path $env:USERPROFILE '.local\node'
if (Test-Path $node) { $env:PATH = "$node;$env:PATH" }

# Rebuild when any source file is newer than the build.
$built = Join-Path $app 'out\main\index.js'
$stale = -not (Test-Path $built)
if (-not $stale) {
  $since = (Get-Item $built).LastWriteTime
  $sources = 'core', 'render', 'app' | ForEach-Object { Join-Path $repo "packages\$_\src" }
  $newer = Get-ChildItem -Path $sources -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -gt $since } |
    Select-Object -First 1
  $stale = $null -ne $newer
}
if ($stale) {
  Push-Location $app
  try { & pnpm exec electron-vite build *> $log } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show("ComboDeck could not be built. See $log", 'ComboDeck') | Out-Null
    exit 1
  }
}

$electron = Join-Path $app 'node_modules\.bin\electron.cmd'
$arguments = @("`"$app`"")
if ($Deck) { $arguments += "`"$Deck`"" }
Start-Process -FilePath $electron -ArgumentList $arguments -WorkingDirectory $app -WindowStyle Hidden
