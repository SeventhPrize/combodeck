# Undo install-launcher.ps1: remove the shortcuts and the .cdk file association.
$places = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
foreach ($place in $places) { Remove-Item -Path (Join-Path $place 'ComboDeck.lnk') -ErrorAction SilentlyContinue }
Remove-Item -Path 'HKCU:\Software\Classes\.cdk' -Recurse -ErrorAction SilentlyContinue
Remove-Item -Path 'HKCU:\Software\Classes\ComboDeck.Deck' -Recurse -ErrorAction SilentlyContinue
Write-Output 'ComboDeck shortcuts and the .cdk association are removed.'
