# DreamGaming Launcher 2.1 – návod

Launcher pro hráče DreamGaming.eu (Windows). Hráč nainstaluje launcher, vybere složku s GTA San Andreas
a klikne na **Hrát**. SA-MP klient i open.mp klient jsou přímo v instalátoru, hráč nic nestahuje.

## Co je nového ve 2.1

- **Kontrola verze GTA** – launcher přečte z `gta_sa.exe` rok sestavení. Verze 1.0 (2005) je v pořádku,
  verze ze Steamu / Rockstar Launcheru (2014+) se ukáže červeně v Nastavení i dole v liště
  s návodem na downgrade (Jetpack Downgrader). Steam složka jen s `gta-sa.exe` se pozná taky.
- **Schování launcheru během hraní** – po kliknutí na Hrát se launcher minimalizuje, zastaví sníh,
  obnovování novinek i stavu serveru a po ukončení hry se sám vrátí. Dá se vypnout v Nastavení → Klient hry.
  Druhou hru najednou spustit nejde (tlačítko ukazuje „Hra běží“).
- **Automatické aktualizace** – když je v `launcher.json` vyšší verze, launcher nabídne „Aktualizovat“,
  stáhne nový instalátor, ověří jeho sha256 a spustí ho. Stahovat smí jen z GitHubu DreamGaming nebo z dreamgaming.eu.
- Zimní mód, CLEO a Mod Loader jsou pryč; odkazy YouTube, Instagram, Facebook, Discord a obchod.

## Co je nového ve 2.0

- Nový vzhled: menu vlevo, „Naposledy hráno“ s tlačítkem Hrát, 4 aktuální novinky, tmavá lišta dole, logo DG.
- **Novinky se berou z webu** – z `https://dreamgaming.eu/api/novinky.php` (tabulka `WEB_NEWS`, píšou se
  v administraci). Na kartě je obrázek, kategorie v barvě webu, perex a datum, „Zobrazit více…“ otevře článek.
- **SA-MP 0.3.7-R5 a open.mp klient v instalátoru.** Když ve složce hry SA-MP chybí, launcher ho tam sám
  nakopíruje (původní soubory zálohuje do `DreamGaming/backup/samp/`).
- Originální hra bez módů a CLEO – jen SA-MP a open.mp klient.
- Seznam serverů se záložkami Všechny / Oblíbené / Přidat IP, Nastavení se všemi volbami, okno Změnit nick.

## 1. Nahrání na GitHub

1. Na GitHubu vytvoř repozitář (může být soukromý) a nahraj do něj **celý obsah této složky**
   (i skrytou složku `.github`). Nejjednodušší je GitHub Desktop: *Add existing repository* → *Publish*.
2. Po nahrání se v záložce **Actions** sám spustí běh **Sestavení launcheru** (asi 10–15 minut).
3. Hotový instalátor najdeš v posledním běhu dole v **Artifacts → DreamGaming-Launcher-setup**
   (soubor `DreamGaming_Launcher_setup.exe` + `sha256.txt`).

Běh jde spustit i ručně: *Actions → Sestavení launcheru → Run workflow*.

## 2. Co se při sestavení stahuje (soubor `bundle.json`)

Skript `tools/prepare-bundle.ps1` na GitHubu stáhne a ověří kontrolní součty:

| Co | Odkud | Kontrola |
|---|---|---|
| SA-MP 0.3.7-R5 + společné soubory | `https://assets.open.mp/samp_clients.7z` | MD5 archivu i `samp.dll` |
| open.mp klient `omp-client.dll` | aktuální verze z `https://api.open.mp/launcher` | MD5 z API |

Od verze 2.1 launcher **nepoužívá žádné módy ani CLEO** – spouští originální hru jen se SA-MP a open.mp klientem.
Hráčům, kteří měli zimní mód ze starší verze, ho launcher při prvním spuštění sám vypne a smaže
(a vrátí zálohované soubory hry). Release se zimním módem v repozitáři už není potřeba a můžeš ho smazat.

## 3. Soubory na webu

`web/launcher/launcher.json` nahraj na `https://dreamgaming.eu/launcher/launcher.json`. Řídí:
- **verzi launcheru** (`launcher.version` + `download` + `sha256`) – když je vyšší, launcher nabídne aktualizaci
  (postup v kapitole 6),
- **zimní období** (`season`: od–do, `force` = `winter` / `off`),
- **odkazy** v menu a vpravo nahoře (`links`: web, vip, discord, youtube, instagram, facebook),

Novinky se v `launcher.json` už nepíšou – berou se z administrace webu.

## 4. Pozadí

Do `public/bg/` můžeš dát `home.jpg` a `home_winter.jpg` (1920×1080, screenshoty ze serveru).
Launcher je ztmaví pod obsahem. Bez nich je pozadí jednobarevné.

## 5. Licence

- Launcher je náš vlastní kód. Z open.mp launcheru se **nepřebírá žádný kód** – jeho licence (MPL 2.0
  s dodatkem o značce) zakazuje vydat upravenou verzi pod jiným jménem bez písemného svolení open.mp.
- **SA-MP klient a open.mp klient** se do instalátoru přibalují na základě vašeho svolení. Svolení si
  schovejte písemně (e-mail / zpráva od autorů).
- GTA San Andreas launcher neobsahuje – hráč potřebuje vlastní kopii verze 1.0.


## 6. Vydání nové verze (automatická aktualizace)

1. Zvyš verzi na třech místech: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`
   a `LAUNCHER_VERSION` v `src/config.ts` (např. `2.2.0`).
2. Nahraj změny na GitHub.
3. Na GitHubu: **Releases → Draft a new release → Choose a tag** → napiš `v2.2.0` → *Create new tag* →
   **Publish release**. Tím se spustí sestavení a za ~15 minut se do releasu sám přidá
   `DreamGaming_Launcher_setup.exe` a `sha256.txt`.
4. Otevři `sha256.txt` z releasu (nebo souhrn běhu v Actions) a zkopíruj kontrolní součet.
5. V `launcher.json` na webu nastav `launcher.version` na novou verzi a `launcher.sha256` na ten součet. Nahraj na web.
6. Hráčům se při dalším spuštění launcheru objeví okno **Nová verze launcheru → Aktualizovat**.

Pořadí je důležité: `launcher.json` na webu měň až když je release hotový. Bez platného `sha256`
launcher nic sám neinstaluje – jen otevře odkaz ke stažení v prohlížeči.
