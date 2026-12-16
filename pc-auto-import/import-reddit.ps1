# Fetches your private Reddit "saved" feed and puts it in your saved-posts GitHub repo
# (data/reddit-feed.json on the sync-data branch). The app adds the new posts next time it opens.
# Runs every 3 hours from Windows Task Scheduler. Set up with "Set up auto-import.cmd".
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$log = Join-Path $dir 'last-run.log'
function Log($msg) { $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg"; Write-Host $line; Add-Content -Path $log -Value $line -Encoding UTF8 }
function Reveal($s) {
  if ($env:SP_TEST) { return $s }
  $secure = ConvertTo-SecureString $s
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}
try {
  $cfgPath = Join-Path $dir 'config.json'
  if (-not (Test-Path $cfgPath)) { throw 'Not set up yet. Run "Set up auto-import.cmd" first.' }
  $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
  $feed = Reveal $cfg.feed
  $token = Reveal $cfg.token
  $api = if ($env:SP_GITHUB_API) { $env:SP_GITHUB_API } else { 'https://api.github.com' }

  # Use the JSON version of the feed link, newest 100 saves.
  $u = [UriBuilder]$feed
  if (-not $env:SP_TEST -and $u.Host -notmatch '(^|\.)reddit\.com$') { throw 'The saved link is not a reddit.com link.' }
  $u.Path = $u.Path -replace 'saved(\.rss|\.json)?/?$', 'saved.json'
  $q = ($u.Query.TrimStart('?') -split '&' | Where-Object { $_ -and $_ -notmatch '^(limit|raw_json)=' }) + 'limit=100' + 'raw_json=1'
  $u.Query = ($q -join '&')
  $resp = Invoke-WebRequest -Uri $u.Uri -UseBasicParsing -Headers @{ 'User-Agent' = 'saved-posts-sync/1.0 (personal saved-post organiser)' }
  $text = [Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())
  $listing = $text | ConvertFrom-Json

  # Keep only what the app needs.
  $children = @()
  foreach ($c in $listing.data.children) {
    if ($c.kind -ne 't1' -and $c.kind -ne 't3') { continue }
    $d = $c.data
    $children += [ordered]@{ kind = $c.kind; data = [ordered]@{
      name = $d.name; subreddit = $d.subreddit; title = $d.title; link_title = $d.link_title; permalink = $d.permalink
      url = $d.url; body = $d.body; selftext = $d.selftext; created_utc = $d.created_utc } }
  }
  $ids = ($children | ForEach-Object { $_.data.name }) -join ','

  $h = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28'; 'User-Agent' = 'saved-posts-sync' }
  $repoApi = "$api/repos/$($cfg.owner)/$($cfg.repo)"
  $path = 'data/reddit-feed.json'
  $sha = $null
  try {
    $cur = Invoke-RestMethod -Uri "$repoApi/contents/$path`?ref=sync-data" -Headers $h
    $sha = $cur.sha
    $old = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($cur.content -replace '\s', ''))) | ConvertFrom-Json
    $oldIds = ($old.feed.data.children | ForEach-Object { $_.data.name }) -join ','
    if ($oldIds -eq $ids) { Log "No new saves ($($children.Count) in the feed)."; exit 0 }
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -eq 404) {
      try { Invoke-RestMethod -Uri "$repoApi/git/ref/heads/sync-data" -Headers $h | Out-Null } catch { throw 'Turn on sync in the app first (Backup & storage > Set up sync).' }
    } elseif ($code -eq 401) { throw 'GitHub did not accept the token. It may have expired: run the setup again with a new one.' }
    else { throw }
  }

  $doc = [ordered]@{ fetched_at = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'); feed = [ordered]@{ data = [ordered]@{ children = $children } } }
  $json = $doc | ConvertTo-Json -Depth 8 -Compress
  $body = [ordered]@{ message = 'Fetch saved Reddit feed'; branch = 'sync-data'; content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)) }
  if ($sha) { $body.sha = $sha }
  Invoke-RestMethod -Method Put -Uri "$repoApi/contents/$path" -Headers $h -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))) | Out-Null
  Log "Sent $($children.Count) saved items to GitHub. The app will add any new ones when it opens."
} catch {
  Log "Problem: $($_.Exception.Message)"
  exit 1
}
