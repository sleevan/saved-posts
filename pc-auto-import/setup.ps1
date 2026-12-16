# One-time setup: stores your feed link and GitHub token (encrypted for your Windows account only)
# and schedules import-reddit.ps1 to run every 3 hours.
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
function Plain($secure) { $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) } }
Write-Host ''
Write-Host 'Saved posts - automatic Reddit import setup' -ForegroundColor Cyan
Write-Host 'Your entries are hidden as you paste them, and stored encrypted for your Windows account only.'
Write-Host ''
$feed = Read-Host -AsSecureString '1) Paste your Reddit saved RSS link (old.reddit.com/prefs/feeds, "saved" row) and press Enter'
if ((Plain $feed) -notmatch '^https://(old|www)\.reddit\.com/.*feed=') { Write-Host 'That does not look like the saved feed link. Nothing was changed.' -ForegroundColor Red; exit 1 }
$token = Read-Host -AsSecureString '2) Paste your GitHub token for saved-posts (the same one the app uses is fine) and press Enter'
if (-not (Plain $token)) { Write-Host 'No token entered. Nothing was changed.' -ForegroundColor Red; exit 1 }
$cfg = [ordered]@{ owner = 'sleevan'; repo = 'saved-posts'; feed = (ConvertFrom-SecureString $feed); token = (ConvertFrom-SecureString $token) }
$cfg | ConvertTo-Json | Set-Content -Path (Join-Path $dir 'config.json') -Encoding UTF8

$script = Join-Path $dir 'import-reddit.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
$every3h = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 3) -RepetitionDuration (New-TimeSpan -Days 3650)
$atLogon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName 'Saved posts - Reddit import' -Action $action -Trigger @($every3h, $atLogon) -Settings $settings -Description 'Fetches newly saved Reddit posts for the Saved posts app.' -Force | Out-Null
Write-Host ''
Write-Host 'Scheduled to run every 3 hours and when you sign in. Running it once now...' -ForegroundColor Cyan
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
Write-Host ''
Write-Host 'Done. You can close this window.' -ForegroundColor Green
