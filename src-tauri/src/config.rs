// Nastaveni launcheru (soubor settings.json v %APPDATA%\eu.dreamgaming.launcher)
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Settings {
    pub nick: String,
    pub gta_dir: String,
    pub lang: String,
    pub favorites: Vec<String>,
    /// mody nechat zapnute i na cizich serverech (CLEO se tam vypina vzdy)
    pub mods_on_foreign: bool,
    /// hrac si muze mod vypnout i na DreamGaming.eu (napr. slaby pocitac)
    pub mod_enabled: HashMap<String, bool>,
    /// nainstalovane verze modu
    pub installed: HashMap<String, String>,
    /// CLEO / Modloader nainstaloval launcher (jinak na ne nesahame)
    pub cleo_by_us: bool,
    pub modloader_by_us: bool,
    pub use_omp: bool,
    pub snow_effect: bool,
    pub passwords: HashMap<String, String>,
    /// 2.0: naposledy hrany server a cas (unix)
    pub last_address: String,
    pub last_played: u64,
    /// 2.0: zimni mod zapnuty (z instalatoru)
    pub winter_enabled: bool,
    /// 2.1: behem hrani launcher minimalizovat a po ukonceni hry vratit
    pub hide_on_play: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            nick: String::new(),
            gta_dir: String::new(),
            lang: "cs".into(),
            favorites: vec![],
            mods_on_foreign: false,
            mod_enabled: HashMap::new(),
            installed: HashMap::new(),
            cleo_by_us: false,
            modloader_by_us: false,
            use_omp: true,
            snow_effect: true,
            passwords: HashMap::new(),
            last_address: String::new(),
            last_played: 0,
            winter_enabled: true,
            hide_on_play: true,
        }
    }
}

pub fn path(dir: &PathBuf) -> PathBuf {
    dir.join("settings.json")
}

pub fn load(dir: &PathBuf) -> Settings {
    std::fs::read_to_string(path(dir))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save(dir: &PathBuf, s: &Settings) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = dir.join("settings.json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(s).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path(dir)).map_err(|e| e.to_string())
}
