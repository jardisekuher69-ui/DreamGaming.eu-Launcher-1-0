# Pripravi slozku src-tauri/bundle pro instalator: SA-MP klient, open.mp klient, CLEO, Mod Loader, zimni mod.
# Spousti ho GitHub Actions pred sestavenim (pwsh). Vse se overuje kontrolnim souctem.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$cfg = Get-Content (Join-Path $root "bundle.json") -Raw | ConvertFrom-Json
$out = Join-Path $root "src-tauri/bundle"
$tmp = Join-Path $root ".bundle-tmp"
New-Item -ItemType Directory -Force -Path $out, $tmp | Out-Null
Get-ChildItem $out -Exclude README.txt | Remove-Item -Recurse -Force

$manifest = [ordered]@{ samp_version = ""; omp_version = ""; base = @{}; mods = @{}; sha256 = @{} }

function Get-File($url, $dest) {
  Write-Host "Stahuji $url"
  Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -Headers @{ "User-Agent" = "DreamGaming-Launcher-Build" }
}
function Md5($p) { (Get-FileHash $p -Algorithm MD5).Hash.ToLower() }
function Sha($p) { (Get-FileHash $p -Algorithm SHA256).Hash.ToLower() }
function Add-Sha($rel) { $manifest.sha256[$rel] = Sha (Join-Path $out $rel) }

# ---------------- SA-MP klient (archiv vsech verzi od open.mp, vezme se 0.3.7-R5 + spolecne soubory)
$s = $cfg.samp
$arch = Join-Path $tmp "samp_clients.7z"
Get-File $s.url $arch
if ((Md5 $arch) -ne $s.md5) { throw "samp_clients.7z: nesedi kontrolni soucet (MD5). Archiv se zmenil - zkontroluj bundle.json." }
$ex = Join-Path $tmp "samp"
& 7z x $arch "-o$ex" -y | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Rozbaleni samp_clients.7z selhalo" }
$verDir = Get-ChildItem $ex -Directory -Recurse | Where-Object { $_.Name -eq $s.version } | Select-Object -First 1
$sharedDir = Get-ChildItem $ex -Directory -Recurse | Where-Object { $_.Name -eq "shared" } | Select-Object -First 1
if (-not $verDir -or -not $sharedDir) { throw "V samp_clients.7z chybi slozka $($s.version) nebo shared" }
$dll = Join-Path $verDir.FullName "samp.dll"
if ((Md5 $dll) -ne $s.samp_dll_md5) { throw "samp.dll $($s.version): nesedi kontrolni soucet (MD5)" }
$sampOut = Join-Path $out "samp"
New-Item -ItemType Directory -Force -Path (Join-Path $sampOut $s.version) | Out-Null
Copy-Item (Join-Path $verDir.FullName "*") (Join-Path $sampOut $s.version) -Recurse -Force
Copy-Item $sharedDir.FullName (Join-Path $sampOut "shared") -Recurse -Force
# rcon.exe a ladici nastroje hraci nepotrebuji
Get-ChildItem $sampOut -Recurse -Include "rcon.exe", "samp_debug.exe" | Remove-Item -Force -ErrorAction SilentlyContinue
$manifest.samp_version = $s.version
Add-Sha "samp/$($s.version)/samp.dll"

# ---------------- open.mp klient (aktualni verze z api.open.mp)
$u = Invoke-RestMethod -Uri $cfg.omp.api -Headers @{ "User-Agent" = "DreamGaming-Launcher-Build" }
$dl = $u.ompPluginDownload; $sum = $u.ompPluginChecksum; $ver = $u.version
if ((-not $dl) -and $u.versions -and $u.version) {
  $vi = $u.versions.($u.version); $dl = $vi.ompPluginDownload; $sum = $vi.ompPluginChecksum
}
if (-not $dl) { throw "api.open.mp nevratilo adresu omp-client.dll" }
New-Item -ItemType Directory -Force -Path (Join-Path $out "omp") | Out-Null
$omp = Join-Path $out "omp/omp-client.dll"
Get-File $dl $omp
if ($sum -and ((Md5 $omp) -ne $sum.ToLower())) { throw "omp-client.dll: nesedi kontrolni soucet (MD5)" }
$manifest.omp_version = "$ver"
Add-Sha "omp/omp-client.dll"

# ---------------- CLEO, Mod Loader, mody
foreach ($grp in @(@{ name = "base"; list = $cfg.base }, @{ name = "mods"; list = $cfg.mods })) {
  New-Item -ItemType Directory -Force -Path (Join-Path $out $grp.name) | Out-Null
  foreach ($p in $grp.list) {
    $rel = "$($grp.name)/$($p.id).zip"
    $dest = Join-Path $out $rel
    try {
      Get-File $p.url $dest
      if ($p.sha256 -and ((Sha $dest) -ne $p.sha256.ToLower())) { throw "nesedi kontrolni soucet (SHA256)" }
      if ($grp.name -eq "base") { $manifest.base[$p.id] = $p.version } else { $manifest.mods[$p.id] = $p.version }
      Add-Sha $rel
    } catch {
      Remove-Item $dest -Force -ErrorAction SilentlyContinue
      if ($p.required) { throw "$($p.id): $($_.Exception.Message) ($($p.url))" }
      Write-Warning "$($p.id) se nepribali ($($_.Exception.Message)) - launcher ho stahne z webu podle launcher.json"
    }
  }
}

$manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $out "manifest.json") -Encoding UTF8
Remove-Item $tmp -Recurse -Force
Write-Host "Hotovo:"
Get-ChildItem $out -Recurse -File | ForEach-Object { "{0,12:N0}  {1}" -f $_.Length, $_.FullName.Substring($out.Length + 1) }
