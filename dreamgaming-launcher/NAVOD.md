# DreamGaming Launcher 2.0 – návod

Launcher pro hráče DreamGaming.eu (Windows). Hráč nainstaluje launcher, vybere složku s GTA San Andreas
a klikne na **Hrát**. SA-MP klient, open.mp klient i zimní mód jsou přímo v instalátoru, hráč nic nestahuje.

## Co je nového ve 2.0

- Nový vzhled: menu vlevo, „Naposledy hráno“ s tlačítkem Hrát, 4 aktuální novinky, tmavá lišta dole, logo DG.
- **Novinky se berou z webu** – z `https://dreamgaming.eu/api/novinky.php` (tabulka `WEB_NEWS`, píšou se
  v administraci). Na kartě je obrázek, kategorie v barvě webu, perex a datum, „Zobrazit více…“ otevře článek.
- **SA-MP 0.3.7-R5 a open.mp klient v instalátoru.** Když ve složce hry SA-MP chybí, launcher ho tam sám
  nakopíruje (původní soubory zálohuje do `DreamGaming/backup/samp/`).
- **Zimní mód v instalátoru** (i CLEO a Mod Loader). V zimě se sám nainstaluje a zapne – jen na DreamGaming.eu.
- Seznam serverů se záložkami Všechny / Oblíbené / Přidat IP, Nastavení se všemi volbami, okno Změnit nick.

## 1. Nahrání na GitHub

1. Na GitHubu vytvoř repozitář (může být soukromý) a nahraj do něj **celý obsah této složky**
   (i skrytou složku `.github`). Nejjednodušší je GitHub Desktop: *Add existing repository* → *Publish*.
2. Po nahrání se v záložce **Actions** sám spustí běh **Sestavení launcheru** (asi 10–15 minut).
3. Hotový instalátor najdeš v posledním běhu dole v **Artifacts → DreamGaming-Launcher-setup**
   (soubor `DreamGaming Launcher_2.0.0_x64-setup.exe`, kolem 300 MB).

Běh jde spustit i ručně: *Actions → Sestavení launcheru → Run workflow*.

## 2. Co se při sestavení stahuje (soubor `bundle.json`)

Skript `tools/prepare-bundle.ps1` na GitHubu stáhne a ověří kontrolní součty:

| Co | Odkud | Kontrola |
|---|---|---|
| SA-MP 0.3.7-R5 + společné soubory | `https://assets.open.mp/samp_clients.7z` | MD5 archivu i `samp.dll` |
| open.mp klient `omp-client.dll` | aktuální verze z `https://api.open.mp/launcher` | MD5 z API |
| Zimní mód | `https://dreamgaming.eu/launcher/mods/dg_zima_1.0.zip` | SHA256 (už vyplněné) |
| CLEO | `https://dreamgaming.eu/launcher/base/cleo.zip` | volitelně SHA256 |
| Mod Loader | GitHub `thelink2012/modloader` v0.3.7 | volitelně SHA256 |

- **Zimní mód musí být nahraný na webu** na adrese výše, jinak sestavení skončí chybou.
- CLEO a Mod Loader jsou nepovinné: když se nestáhnou, launcher si je při instalaci zimního módu stáhne
  z webu podle `launcher.json`.
- Nová verze zimního módu: nahraj zip na web, v `bundle.json` přepiš `url`, `version` a `sha256`
  (spočítáš ho `tools/sha256.ps1`) a nahraj změnu na GitHub – sestaví se nový instalátor.

## 3. Soubory na webu

`web/launcher/launcher.json` nahraj na `https://dreamgaming.eu/launcher/launcher.json`. Řídí:
- **verzi launcheru** (`launcher.version` + `download`) – když je vyšší, launcher hráči ukáže, že je nová verze,
- **zimní období** (`season`: od–do, `force` = `winter` / `off`),
- **odkazy** v menu a vpravo nahoře (`links`: web, vip, discord, youtube, instagram, facebook),
- další módy, které nejsou v instalátoru (stáhnou se z webu).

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
