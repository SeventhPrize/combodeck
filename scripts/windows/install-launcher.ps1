# Put a "ComboDeck" shortcut on the desktop and in the Start menu, and open .cdh files with
# ComboDeck when double-clicked (decision 0036). Run it once from PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install-launcher.ps1
# -NoAssociate leaves .cdh files alone. uninstall-launcher.ps1 removes all of it.
param([switch]$NoAssociate)

$ErrorActionPreference = 'Stop'
$launch = Join-Path $PSScriptRoot 'launch.ps1'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
# The ComboDeck icon (packages/app/scripts/brand-icons.cjs builds it); Electron's own if it is missing.
$icon = Join-Path $repo 'packages\app\resources\icon.ico'
if (-not (Test-Path $icon)) { $icon = Join-Path $repo 'packages\app\node_modules\electron\dist\electron.exe' }
# .cdh files get their own icon, a stack of slides, so they look different from the app.
$fileIcon = Join-Path $repo 'packages\app\resources\file.ico'
if (-not (Test-Path $fileIcon)) { $fileIcon = $icon }
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$run = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launch`""

# Windows groups the app's windows, Start's recent list and opened files by this id; it must match
# app.setAppUserModelId in packages/app/src/main/index.ts.
$appId = 'ComboDeck.App'
$electron = Join-Path $repo 'packages\app\node_modules\electron\dist\electron.exe'

$shell = New-Object -ComObject WScript.Shell
$links = @()
$places = @(
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) '')
)
foreach ($place in $places) {
  $lnk = $shell.CreateShortcut((Join-Path $place 'ComboDeck.lnk'))
  $lnk.TargetPath = $ps
  $lnk.Arguments = $run
  $lnk.WorkingDirectory = "$repo"
  $lnk.WindowStyle = 7
  $lnk.Description = 'ComboDeck'
  if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
  $lnk.Save()
  $links += (Join-Path $place 'ComboDeck.lnk')
  Write-Output "Shortcut: $(Join-Path $place 'ComboDeck.lnk')"
}
# WScript.Shell cannot set a shortcut's app id; Electron can (without it Start shows Electron's icon).
if (Test-Path $electron) {
  & $electron (Join-Path $PSScriptRoot 'set-app-id.cjs') @links | Out-Host
} else {
  Write-Output 'Electron is not downloaded yet: start ComboDeck once, then run this script again.'
}

if (-not $NoAssociate) {
  $classes = 'HKCU:\Software\Classes'
  New-Item -Path "$classes\.cdh" -Force | Out-Null
  Set-ItemProperty -Path "$classes\.cdh" -Name '(default)' -Value 'ComboDeck.Deck'
  New-Item -Path "$classes\ComboDeck.Deck\shell\open\command" -Force | Out-Null
  Set-ItemProperty -Path "$classes\ComboDeck.Deck" -Name '(default)' -Value 'ComboDeck deck'
  # Recent .cdh files belong to ComboDeck, not to electron.exe.
  Set-ItemProperty -Path "$classes\ComboDeck.Deck" -Name 'AppUserModelID' -Value $appId
  if (Test-Path $fileIcon) {
    New-Item -Path "$classes\ComboDeck.Deck\DefaultIcon" -Force | Out-Null
    Set-ItemProperty -Path "$classes\ComboDeck.Deck\DefaultIcon" -Name '(default)' -Value "`"$fileIcon`",0"
  }
  Set-ItemProperty -Path "$classes\ComboDeck.Deck\shell\open\command" -Name '(default)' -Value "`"$ps`" $run `"%1`""
  Write-Output '.cdh files now open with ComboDeck.'
}
