# Put a "ComboDeck" shortcut on the desktop and in the Start menu, and open .cdh files with
# ComboDeck when double-clicked (decision 0036). Run it once from PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install-launcher.ps1
# -NoAssociate leaves .cdh files alone. uninstall-launcher.ps1 removes all of it.
param([switch]$NoAssociate)

$ErrorActionPreference = 'Stop'
$launch = Join-Path $PSScriptRoot 'launch.cjs'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
# The ComboDeck icon (packages/app/scripts/brand-icons.cjs builds it); Electron's own if it is missing.
$icon = Join-Path $repo 'packages\app\resources\icon.ico'
if (-not (Test-Path $icon)) { $icon = Join-Path $repo 'packages\app\node_modules\electron\dist\electron.exe' }
# .cdh files get their own icon, a stack of slides, so they look different from the app.
$fileIcon = Join-Path $repo 'packages\app\resources\file.ico'
if (-not (Test-Path $fileIcon)) { $fileIcon = $icon }

# Windows groups the app's windows, Start's recent list and opened files by this id; it must match
# app.setAppUserModelId in packages/app/src/main/index.ts.
$appId = 'ComboDeck.App'
# The shortcuts run Electron on launch.cjs, which rebuilds the app when stale and starts it.
$electron = Join-Path $repo 'packages\app\node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) {
  # Electron 45 downloads its binary the first time it runs.
  Write-Output 'Downloading Electron (first run only).'
  & (Join-Path $repo 'packages\app\node_modules\.bin\electron.cmd') --version | Out-Null
}
if (-not (Test-Path $electron)) { throw "Electron is missing: $electron. Run pnpm install, then this script again." }
$run = "`"$launch`""

$shell = New-Object -ComObject WScript.Shell
$links = @()
$places = @(
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) '')
)
foreach ($place in $places) {
  $lnk = $shell.CreateShortcut((Join-Path $place 'ComboDeck.lnk'))
  $lnk.TargetPath = $electron
  $lnk.Arguments = $run
  $lnk.WorkingDirectory = "$repo"
  $lnk.WindowStyle = 1
  $lnk.Description = 'ComboDeck'
  if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
  $lnk.Save()
  $links += (Join-Path $place 'ComboDeck.lnk')
  Write-Output "Shortcut: $(Join-Path $place 'ComboDeck.lnk')"
}
# WScript.Shell cannot set a shortcut's app id; Electron can (without it Start shows Electron's icon).
& $electron (Join-Path $PSScriptRoot 'set-app-id.cjs') @links | Out-Host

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
    Set-ItemProperty -Path "$classes\ComboDeck.Deck\DefaultIcon" -Name '(default)' -Value "$fileIcon,0"
  }
  Set-ItemProperty -Path "$classes\ComboDeck.Deck\shell\open\command" -Name '(default)' -Value "`"$electron`" $run `"%1`""
  # Tell Explorer the file type changed, so it draws the new icon instead of a cached one.
  Add-Type -Namespace ComboDeck -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);'
  [ComboDeck.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
  Write-Output '.cdh files now open with ComboDeck.'
}
