# Pulls the latest Genki Lens from GitHub. Run once to set up a scheduled hourly update:
#   powershell -ExecutionPolicy Bypass -File tools\update.ps1 -Install
param([switch]$Install)
$repo = Split-Path -Parent $PSScriptRoot
if ($Install) {
  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName "Genki Lens update" -Action $action -Trigger $trigger -Force | Out-Null
  Write-Host "Installed: Genki Lens will update every hour."
}
git -C $repo pull --ff-only
