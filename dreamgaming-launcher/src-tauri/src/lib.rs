// DreamGaming.eu Launcher - prikazy pro rozhrani
mod bundle;
mod config;
mod game;
mod mods;
mod query;

use config::Settings;
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

fn res_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().resource_dir().map_err(|e| e.to_string())
}

fn cfg_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

fn gta_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let s = config::load(&cfg_dir(app)?);
    if s.gta_dir.is_empty() || !PathBuf::from(&s.gta_dir).join("gta_sa.exe").is_file() {
        return Err("Nejdřív v Nastavení vyber složku s GTA San Andreas.".into());
    }
    Ok(PathBuf::from(s.gta_dir))
}

#[tauri::command]
fn get_settings(app: AppHandle) -> Result<Settings, String> {
    let mut s = config::load(&cfg_dir(&app)?);
    if s.gta_dir.is_empty() {
        if let Some(d) = game::detect_gta_dir() {
            s.gta_dir = d;
        }
    }
    Ok(s)
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    config::save(&cfg_dir(&app)?, &settings)
}

#[tauri::command]
fn game_status(dir: String) -> game::GameStatus {
    game::status(&dir)
}

#[tauri::command]
async fn query_server(address: String, details: bool) -> Result<query::ServerInfo, String> {
    tauri::async_runtime::spawn_blocking(move || query::query(&address, details))
        .await
        .map_err(|e| e.to_string())?
}

/// Stav vice serveru najednou (oblibene) - kazdy ve vlastnim vlakne
#[tauri::command]
async fn query_many(addresses: Vec<String>) -> Result<Vec<query::ServerInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let handles: Vec<_> = addresses
            .into_iter()
            .take(64)
            .map(|a| {
                std::thread::spawn(move || {
                    query::query(&a, false).unwrap_or(query::ServerInfo { address: a, ..Default::default() })
                })
            })
            .collect();
        handles.into_iter().filter_map(|h| h.join().ok()).collect()
    })
    .await
    .map_err(|e| e.to_string())
}

/// JSON z internetu (manifest DreamGaming.eu, seznam serveru open.mp) - jen https
#[tauri::command]
async fn fetch_json(url: String) -> Result<serde_json::Value, String> {
    if !url.starts_with("https://") {
        return Err("Povolené jsou jen adresy https://".into());
    }
    let client = reqwest::Client::builder()
        .user_agent("DreamGaming-Launcher")
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    let r = client.get(&url).send().await.map_err(|e| format!("Nelze načíst {}: {}", url, e))?;
    if !r.status().is_success() {
        return Err(format!("{} vrátil chybu {}", url, r.status()));
    }
    r.json::<serde_json::Value>().await.map_err(|e| format!("Neplatná data z {}: {}", url, e))
}

#[derive(Serialize, Clone)]
struct Progress {
    id: String,
    done: u64,
    total: u64,
    phase: String,
}

/// Stazeni a instalace baliku: kind = "base" (CLEO, Modloader) nebo "mod"
#[tauri::command]
async fn install_package(app: AppHandle, kind: String, id: String, url: String, sha256: String, version: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Balíčky se stahují jen přes https://".into());
    }
    let gta = gta_dir(&app)?;
    let file = format!("{}_{}.zip", id, version);
    let dest = mods::cache_path(&gta, &file);
    let a2 = app.clone();
    let id2 = id.clone();
    mods::download(&url, &dest, &sha256, move |done, total| {
        let _ = a2.emit("dl-progress", Progress { id: id2.clone(), done, total, phase: "download".into() });
    })
    .await?;
    let _ = app.emit("dl-progress", Progress { id: id.clone(), done: 0, total: 0, phase: "install".into() });

    let gta2 = gta.clone();
    let kind2 = kind.clone();
    let id3 = id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if kind2 == "base" {
            mods::install_base(&gta2, &id3, &dest)
        } else {
            mods::install_mod(&gta2, &id3, &dest)
        }
    })
    .await
    .map_err(|e| e.to_string())??;

    let dir = cfg_dir(&app)?;
    let mut s = config::load(&dir);
    s.installed.insert(id.clone(), version);
    if kind == "base" && id == "cleo" {
        s.cleo_by_us = true;
    }
    if kind == "base" && id == "modloader" {
        s.modloader_by_us = true;
    }
    config::save(&dir, &s)?;
    let _ = app.emit("dl-progress", Progress { id, done: 1, total: 1, phase: "done".into() });
    Ok(())
}

// ---------------------------------------------------------------- 2.0: soubory z instalatoru

#[tauri::command]
fn bundle_info(app: AppHandle) -> Result<bundle::BundleInfo, String> {
    Ok(bundle::info(&res_dir(&app)?))
}

/// Je SA-MP z instalatoru uz ve slozce hry?
#[tauri::command]
fn samp_bundled_ok(app: AppHandle) -> Result<bool, String> {
    let gta = gta_dir(&app)?;
    Ok(bundle::samp_installed(&res_dir(&app)?, &gta))
}

/// Nakopiruje SA-MP klienta z instalatoru do slozky hry
#[tauri::command]
async fn install_samp(app: AppHandle) -> Result<u32, String> {
    let gta = gta_dir(&app)?;
    let res = res_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || bundle::install_samp(&res, &gta))
        .await
        .map_err(|e| e.to_string())?
}

/// Instalace CLEO / Mod Loaderu / modu primo z instalatoru (bez stahovani)
#[tauri::command]
async fn install_bundled(app: AppHandle, kind: String, id: String) -> Result<(), String> {
    let gta = gta_dir(&app)?;
    let res = res_dir(&app)?;
    let m = bundle::manifest(&res);
    let (zip, version, rel) = if kind == "base" {
        (bundle::base_zip(&res, &id), m.base.get(&id).cloned(), format!("base/{}.zip", id))
    } else {
        (bundle::mod_zip(&res, &id), m.mods.get(&id).cloned(), format!("mods/{}.zip", id))
    };
    let version = version.ok_or_else(|| format!("Balíček {} není v instalaci launcheru.", id))?;
    if !zip.is_file() {
        return Err(format!("Balíček {} v instalaci launcheru chybí. Přeinstaluj launcher.", id));
    }
    let _ = app.emit("dl-progress", Progress { id: id.clone(), done: 0, total: 0, phase: "install".into() });
    let gta2 = gta.clone();
    let kind2 = kind.clone();
    let id2 = id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bundle::verify(&res, &rel)?;
        if kind2 == "base" {
            mods::install_base(&gta2, &id2, &zip)
        } else {
            mods::install_mod(&gta2, &id2, &zip)
        }
    })
    .await
    .map_err(|e| e.to_string())??;
    let dir = cfg_dir(&app)?;
    let mut s = config::load(&dir);
    s.installed.insert(id.clone(), version);
    if kind == "base" && id == "cleo" {
        s.cleo_by_us = true;
    }
    if kind == "base" && id == "modloader" {
        s.modloader_by_us = true;
    }
    config::save(&dir, &s)?;
    let _ = app.emit("dl-progress", Progress { id, done: 1, total: 1, phase: "done".into() });
    Ok(())
}

#[tauri::command]
fn mod_states(app: AppHandle, ids: Vec<String>) -> Result<Vec<mods::ModState>, String> {
    let gta = gta_dir(&app)?;
    Ok(ids.iter().map(|i| mods::state(&gta, i)).collect())
}

#[tauri::command]
fn uninstall_mod(app: AppHandle, id: String) -> Result<(), String> {
    let gta = gta_dir(&app)?;
    mods::uninstall(&gta, &id)?;
    let dir = cfg_dir(&app)?;
    let mut s = config::load(&dir);
    s.installed.remove(&id);
    config::save(&dir, &s)
}

/// Pred spustenim hry: zapne mody v `active`, ostatni z `all` vypne. CLEO jen kdyz cleo = true.
fn apply_mods_inner(app: &AppHandle, all: &[String], active: &[String], cleo: bool) -> Result<(), String> {
    let gta = gta_dir(app)?;
    let s = config::load(&cfg_dir(app)?);
    for id in all {
        if !active.contains(id) {
            mods::deactivate(&gta, id)?;
        }
    }
    for id in active {
        mods::activate(&gta, id)?;
    }
    if s.modloader_by_us {
        mods::set_asi(&gta, "modloader.asi", !active.is_empty())?;
    }
    if s.cleo_by_us {
        mods::set_asi(&gta, "cleo.asi", cleo)?;
    }
    Ok(())
}

#[tauri::command]
fn apply_mods(app: AppHandle, all: Vec<String>, active: Vec<String>, cleo: bool) -> Result<(), String> {
    apply_mods_inner(&app, &all, &active, cleo)
}

fn valid_nick(n: &str) -> bool {
    let len = n.chars().count();
    (3..=20).contains(&len)
        && n.chars().all(|c| c.is_ascii_alphanumeric() || "_[].$=@()".contains(c))
}

#[tauri::command]
async fn launch_game(
    app: AppHandle,
    address: String,
    nick: String,
    password: String,
    all_mods: Vec<String>,
    active_mods: Vec<String>,
    cleo: bool,
) -> Result<(), String> {
    if !valid_nick(&nick) {
        return Err("Nick musí mít 3–20 znaků: písmena bez diakritiky, čísla a _ [ ] . $ = @ ( )".into());
    }
    if password.contains(' ') || password.contains('"') {
        return Err("Heslo serveru nesmí obsahovat mezeru ani uvozovky.".into());
    }
    let gta = gta_dir(&app)?;
    let (host, port) = match address.rsplit_once(':') {
        Some((h, p)) => (h.to_string(), p.parse::<u16>().map_err(|_| "Neplatný port serveru.".to_string())?),
        None => (address.clone(), 7777),
    };
    if host.is_empty() || host.contains(' ') || host.contains('"') {
        return Err("Neplatná adresa serveru.".into());
    }
    apply_mods_inner(&app, &all_mods, &active_mods, cleo)?;
    let dir = cfg_dir(&app)?;
    let mut s = config::load(&dir);
    // 2.0: open.mp klient z instalatoru, jinak ze slozky hry
    let omp = if s.use_omp {
        let b = bundle::omp_dll(&res_dir(&app)?);
        if b.is_file() {
            Some(b)
        } else if gta.join("omp-client.dll").is_file() {
            Some(gta.join("omp-client.dll"))
        } else {
            None
        }
    } else {
        None
    };
    let gta_s = gta.to_string_lossy().into_owned();
    let addr2 = address.clone();
    tauri::async_runtime::spawn_blocking(move || game::launch(&gta_s, &host, port, &nick, &password, omp))
        .await
        .map_err(|e| e.to_string())??;
    s.last_address = addr2;
    s.last_played = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    config::save(&dir, &s)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            game_status,
            query_server,
            query_many,
            fetch_json,
            install_package,
            mod_states,
            uninstall_mod,
            apply_mods,
            launch_game,
            bundle_info,
            samp_bundled_ok,
            install_samp,
            install_bundled
        ])
        .run(tauri::generate_context!())
        .expect("chyba pri spusteni launcheru");
}
