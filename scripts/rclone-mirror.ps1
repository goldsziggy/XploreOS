<#
.SYNOPSIS
  Mirrors the XploreOS repository tree to Google Drive (gdrive-backup:XploreOS/Repo) using rclone.
.DESCRIPTION
  Excludes .git/, node_modules/, target/, dist/, .cache/, build/, and output/.
  Requires the `gdrive-backup:` rclone remote to be authorized once via:
    rclone config reconnect gdrive-backup:
#>
[CmdletBinding()]
param(
  [string]$Remote = "gdrive-backup:XploreOS/Repo",
  [int]$Transfers = 4,
  [int]$Checkers = 8,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
  throw "rclone not found on PATH. Install rclone or add it to PATH."
}

$argsList = @(
  "sync",
  $RepoRoot,
  $Remote,
  "--exclude", ".git/**",
  "--exclude", "node_modules/**",
  "--exclude", "**/node_modules/**",
  "--exclude", "target/**",
  "--exclude", "**/target/**",
  "--exclude", "dist/**",
  "--exclude", "**/dist/**",
  "--exclude", ".cache/**",
  "--exclude", "**/.cache/**",
  "--exclude", "build/**",
  "--exclude", "output/**",
  "--exclude", ".env",
  "--exclude", ".env.*",
  "--exclude", "**/.env",
  "--exclude", "**/.env.*",
  "--exclude", "**/__pycache__/**",
  "--exclude", "*.pyc",
  "--transfers", "$Transfers",
  "--checkers", "$Checkers",
  "--stats", "10s",
  "--stats-one-line",
  "-v"
)

if ($DryRun) {
  $argsList += "--dry-run"
}

Write-Host "Mirroring $RepoRoot -> $Remote"
& rclone @argsList
if ($LASTEXITCODE -ne 0) {
  throw "rclone sync failed with exit code $LASTEXITCODE"
}
Write-Host "rclone mirror complete."
