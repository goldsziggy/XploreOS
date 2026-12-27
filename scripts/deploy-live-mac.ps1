param(
  [string]$HostIp = "192.168.1.156",
  [string]$User = "parentadmin",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
try {
  if (-not $SkipBuild) {
    Write-Host "[1/4] Building XploreOS v0.3 monorepo..."
    pnpm -r build
    if ($LASTEXITCODE -ne 0) { throw "pnpm -r build failed" }
  }

  $stageDir = Join-Path $env:TEMP "xploreos-v03-stage"
  $archivePath = Join-Path $env:TEMP "xploreos-v03-live.tar.gz"
  if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
  if (Test-Path $archivePath) { Remove-Item -Force $archivePath }

  Write-Host "[2/4] Staging v0.3 release bundle..."
  New-Item -ItemType Directory -Force -Path `
    "$stageDir\agent", `
    "$stageDir\agent-extra-modules", `
    "$stageDir\shared", `
    "$stageDir\grok-bot-cli", `
    "$stageDir\parent-dashboard", `
    "$stageDir\shell-dist", `
    "$stageDir\assets", `
    "$stageDir\plymouth\xploreos", `
    "$stageDir\starter-games-overlay", `
    "$stageDir\runners", `
    "$stageDir\etc\sway", `
    "$stageDir\etc\keyd", `
    "$stageDir\etc\nftables", `
    "$stageDir\etc\pam.d", `
    "$stageDir\etc\modprobe.d", `
    "$stageDir\etc\NetworkManager\conf.d", `
    "$stageDir\etc\modules-load.d", `
    "$stageDir\etc\udev\rules.d", `
    "$stageDir\etc\bluetooth", `
    "$stageDir\etc\sysctl.d", `
    "$stageDir\etc\systemd\system", `
    "$stageDir\etc\chromium\policies\managed" | Out-Null

  Copy-Item -Recurse -Force "packages\xploreos-agent\dist" "$stageDir\agent\dist"
  Copy-Item -Force "packages\xploreos-agent\package.json" "$stageDir\agent\package.json"
  if (Test-Path "packages\xploreos-agent\skill-packs") {
    Copy-Item -Recurse -Force "packages\xploreos-agent\skill-packs" "$stageDir\agent\skill-packs"
  }
  if (Test-Path "packages\xploreos-agent\assets\ocr") {
    New-Item -ItemType Directory -Force -Path "$stageDir\agent\assets" | Out-Null
    Copy-Item -Recurse -Force "packages\xploreos-agent\assets\ocr" "$stageDir\agent\assets\ocr"
  }
  if (Test-Path "packages\xploreos-agent\scripts") {
    Copy-Item -Recurse -Force "packages\xploreos-agent\scripts" "$stageDir\agent\scripts"
  }
  Copy-Item -Recurse -Force "packages\shared\dist" "$stageDir\shared\dist"
  Copy-Item -Force "packages\shared\package.json" "$stageDir\shared\package.json"
  Copy-Item -Recurse -Force "packages\xploreos-agent\node_modules\grok-bot-cli\dist" "$stageDir\grok-bot-cli\dist"
  Copy-Item -Force "packages\xploreos-agent\node_modules\grok-bot-cli\package.json" "$stageDir\grok-bot-cli\package.json"
  # Stage pure-JS/WASM runtime deps (pdf-lib, tesseract.js, heic-convert, @tesseract.js-data/eng) & transitive deps
  node -e "
    const fs = require('fs'), path = require('path');
    const seen = new Set();
    const outRoot = process.argv[1];
    const agentNodeModules = path.resolve('packages/xploreos-agent/node_modules');
    const rootNodeModules = path.resolve('node_modules');
    function copyPkg(pkgDir) {
      const real = fs.realpathSync(pkgDir);
      if (seen.has(real)) return;
      seen.add(real);
      const pkgJson = JSON.parse(fs.readFileSync(path.join(real, 'package.json'), 'utf8'));
      const dest = path.join(outRoot, ...pkgJson.name.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(real, dest, { recursive: true, dereference: true });
      const deps = Object.keys(pkgJson.dependencies || {});
      for (const dep of deps) {
        let cur = real;
        let found = null;
        for (let i = 0; i < 6; i++) {
          const cand = path.join(cur, 'node_modules', ...dep.split('/'));
          if (fs.existsSync(cand)) { found = cand; break; }
          const parent = path.dirname(cur);
          if (parent === cur) break;
          cur = parent;
        }
        if (!found) {
          for (const base of [agentNodeModules, rootNodeModules]) {
            const cand = path.join(base, ...dep.split('/'));
            if (fs.existsSync(cand)) { found = cand; break; }
          }
        }
        if (found) copyPkg(found);
      }
    }
    for (const rootPkg of ['pdf-lib', 'tesseract.js', 'heic-convert', '@tesseract.js-data/eng']) {
      const p = path.join(agentNodeModules, ...rootPkg.split('/'));
      if (fs.existsSync(p)) copyPkg(p);
    }
  " "$stageDir\agent-extra-modules"
  if ($LASTEXITCODE -ne 0) { throw "Failed to stage pure-JS/WASM agent dependencies" }
  Copy-Item -Recurse -Force "packages\parent-dashboard\dist" "$stageDir\parent-dashboard\dist"
  Copy-Item -Recurse -Force "packages\xploreos-shell\dist\*" "$stageDir\shell-dist\"
  Copy-Item -Recurse -Force "packages\xploreos-shell\public\assets\*" "$stageDir\assets\"
  if (Test-Path "os\usr\share\plymouth\themes\xploreos") {
    Copy-Item -Recurse -Force "os\usr\share\plymouth\themes\xploreos\*" "$stageDir\plymouth\xploreos\"
  }
  # Stage _sdk and ALL 12 starter games (skip huge 'guides' voice packs already in /usr/share/xploreos/starter-games/guides/)
  Get-ChildItem -Path "packages\starter-games" -Force | Where-Object { $_.Name -ne "guides" } | ForEach-Object {
    Copy-Item -Recurse -Force $_.FullName "$stageDir\starter-games-overlay\"
  }
  Copy-Item -Recurse -Force "os\runners\*" "$stageDir\runners\"
  Copy-Item -Force "os\etc\sway\config" "$stageDir\etc\sway\config"
  Copy-Item -Force "os\etc\keyd\*.conf" "$stageDir\etc\keyd\"
  Copy-Item -Force "os\etc\nftables\xploreos-sandbox.nft" "$stageDir\etc\nftables\xploreos-sandbox.nft"
  Copy-Item -Force "os\etc\chromium\policies\managed\xploreos.json" "$stageDir\etc\chromium\policies\managed\xploreos.json"
  Copy-Item -Force "os\etc\pam.d\greetd-greeter" "$stageDir\etc\pam.d\greetd-greeter"
  Copy-Item -Force "os\etc\modprobe.d\brcmfmac.conf" "$stageDir\etc\modprobe.d\brcmfmac.conf"
  Copy-Item -Force "os\etc\modprobe.d\xploreos-audio.conf" "$stageDir\etc\modprobe.d\xploreos-audio.conf"
  Copy-Item -Force "os\etc\NetworkManager\conf.d\90-xploreos-wifi-powersave.conf" "$stageDir\etc\NetworkManager\conf.d\90-xploreos-wifi-powersave.conf"
  Copy-Item -Force "os\etc\modules-load.d\xploreos-gamepads.conf" "$stageDir\etc\modules-load.d\xploreos-gamepads.conf"
  Copy-Item -Force "os\etc\modules-load.d\xploreos-thermal.conf" "$stageDir\etc\modules-load.d\xploreos-thermal.conf"
  Copy-Item -Force "os\etc\mbpfan.conf" "$stageDir\etc\mbpfan.conf"
  Copy-Item -Force "os\etc\udev\rules.d\71-xploreos-gamepads.rules" "$stageDir\etc\udev\rules.d\71-xploreos-gamepads.rules"
  Copy-Item -Force "os\etc\bluetooth\main.conf" "$stageDir\etc\bluetooth\main.conf"
  Copy-Item -Force "os\etc\sysctl.d\90-xploreos-net.conf" "$stageDir\etc\sysctl.d\90-xploreos-net.conf"
  Copy-Item -Force "os\etc\sysctl.d\90-xploreos-vm.conf" "$stageDir\etc\sysctl.d\90-xploreos-vm.conf"
  Copy-Item -Force "os\etc\systemd\system\xploreos-acpi.service" "$stageDir\etc\systemd\system\xploreos-acpi.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-prochot-guard.service" "$stageDir\etc\systemd\system\xploreos-prochot-guard.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-prochot-resume.service" "$stageDir\etc\systemd\system\xploreos-prochot-resume.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-wifi-suspend.service" "$stageDir\etc\systemd\system\xploreos-wifi-suspend.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-fand.service" "$stageDir\etc\systemd\system\xploreos-fand.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-grokbot-app.service" "$stageDir\etc\systemd\system\xploreos-grokbot-app.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-agent.service" "$stageDir\etc\systemd\system\xploreos-agent.service"
  Copy-Item -Force "os\etc\systemd\system\xploreos-firstboot.service" "$stageDir\etc\systemd\system\xploreos-firstboot.service"

  # Normalize LF line endings strictly as UTF-8 without BOM on all staged scripts & config files
  $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  Get-ChildItem "$stageDir\runners", "$stageDir\etc" -Recurse -File | ForEach-Object {
    $raw = [System.IO.File]::ReadAllText($_.FullName, $Utf8NoBom)
    $lf = $raw.Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText($_.FullName, $lf, $Utf8NoBom)
  }
  Get-ChildItem "$stageDir\plymouth" -Recurse -File -Include "*.plymouth", "*.script" | ForEach-Object {
    $raw = [System.IO.File]::ReadAllText($_.FullName, $Utf8NoBom)
    $lf = $raw.Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText($_.FullName, $lf, $Utf8NoBom)
  }

  # Also normalize LF strictly as UTF-8 without BOM on install-live-mac.sh + scripts/lib/*.sh
  $installShLocal = Join-Path $env:TEMP "install-live-mac.sh"
  $installRaw = [System.IO.File]::ReadAllText((Join-Path $repoRoot "scripts\install-live-mac.sh"), $Utf8NoBom).Replace("`r`n", "`n")
  [System.IO.File]::WriteAllText($installShLocal, $installRaw, $Utf8NoBom)

  $installLibLocal = Join-Path $env:TEMP "xploreos-install-lib"
  if (Test-Path $installLibLocal) { Remove-Item -Recurse -Force $installLibLocal }
  New-Item -ItemType Directory -Force -Path $installLibLocal | Out-Null
  Get-ChildItem (Join-Path $repoRoot "scripts\lib") -File -Filter "*.sh" | ForEach-Object {
    $libRaw = [System.IO.File]::ReadAllText($_.FullName, $Utf8NoBom).Replace("`r`n", "`n")
    [System.IO.File]::WriteAllText((Join-Path $installLibLocal $_.Name), $libRaw, $Utf8NoBom)
  }

  Write-Host "[3/4] Packing tarball -> $archivePath"
  tar.exe -czf $archivePath -C $stageDir .
  if ($LASTEXITCODE -ne 0) { throw "tar failed" }

  Write-Host "[4/4] Uploading archive & installer to ${User}@${HostIp}:/tmp/"
  scp -o ConnectTimeout=8 -o BatchMode=yes $archivePath "${User}@${HostIp}:/tmp/xploreos-v03-live.tar.gz"
  if ($LASTEXITCODE -ne 0) { throw "scp archive upload to ${HostIp} failed (exit $LASTEXITCODE)" }
  scp -o ConnectTimeout=8 -o BatchMode=yes $installShLocal "${User}@${HostIp}:/tmp/install-live-mac.sh"
  if ($LASTEXITCODE -ne 0) { throw "scp installer upload to ${HostIp} failed (exit $LASTEXITCODE)" }
  ssh -o ConnectTimeout=8 -o BatchMode=yes "${User}@${HostIp}" "mkdir -p /tmp/lib"
  if ($LASTEXITCODE -ne 0) { throw "ssh mkdir /tmp/lib on ${HostIp} failed (exit $LASTEXITCODE)" }
  scp -o ConnectTimeout=8 -o BatchMode=yes "$installLibLocal\*.sh" "${User}@${HostIp}:/tmp/lib/"
  if ($LASTEXITCODE -ne 0) { throw "scp installer lib upload to ${HostIp} failed (exit $LASTEXITCODE)" }
  Write-Host "Uploaded! Run on Mac: sudo bash /tmp/install-live-mac.sh /tmp/xploreos-v03-live.tar.gz"
} finally {
  Pop-Location
}
