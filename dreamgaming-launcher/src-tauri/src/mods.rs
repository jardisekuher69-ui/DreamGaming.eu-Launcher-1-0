// Mody DreamGaming.eu: stazeni, instalace, zapnuti / vypnuti podle serveru
//
// Slozka hry:
//   DreamGaming/cache/          stazene archivy
//   DreamGaming/mods/<id>/      nainstalovany mod (modloader/ = textury, gta/ = soubory do hry)
//   DreamGaming/backup/<id>/    puvodni soubory hry, ktere mod nahradil
//   modloader/DG_<id>/          zapnuty mod (presune se sem jen pri hrani na DreamGaming.eu)
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

fn dg_dir(gta: &Path) -> PathBuf {
    gta.join("DreamGaming")
}

fn mod_dir(gta: &Path, id: &str) -> PathBuf {
    dg_dir(gta).join("mods").join(id)
}

fn active_dir(gta: &Path, id: &str) -> PathBuf {
    gta.join("modloader").join(format!("DG_{}", id))
}

fn safe_id(id: &str) -> Result<(), String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(format!("Neplatné jméno modu: {}", id));
    }
    Ok(())
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                walk(&p, out);
            } else {
                out.push(p);
            }
        }
    }
}

#[derive(Serialize, Clone)]
pub struct ModState {
    pub id: String,
    pub installed: bool,
    pub active: bool,
}

pub fn state(gta: &Path, id: &str) -> ModState {
    ModState {
        id: id.to_string(),
        installed: mod_dir(gta, id).join("mod.json").is_file(),
        active: mod_dir(gta, id).join(".active").is_file(),
    }
}

// ---------------------------------------------------------------- stazeni

pub async fn download<F: Fn(u64, u64)>(url: &str, dest: &Path, sha256: &str, progress: F) -> Result<(), String> {
    if sha256.len() != 64 || !sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("V launcher.json na webu chybí kontrolní součet (sha256) tohoto balíčku – dej vědět adminům.".into());
    }
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    // uz stazeno a sedi kontrolni soucet
    if dest.is_file() && file_sha256(dest)? == sha256.to_lowercase() {
        return Ok(());
    }
    let client = reqwest::Client::builder()
        .user_agent("DreamGaming-Launcher")
        .build()
        .map_err(|e| e.to_string())?;
    let mut resp = client.get(url).send().await.map_err(|e| format!("Stažení selhalo: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Server vrátil chybu {} ({})", resp.status(), url));
    }
    let total = resp.content_length().unwrap_or(0);
    let tmp = dest.with_extension("part");
    let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    let mut done: u64 = 0;
    let mut hasher = Sha256::new();
    let mut last = 0u64;
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("Stažení přerušeno: {}", e))? {
        f.write_all(&chunk).map_err(|e| format!("Nelze zapisovat na disk: {}", e))?;
        hasher.update(&chunk);
        done += chunk.len() as u64;
        if done - last > 512 * 1024 || done == total {
            progress(done, total);
            last = done;
        }
    }
    drop(f);
    let got = format!("{:x}", hasher.finalize());
    if got != sha256.to_lowercase() {
        let _ = fs::remove_file(&tmp);
        return Err("Stažený soubor je poškozený (nesedí kontrolní součet). Zkus to znovu.".into());
    }
    fs::rename(&tmp, dest).map_err(|e| e.to_string())?;
    progress(done, done);
    Ok(())
}

fn file_sha256(p: &Path) -> Result<String, String> {
    let mut f = fs::File::open(p).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(format!("{:x}", h.finalize()))
}

/// Rozbali archiv do slozky (jen bezpecne cesty uvnitr cile). backup = kam ulozit prepsane soubory.
fn extract(zip_path: &Path, to: &Path, backup: Option<&Path>) -> Result<Vec<String>, String> {
    let f = fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(f).map_err(|e| format!("Archiv je poškozený: {}", e))?;
    let mut written = vec![];
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        let rel = match entry.enclosed_name() {
            Some(p) => p.to_path_buf(),
            None => continue,
        };
        let out = to.join(&rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(p) = out.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        if let Some(b) = backup {
            let bk = b.join(&rel);
            if out.is_file() && !bk.exists() {
                if let Some(p) = bk.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                fs::copy(&out, &bk).map_err(|e| e.to_string())?;
            }
        }
        let mut of = fs::File::create(&out).map_err(|e| format!("Nelze zapsat {}: {} (je hra zavřená?)", out.display(), e))?;
        std::io::copy(&mut entry, &mut of).map_err(|e| e.to_string())?;
        written.push(rel.to_string_lossy().replace('\\', "/"));
    }
    Ok(written)
}

// ---------------------------------------------------------------- CLEO a Modloader

/// Zakladni balik (CLEO nebo Modloader) - rozbali se primo do slozky hry, prepsane soubory se zalohuji
pub fn install_base(gta: &Path, name: &str, zip_path: &Path) -> Result<(), String> {
    safe_id(name)?;
    let backup = dg_dir(gta).join("backup").join(format!("base_{}", name));
    extract(zip_path, gta, Some(&backup))?;
    Ok(())
}

/// Zapne / vypne .asi soubor (prejmenovanim na .dgoff)
pub fn set_asi(gta: &Path, file: &str, on: bool) -> Result<(), String> {
    let a = gta.join(file);
    let off = gta.join(format!("{}.dgoff", file));
    if on && off.is_file() && !a.exists() {
        fs::rename(&off, &a).map_err(|e| format!("{}: {}", file, e))?;
    } else if !on && a.is_file() {
        if off.exists() {
            let _ = fs::remove_file(&off);
        }
        fs::rename(&a, &off).map_err(|e| format!("{}: {} (je hra zavřená?)", file, e))?;
    }
    Ok(())
}

// ---------------------------------------------------------------- mody

pub fn install_mod(gta: &Path, id: &str, zip_path: &Path) -> Result<(), String> {
    safe_id(id)?;
    let was_active = state(gta, id).active;
    if was_active {
        deactivate(gta, id)?;
    }
    let dir = mod_dir(gta, id);
    let new_dir = dir.with_extension("new");
    if new_dir.exists() {
        fs::remove_dir_all(&new_dir).map_err(|e| e.to_string())?;
    }
    extract(zip_path, &new_dir, None)?;
    if !new_dir.join("mod.json").is_file() {
        let _ = fs::remove_dir_all(&new_dir);
        return Err("V archivu modu chybí mod.json.".into());
    }
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    fs::rename(&new_dir, &dir).map_err(|e| e.to_string())?;
    if was_active {
        activate(gta, id)?;
    }
    Ok(())
}

pub fn activate(gta: &Path, id: &str) -> Result<(), String> {
    safe_id(id)?;
    let dir = mod_dir(gta, id);
    if !dir.join("mod.json").is_file() || dir.join(".active").is_file() {
        return Ok(());
    }
    // textury: cela slozka se presune do modloader/ (stejny disk = okamzite)
    let src = dir.join("modloader");
    if src.is_dir() {
        fs::create_dir_all(gta.join("modloader")).map_err(|e| e.to_string())?;
        let dst = active_dir(gta, id);
        if dst.exists() {
            fs::remove_dir_all(&dst).map_err(|e| e.to_string())?;
        }
        fs::rename(&src, &dst).map_err(|e| format!("Nelze zapnout mod: {} (je hra zavřená?)", e))?;
    }
    // soubory primo do hry (efekty, CLEO skripty) - puvodni se zalohuji
    let gdir = dir.join("gta");
    let backup = dg_dir(gta).join("backup").join(id);
    let mut files = vec![];
    walk(&gdir, &mut files);
    let mut created = String::new();
    for f in files {
        let rel = match f.strip_prefix(&gdir) {
            Ok(r) => r.to_path_buf(),
            Err(_) => continue,
        };
        let target = gta.join(&rel);
        if let Some(p) = target.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        if target.is_file() {
            let bk = backup.join(&rel);
            if !bk.exists() {
                if let Some(p) = bk.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                fs::copy(&target, &bk).map_err(|e| e.to_string())?;
            }
        } else {
            created.push_str(&rel.to_string_lossy());
            created.push('\n');
        }
        fs::copy(&f, &target).map_err(|e| format!("Nelze zapsat {}: {} (je hra zavřená?)", target.display(), e))?;
    }
    fs::write(dir.join(".created"), created).map_err(|e| e.to_string())?;
    fs::write(dir.join(".active"), "1").map_err(|e| e.to_string())?;
    Ok(())
}

pub fn deactivate(gta: &Path, id: &str) -> Result<(), String> {
    safe_id(id)?;
    let dir = mod_dir(gta, id);
    if !dir.join(".active").is_file() {
        return Ok(());
    }
    let dst = active_dir(gta, id);
    if dst.is_dir() {
        let src = dir.join("modloader");
        if src.exists() {
            fs::remove_dir_all(&src).map_err(|e| e.to_string())?;
        }
        fs::rename(&dst, &src).map_err(|e| format!("Nelze vypnout mod: {} (je hra zavřená?)", e))?;
    }
    let gdir = dir.join("gta");
    let backup = dg_dir(gta).join("backup").join(id);
    let mut files = vec![];
    walk(&gdir, &mut files);
    for f in files {
        let rel = match f.strip_prefix(&gdir) {
            Ok(r) => r.to_path_buf(),
            Err(_) => continue,
        };
        let target = gta.join(&rel);
        let bk = backup.join(&rel);
        if bk.is_file() {
            fs::copy(&bk, &target).map_err(|e| format!("Nelze obnovit {}: {} (je hra zavřená?)", target.display(), e))?;
            let _ = fs::remove_file(&bk);
        }
    }
    if let Ok(list) = fs::read_to_string(dir.join(".created")) {
        for line in list.lines().filter(|l| !l.is_empty()) {
            let p = gta.join(line);
            if p.starts_with(gta) {
                let _ = fs::remove_file(p);
            }
        }
    }
    let _ = fs::remove_file(dir.join(".created"));
    fs::remove_file(dir.join(".active")).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn uninstall(gta: &Path, id: &str) -> Result<(), String> {
    deactivate(gta, id)?;
    let dir = mod_dir(gta, id);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn cache_path(gta: &Path, file: &str) -> PathBuf {
    let name: String = file.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_' || *c == '-').collect();
    dg_dir(gta).join("cache").join(name)
}
