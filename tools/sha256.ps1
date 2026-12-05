# Spocita kontrolni soucet (sha256) a velikost souboru pro launcher.json
# Pouziti: pravym na soubor -> Spustit pomoci PowerShellu, nebo:  powershell -File sha256.ps1 cesta\k\souboru.zip
param([string]$Soubor)
if (-not $Soubor) { $Soubor = Read-Host "Cesta k souboru" }
$h = (Get-FileHash -Algorithm SHA256 -LiteralPath $Soubor).Hash.ToLower()
$s = (Get-Item -LiteralPath $Soubor).Length
Write-Host ""
Write-Host "  `"sha256`": `"$h`","
Write-Host "  `"size`": $s"
Write-Host ""
Read-Host "Enter = konec"
