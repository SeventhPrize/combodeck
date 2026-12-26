# Put a "ComboDeck" shortcut on the desktop and in the Start menu, and open .cdh files with
# ComboDeck when double-clicked (decision 0036). Run it once from PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\windows\install-launcher.ps1
# -NoAssociate leaves .cdh files alone. uninstall-launcher.ps1 removes all of it.
param([switch]$NoAssociate)

$ErrorActionPreference = 'Stop'
$launch = Join-Path $PSScriptRoot 'launch.ps1'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$icon = Join-Path $repo 'packages\app\node_modules\electron\dist\electron.exe'
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$run = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$launch`""

$shell = New-Object -ComObject WScript.Shell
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
  Write-Output "Shortcut: $(Join-Path $place 'ComboDeck.lnk')"
}

if (-not $NoAssociate) {
  $classes = 'HKCU:\Software\Classes'
  New-Item -Path "$classes\.cdh" -Force | Out-Null
  Set-ItemProperty -Path "$classes\.cdh" -Name '(default)' -Value 'ComboDeck.Deck'
  New-Item -Path "$classes\ComboDeck.Deck\shell\open\command" -Force | Out-Null
  Set-ItemProperty -Path "$classes\ComboDeck.Deck" -Name '(default)' -Value 'ComboDeck deck'
  if (Test-Path $icon) {
    New-Item -Path "$classes\ComboDeck.Deck\DefaultIcon" -Force | Out-Null
    Set-ItemProperty -Path "$classes\ComboDeck.Deck\DefaultIcon" -Name '(default)' -Value "`"$icon`",0"
  }
  Set-ItemProperty -Path "$classes\ComboDeck.Deck\shell\open\command" -Name '(default)' -Value "`"$ps`" $run `"%1`""
  Write-Output '.cdh files now open with ComboDeck.'
}
