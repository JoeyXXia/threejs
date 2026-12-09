param([ValidateRange(30, 55)][int] $Minutes = 30)

# Start a fresh isolated QA environment on 18448 before invoking this script.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$case = 'day-48-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$folder = New-Item -ItemType Directory -Path (Join-Path $root "output/playwright/$case") -Force
$browserScript = Join-Path $PSScriptRoot 'browser-checks/day48-soak-cycle.js'
if ((Invoke-WebRequest 'http://127.0.0.1:18448/api/health' -NoProxy -TimeoutSec 5).StatusCode -ne 200) {
  throw 'Day48 QA API is not ready through the web proxy'
}

$proxyBefore = @{}
foreach ($key in @('NO_PROXY', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY')) {
  $proxyBefore[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}
$env:NO_PROXY = '127.0.0.1,localhost'
$env:HTTP_PROXY = ''; $env:HTTPS_PROXY = ''; $env:ALL_PROXY = ''
$duration = $Minutes * 60
Push-Location -LiteralPath $folder.FullName
try {
  npx --yes --package @playwright/cli playwright-cli "-s=$case" open 'http://127.0.0.1:18448' --browser chrome *> open.log
  if ($LASTEXITCODE -ne 0) { throw 'Could not open isolated Chrome' }
  [DateTimeOffset]::UtcNow.ToString('o') | Set-Content start.txt
  $timer = [Diagnostics.Stopwatch]::StartNew()
  for ($round = 1; ; $round++) {
    $file = "cycle-$round.log"
    npx --yes --package @playwright/cli playwright-cli "-s=$case" run-code --filename $browserScript *> $file
    if ($LASTEXITCODE -ne 0) { throw "Soak cycle failed: $file" }
    $sample = (Select-String -LiteralPath $file -Pattern '^\{"capturedAt"').Line
    if (-not $sample) { throw "Soak cycle returned no verified measurements: $file" }
    $data = $sample | ConvertFrom-Json -AsHashtable
    $data['elapsedSeconds'] = [Math]::Round($timer.Elapsed.TotalSeconds, 2)
    $data | ConvertTo-Json -Compress | Add-Content samples.ndjson
    if ($timer.Elapsed.TotalSeconds -ge $duration) { break }
    $until = [Math]::Min($duration, $round * 180)
    while ($timer.Elapsed.TotalSeconds -lt $until) { Start-Sleep -Seconds 1 }
  }
  [DateTimeOffset]::UtcNow.ToString('o') | Set-Content end.txt
  $folder.FullName
} finally {
  try { npx --yes --package @playwright/cli playwright-cli "-s=$case" close > $null }
  finally {
    Pop-Location
    foreach ($key in $proxyBefore.Keys) { [Environment]::SetEnvironmentVariable($key, $proxyBefore[$key], 'Process') }
  }
}
