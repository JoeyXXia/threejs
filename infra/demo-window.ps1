param(
  [Parameter(Mandatory = $true)][string] $EnvFile,
  [ValidateRange(10, 3600)][int] $Seconds = 1800
)

# Disposable, loopback-only candidate. Never reuse a named deployment or an
# existing volume: expiry permanently discards this new synthetic environment.
$ErrorActionPreference = 'Stop'
$project = 'warehouse-window-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$config = Join-Path $PSScriptRoot 'demo.compose.yaml'
$dc = @('--env-file', (Resolve-Path -LiteralPath $EnvFile).Path, '-f', $config, '-p', $project)
function Compose {
  & docker compose @dc @args
  if ($LASTEXITCODE -ne 0) { throw "Disposable candidate command failed: $($args[0])" }
}

"Disposable candidate: $project"
try {
  Compose build init web
  Compose up -d --wait --wait-timeout 100 --no-build
  $deadline = [DateTimeOffset]::UtcNow.AddSeconds($Seconds)
  "Healthy; expires at $($deadline.ToString('o'))"
  $elapsed = [Diagnostics.Stopwatch]::StartNew()
  while ($elapsed.Elapsed.TotalSeconds -lt $Seconds) { Start-Sleep -Milliseconds 200 }
} finally {
  # Both volumes are project-scoped, declared non-external, and created by
  # this exact invocation. Never pass an operator's project name here.
  Compose down --volumes
}
