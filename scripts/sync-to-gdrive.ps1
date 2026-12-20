<#
.SYNOPSIS
  Syncs XploreOS repo snapshot (git archive HEAD) and key Markdown docs to Google Drive.
  Updates existing Drive file IDs in-place (preserving links/permissions) via .gdrive-sync.json.
.DESCRIPTION
  Uses the `gdrive` CLI when available (with automatic backoff on shared API rate limits).
  For a full unpacked 597-file browsable mirror, configure your own OAuth client in rclone:
    rclone config reconnect gdrive-backup:
    rclone sync . gdrive-backup:XploreOS/Repo --exclude ".git/**" --exclude "**/node_modules/**" --exclude "**/target/**" --exclude "**/dist/**"
#>
[CmdletBinding()]
param(
  [int]$MaxRetries = 6,
  [int]$InitialBackoffSec = 10
)

$ErrorActionPreference = "Stop"
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$ManifestPath = Join-Path $RepoRoot ".gdrive-sync.json"

if (-not (Get-Command gdrive -ErrorAction SilentlyContinue)) {
  $FallbackBin = Join-Path $env:USERPROFILE ".gemini\antigravity\bin"
  if (Test-Path (Join-Path $FallbackBin "gdrive.cmd")) {
    $env:PATH = "$FallbackBin;$env:PATH"
  } else {
    throw "gdrive CLI not found on PATH. Open Antigravity with the Google Drive plugin enabled."
  }
}

$Manifest = ([System.IO.File]::ReadAllText($ManifestPath, $Utf8NoBom)) | ConvertFrom-Json
if (-not $Manifest.docs) {
  $Manifest | Add-Member -NotePropertyName docs -NotePropertyValue ([pscustomobject]@{}) -Force
}

function Invoke-GdriveWithRetry {
  param([string[]]$GdriveArgs)
  $delay = $InitialBackoffSec
  $prevEap = $ErrorActionPreference
  for ($attempt = 1; $attempt -le $MaxRetries; $attempt++) {
    try {
      $ErrorActionPreference = "Continue"
      $out = & gdrive @GdriveArgs 2>&1 | Out-String
      $code = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $prevEap
    }
    if ($code -eq 0 -and $out -notmatch "RATE_LIMIT_EXCEEDED|rateLimitExceeded") {
      return $out.Trim()
    }
    if ($attempt -eq $MaxRetries) {
      throw "gdrive failed after $MaxRetries attempts: $out"
    }
    Write-Warning "Rate limited or transient error (attempt $attempt/$MaxRetries); retrying in ${delay}s..."
    Start-Sleep -Seconds $delay
    $delay = [Math]::Min(60, $delay * 2)
  }
}

function Sync-DriveFile {
  param(
    [string]$LocalPath,
    [string]$ParentId,
    [string]$ExistingId
  )
  if (-not (Test-Path $LocalPath)) {
    throw "Missing file: $LocalPath"
  }
  if ($ExistingId) {
    $null = Invoke-GdriveWithRetry @("mutate", "update", $ExistingId, $LocalPath)
    Write-Host "Updated in-place: $(Split-Path $LocalPath -Leaf) ($ExistingId)"
    return $ExistingId
  }
  $out = Invoke-GdriveWithRetry @("mutate", "upload", $LocalPath, "--parent", $ParentId)
  if ($out -match "ID:\s*([A-Za-z0-9_-]+)" -or $out -match "\(([A-Za-z0-9_-]{20,})\)") {
    $newId = $Matches[1]
    Write-Host "Uploaded new: $(Split-Path $LocalPath -Leaf) ($newId)"
    return $newId
  }
  Write-Warning "Could not parse uploaded ID from output: $out"
  return ""
}

# 1. Build clean git archive snapshot of HEAD
$TempZip = Join-Path ([System.IO.Path]::GetTempPath()) "xploreos-repo-latest.zip"
if (Test-Path $TempZip) { Remove-Item $TempZip -Force }
Push-Location $RepoRoot
try {
  $headSha = (git rev-parse --short HEAD).Trim()
  git archive --format=zip --output=$TempZip HEAD
} finally {
  Pop-Location
}
Write-Host "Built clean archive for commit $headSha ($([math]::Round((Get-Item $TempZip).Length/1MB, 2)) MB)"

# 2. Upload or update archive in XploreOS root folder
$Manifest.archiveFileId = Sync-DriveFile -LocalPath $TempZip -ParentId $Manifest.rootFolderId -ExistingId $Manifest.archiveFileId
Remove-Item $TempZip -Force -ErrorAction SilentlyContinue

# 3. Upload or update key Markdown docs in Docs subfolder
$DocPaths = @(
  "README.md",
  "docs/SPEC.md",
  "docs/SPEC-v0.3-xai-unification.md",
  "docs/GUIDE-PACKS.md",
  "docs/NEW-VOICE-LINES.md",
  "docs/TRUST-CERTIFICATE.md",
  ".agents/skills/xploreos-remote-desktop/SKILL.md"
)

foreach ($rel in $DocPaths) {
  $full = Join-Path $RepoRoot ($rel -replace "/", "\")
  if (-not (Test-Path $full)) { continue }
  $existing = $null
  if ($Manifest.docs.PSObject.Properties.Name -contains $rel) {
    $existing = $Manifest.docs.$rel
  }
  $id = Sync-DriveFile -LocalPath $full -ParentId $Manifest.docsFolderId -ExistingId $existing
  if ($id) {
    $Manifest.docs | Add-Member -NotePropertyName $rel -NotePropertyValue $id -Force
  }
}

$Manifest | Add-Member -NotePropertyName lastSyncedCommit -NotePropertyValue $headSha -Force
$Manifest | Add-Member -NotePropertyName lastSyncedAtUtc -NotePropertyValue ((Get-Date).ToUniversalTime().ToString("o")) -Force
$ManifestJson = ($Manifest | ConvertTo-Json -Depth 5).Replace("`r`n", "`n") + "`n"
[System.IO.File]::WriteAllText($ManifestPath, $ManifestJson, $Utf8NoBom)
Write-Host "Saved Drive manifest to $ManifestPath (synced commit $headSha)."
