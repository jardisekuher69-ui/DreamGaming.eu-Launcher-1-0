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
      if ($p.github) {
        # balicek z GitHub Releases (CLEO, Mod Loader): najde zip a rozbali ho tak, aby root_file byl v koreni
        $rel_api = "https://api.github.com/repos/$($p.github)/releases/" + $(if ($p.tag) { "tags/$($p.tag)" } else { "latest" })
        $r = Invoke-RestMethod -Uri $rel_api -Headers @{ "User-Agent" = "DreamGaming-Launcher-Build" }
        $asset = $r.assets | Where-Object { $_.name -like "*$($p.asset)" } | Select-Object -First 1
        if (-not $asset) { throw "v release $($r.tag_name) neni soubor $($p.asset)" }
        $raw = Join-Path $tmp "$($p.id)_raw.zip"
        Get-File $asset.browser_download_url $raw
        $rx = Join-Path $tmp "$($p.id)_x"
        Expand-Archive $raw -DestinationPath $rx -Force
        $rf = Get-ChildItem $rx -Recurse -File -Filter $p.root_file | Select-Object -First 1
        if (-not $rf) { throw "v archivu chybi $($p.root_file)" }
        Compress-Archive -Path (Join-Path $rf.DirectoryName "*") -DestinationPath $dest -Force
        Write-Host "  $($p.id): $($asset.name) z $($r.tag_name)"
      } else {
        # soubor z Release tohoto repozitare uz stahl workflow (gh release download) do .bundle-cache
        $cached = Join-Path $root (".bundle-cache/" + [System.IO.Path]::GetFileName($p.url))
        if (Test-Path $cached) { Write-Host "Z Release: $cached"; Copy-Item $cached $dest -Force }
        else { Get-File $p.url $dest }
      }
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
