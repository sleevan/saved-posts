# Stops automatic Reddit import and deletes the stored feed link and token.
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
Unregister-ScheduledTask -TaskName 'Saved posts - Reddit import' -Confirm:$false -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path $dir 'config.json') -ErrorAction SilentlyContinue
Write-Host 'Automatic import removed.'
