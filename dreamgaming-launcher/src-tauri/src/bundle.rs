// 2.0: soubory pribalene v instalatoru launcheru (slozka bundle/ v resources)
//
//   bundle/manifest.json            verze a kontrolni soucty (zapise GitHub Actions pri sestaveni)
//   bundle/samp/0.3.7-R5/samp.dll   SA-MP klient 0.3.7-R5
//   bundle/samp/shared/...          spolecne soubory SA-MP (bass.dll, SAMP/, samp.saa, ...)
//   bundle/omp/omp-client.dll       open.mp klient
//   bundle/base/cleo.zip            CLEO (pro zimni mod)
//   bundle/base/modloader.zip       Mod Loader (pro zimni mod)
//   bundle/mods/<id>.zip            mody DreamGaming.eu (zima)
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Deserialize, Serialize, Default, Clone)]
#[serde(default)]
pub struct BundleManifest {
    pub samp_version: String,
    pub omp_version: String,
    /// id -> verze (base: cleo, modloader; mods: zima)
    pub base: HashMap<String, String>,
    pub mods: HashMap<String, String>,
    /// relativni cesta -> sha256
    pub sha256: HashMap<String, String>,
}

#[derive(Serialize, Clone, Default)]
pub struct BundleInfo {
    pub samp: bool,
    pub samp_version: String,
    pub omp: bool,
    pub omp_version: String,
    pub base: HashMap<String, String>,
    pub mods: HashMap<String, String>,
}

pub fn root(resource_dir: &Path) -> PathBuf {
    resource_dir.join("bundle")
}

pub fn manifest(resource_dir: &Path) -> BundleManifest {
    fs::read_to_string(root(resource_dir).join("manifest.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn samp_dir(resource_dir: &Path, m: &BundleManifest) -> PathBuf {
    let v = if m.samp_version.is_empty() { "0.3.7-R5" } else { m.samp_version.as_str() };
    root(resource_dir).join("samp").join(v)
}

pub fn info(resource_dir: &Path) -> BundleInfo {
    let m = manifest(resource_dir);
    let r = root(resource_dir);
    let mods = m.mods.iter().filter(|(id, _)| mod_zip(resource_dir, id).is_file()).map(|(a, b)| (a.clone(), b.clone())).collect();
    let base = m.base.iter().filter(|(id, _)| base_zip(resource_dir, id).is_file()).map(|(a, b)| (a.clone(), b.clone())).collect();
    BundleInfo {
        samp: samp_dir(resource_dir, &m).join("samp.dll").is_file() && r.join("samp").join("shared").is_dir(),
        samp_version: m.samp_version.clone(),
        omp: omp_dll(resource_dir).is_file(),
        omp_version: m.omp_version.clone(),
        base,
        mods,
    }
}

pub fn omp_dll(resource_dir: &Path) -> PathBuf {
    root(resource_dir).join("omp").join("omp-client.dll")
}

pub fn mod_zip(resource_dir: &Path, id: &str) -> PathBuf {
    root(resource_dir).join("mods").join(format!("{}.zip", id))
}

pub fn base_zip(resource_dir: &Path, id: &str) -> PathBuf {
    root(resource_dir).join("base").join(format!("{}.zip", id))
}

fn sha256_file(p: &Path) -> Result<String, String> {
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

/// Overi soubor z balicku proti manifestu (kdyz v manifestu soucet je)
pub fn verify(resource_dir: &Path, rel: &str) -> Result<(), String> {
    let m = manifest(resource_dir);
    if let Some(want) = m.sha256.get(rel) {
        let got = sha256_file(&root(resource_dir).join(rel))?;
        if &got != want {
            return Err(format!("Soubor {} v instalaci launcheru je poškozený. Přeinstaluj launcher.", rel));
        }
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

fn same_file(a: &Path, b: &Path) -> bool {
    match (fs::metadata(a), fs::metadata(b)) {
        (Ok(x), Ok(y)) if x.len() == y.len() => sha256_file(a).ok() == sha256_file(b).ok(),
        _ => false,
    }
}

/// Je SA-MP z balicku uz ve slozce hry (stejny samp.dll)?
pub fn samp_installed(resource_dir: &Path, gta: &Path) -> bool {
    let m = manifest(resource_dir);
    let src = samp_dir(resource_dir, &m).join("samp.dll");
    src.is_file() && same_file(&src, &gta.join("samp.dll"))
}

/// Nakopiruje SA-MP klienta z balicku do slozky hry. Puvodni rozdilne soubory se zalohuji
/// do DreamGaming/backup/samp/.
pub fn install_samp(resource_dir: &Path, gta: &Path) -> Result<u32, String> {
    let m = manifest(resource_dir);
    let ver = samp_dir(resource_dir, &m);
    let shared = root(resource_dir).join("samp").join("shared");
    if !ver.join("samp.dll").is_file() || !shared.is_dir() {
        return Err("SA-MP klient v instalaci launcheru chybí. Přeinstaluj launcher.".into());
    }
    let rel_ver = format!("samp/{}/samp.dll", if m.samp_version.is_empty() { "0.3.7-R5" } else { m.samp_version.as_str() });
    verify(resource_dir, &rel_ver)?;
    let backup = gta.join("DreamGaming").join("backup").join("samp");
    let mut files: Vec<(PathBuf, PathBuf)> = vec![];
    let mut list = vec![];
    walk(&shared, &mut list);
    for f in list {
        if let Ok(rel) = f.strip_prefix(&shared) {
            files.push((f.clone(), rel.to_path_buf()));
        }
    }
    let mut list = vec![];
    walk(&ver, &mut list);
    for f in list {
        if let Ok(rel) = f.strip_prefix(&ver) {
            files.push((f.clone(), rel.to_path_buf()));
        }
    }
    let mut copied = 0u32;
    for (src, rel) in files {
        let dst = gta.join(&rel);
        if dst.is_file() {
            if same_file(&src, &dst) {
                continue;
            }
            let bk = backup.join(&rel);
            if !bk.exists() {
                if let Some(p) = bk.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                fs::copy(&dst, &bk).map_err(|e| e.to_string())?;
            }
        }
        if let Some(p) = dst.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        fs::copy(&src, &dst).map_err(|e| format!("Nelze zapsat {}: {} (je hra zavřená? zkus launcher spustit jako správce)", dst.display(), e))?;
        copied += 1;
    }
    Ok(copied)
}
