// DreamGaming Setup - instalace a odinstalace launcheru ve vzhledu launcheru.
// Samotnou instalaci dela overeny instalator launcheru (NSIS), ktery je vlozeny primo v tomto programu
// a spousti se na pozadi v tichem rezimu (/S). Diky tomu funguje odinstalace, zastupci i aktualizace.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

const PRODUCT: &str = "DreamGaming Launcher";
/// identifikator launcheru (slozka s nastavenim v %APPDATA%)
const LAUNCHER_IDENT: &str = "eu.dreamgaming.launcher";
/// nase odinstalace ve slozce launcheru (Windows ji spusti z Aplikaci)
const UNINSTALLER: &str = "DreamGaming_Uninstall.exe";

#[cfg(dg_payload)]
static PAYLOAD: &[u8] = include_bytes!(env!("DG_PAYLOAD"));
#[cfg(not(dg_payload))]
static PAYLOAD: &[u8] = &[];

static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone)]
pub struct StartInfo {
    /// install | uninstall
    mode: String,
    /// slozka launcheru (u instalace predvyplnena, u odinstalace ta, ze ktere se maze)
    dir: String,
    /// launcher uz je nainstalovany (aktualizace)
    existing: bool,
    version: String,
    payload: bool,
    /// bezi z docasne kopie (odinstalace) - po zavreni se smaze
    temp_copy: bool,
}

#[derive(Serialize, Clone)]
struct Prog {
    pct: u32,
    phase: String,
}

fn emit(app: &AppHandle, pct: u32, phase: &str) {
    let _ = app.emit("setup-progress", Prog { pct, phase: phase.into() });
}

#[cfg(windows)]
fn hidden(cmd: &mut Command) -> &mut Command {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x0800_0000) // CREATE_NO_WINDOW
}
#[cfg(not(windows))]
fn hidden(cmd: &mut Command) -> &mut Command {
    cmd
}

// ------------------------------------------------------------ registr Windows (Aplikace -> odinstalace)

/// "C:\x\uninstall.exe" /S  ->  C:\x
fn dir_from_command(s: &str) -> Option<String> {
    let s = s.trim();
    let path = if let Some(rest) = s.strip_prefix('"') {
        rest.split('"').next()?.to_string()
    } else {
        let end = s.to_ascii_lowercase().find(".exe")? + 4;
        s.get(..end)?.to_string()
    };
    Path::new(&path).parent().map(|p| p.to_string_lossy().into_owned())
}

#[cfg(windows)]
fn uninstall_key() -> Option<winreg::RegKey> {
    use winreg::enums::*;
    use winreg::RegKey;
    let root = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall", KEY_READ)
        .ok()?;
    for name in root.enum_keys().flatten() {
        if let Ok(k) = root.open_subkey_with_flags(&name, KEY_READ | KEY_WRITE) {
            let dn: String = k.get_value("DisplayName").unwrap_or_default();
            if dn.starts_with(PRODUCT) {
                return Some(k);
            }
        }
    }
    None
}

#[cfg(windows)]
fn installed_dir() -> Option<String> {
    let k = uninstall_key()?;
    let loc: String = k.get_value("InstallLocation").unwrap_or_default();
    let loc = loc.trim().trim_matches('"').to_string();
    if !loc.is_empty() {
        return Some(loc.trim_end_matches('\\').to_string());
    }
    let un: String = k.get_value("UninstallString").ok()?;
    dir_from_command(&un)
}
#[cfg(not(windows))]
fn installed_dir() -> Option<String> {
    None
}

/// Windows (Aplikace -> Odinstalovat) spusti nasi odinstalaci misto puvodni
#[cfg(windows)]
fn register_uninstaller(dir: &str) {
    if let Some(k) = uninstall_key() {
        let exe = Path::new(dir).join(UNINSTALLER);
        let _ = k.set_value("UninstallString", &format!("\"{}\" --uninstall", exe.to_string_lossy()));
        let _ = k.set_value("DisplayIcon", &exe.to_string_lossy().into_owned());
    }
}
#[cfg(not(windows))]
fn register_uninstaller(_dir: &str) {}

#[cfg(windows)]
fn remove_uninstall_key() {
    use winreg::enums::*;
    use winreg::RegKey;
    if let Ok(root) = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall", KEY_ALL_ACCESS)
    {
        let names: Vec<String> = root.enum_keys().flatten().collect();
        for name in names {
            if let Ok(k) = root.open_subkey(&name) {
                let dn: String = k.get_value("DisplayName").unwrap_or_default();
                if dn.starts_with(PRODUCT) {
                    let _ = root.delete_subkey_all(&name);
                }
            }
        }
    }
}
#[cfg(not(windows))]
fn remove_uninstall_key() {}

/// Plocha (i presmerovana na OneDrive)
#[cfg(windows)]
fn desktop_dir() -> Option<PathBuf> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let k = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders")
        .ok()?;
    let d: String = k.get_value("Desktop").ok()?;
    Some(PathBuf::from(d))
}
#[cfg(not(windows))]
fn desktop_dir() -> Option<PathBuf> {
    None
}

fn desktop_lnk() -> Option<PathBuf> {
    desktop_dir().map(|d| d.join(format!("{}.lnk", PRODUCT)))
}

fn default_dir() -> String {
    if let Some(d) = installed_dir() {
        return d;
    }
    let base = std::env::var("LOCALAPPDATA").unwrap_or_else(|_| "C:\\".into());
    PathBuf::from(base).join(PRODUCT).to_string_lossy().into_owned()
}

/// Hlavni EXE launcheru ve slozce instalace
fn app_exe(dir: &Path) -> Option<PathBuf> {
    let mut found = None;
    for e in std::fs::read_dir(dir).ok()?.flatten() {
        let p = e.path();
        let name = p.file_name()?.to_string_lossy().to_lowercase();
        if !name.ends_with(".exe") || name == "uninstall.exe" || name == UNINSTALLER.to_lowercase() {
            continue;
        }
        if name.contains("dreamgaming") {
            return Some(p);
        }
        found = Some(p);
    }
    found
}

/// Bezi launcher? (instalace by nesla prepsat jeho soubory)
fn launcher_running() -> bool {
    let out = hidden(Command::new("tasklist").args(["/FI", "IMAGENAME eq DreamGaming Launcher*", "/NH"])).output();
    match out {
        Ok(o) => {
            let s = String::from_utf8_lossy(&o.stdout).to_lowercase();
            s.contains("dreamgaming") && s.contains(".exe")
        }
        Err(_) => false,
    }
}

fn create_shortcut(lnk: &Path, target: &Path, workdir: &Path) -> Result<(), String> {
    let esc = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let ps = format!(
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{}');$s.TargetPath='{}';$s.WorkingDirectory='{}';$s.IconLocation='{},0';$s.Save()",
        esc(lnk),
        esc(target),
        esc(workdir),
        esc(target)
    );
    let st = hidden(Command::new("powershell").args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &ps]))
        .status()
        .map_err(|e| e.to_string())?;
    if st.success() {
        Ok(())
    } else {
        Err("E_SHORTCUT".into())
    }
}

/// Jazyk zvoleny v instalaci se nastavi i v launcheru (%APPDATA%\eu.dreamgaming.launcher\settings.json)
fn write_lang(lang: &str) {
    let Ok(appdata) = std::env::var("APPDATA") else { return };
    let d = PathBuf::from(appdata).join(LAUNCHER_IDENT);
    if std::fs::create_dir_all(&d).is_err() {
        return;
    }
    let p = d.join("settings.json");
    let mut v: serde_json::Value = std::fs::read_to_string(&p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if !v.is_object() {
        v = serde_json::json!({});
    }
    v["lang"] = serde_json::json!(lang);
    if let Ok(s) = serde_json::to_string_pretty(&v) {
        let _ = std::fs::write(&p, s);
    }
}

/// Ceka na proces a mezitim posouva ukazatel prubehu (tichy NSIS prubeh nehlasi)
fn wait_with_progress(app: &AppHandle, child: &mut std::process::Child, from: u32, to: u32, phase: &str, secs: f64) -> Result<i32, String> {
    let start = Instant::now();
    loop {
        if let Some(st) = child.try_wait().map_err(|e| e.to_string())? {
            return Ok(st.code().unwrap_or(-1));
        }
        let t = start.elapsed().as_secs_f64();
        let k = 1.0 - (-t / secs).exp();
        emit(app, from + ((to - from) as f64 * k) as u32, phase);
        if start.elapsed() > Duration::from_secs(600) {
            let _ = child.kill();
            return Err("E_TIMEOUT".into());
        }
        std::thread::sleep(Duration::from_millis(200));
    }
}

// ------------------------------------------------------------ prikazy pro rozhrani

#[tauri::command]
fn start_info(info: State<StartInfo>) -> StartInfo {
    info.inner().clone()
}

fn do_install(app: &AppHandle, dir: &str, desktop: bool, lang: &str) -> Result<(), String> {
    let dir = dir.trim().trim_end_matches('\\').to_string();
    let dpath = PathBuf::from(&dir);
    if dir.is_empty() || !dpath.is_absolute() || dir.contains('"') {
        return Err("E_DIR".into());
    }
    if PAYLOAD.is_empty() {
        return Err("E_PAYLOAD".into());
    }
    if launcher_running() {
        return Err("E_RUNNING".into());
    }
    emit(app, 2, "prepare");
    std::fs::create_dir_all(&dpath).map_err(|_| "E_DIR".to_string())?;
    let tmp = std::env::temp_dir().join(format!("DreamGaming_payload_{}.exe", std::process::id()));
    std::fs::write(&tmp, PAYLOAD).map_err(|e| format!("E_TEMP:{}", e))?;
    emit(app, 6, "files");

    let mut cmd = Command::new(&tmp);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // NSIS: /D= musi byt posledni a bez uvozovek (i s mezerami)
        cmd.raw_arg("/S").raw_arg(format!("/D={}", dir));
    }
    let mut child = cmd.spawn().map_err(|e| format!("E_START:{}", e))?;
    let code = wait_with_progress(app, &mut child, 6, 92, "files", 6.0);
    let _ = std::fs::remove_file(&tmp);
    let code = code?;
    if code != 0 {
        return Err(format!("E_NSIS:{}", code));
    }
    let exe = app_exe(&dpath).ok_or_else(|| "E_NOEXE".to_string())?;

    emit(app, 94, "finish");
    // nase odinstalace do slozky launcheru + zapis do Aplikaci ve Windows
    if let Ok(me) = std::env::current_exe() {
        let _ = std::fs::copy(&me, dpath.join(UNINSTALLER));
    }
    register_uninstaller(&dir);
    emit(app, 96, "finish");
    if let Some(lnk) = desktop_lnk() {
        if desktop {
            if !lnk.is_file() {
                let _ = create_shortcut(&lnk, &exe, &dpath);
            }
        } else if lnk.is_file() {
            let _ = std::fs::remove_file(&lnk);
        }
    }
    write_lang(lang);
    emit(app, 100, "done");
    Ok(())
}

#[tauri::command]
async fn install(app: AppHandle, dir: String, desktop: bool, lang: String) -> Result<(), String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("E_BUSY".into());
    }
    let a2 = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || do_install(&a2, &dir, desktop, &lang))
        .await
        .map_err(|e| e.to_string())
        .and_then(|x| x);
    BUSY.store(false, Ordering::SeqCst);
    r
}

fn do_uninstall(app: &AppHandle, dir: &str, keep: bool) -> Result<(), String> {
    let dpath = PathBuf::from(dir.trim().trim_end_matches('\\'));
    if launcher_running() {
        return Err("E_RUNNING".into());
    }
    emit(app, 4, "remove");
    let un = dpath.join("uninstall.exe");
    if dir.trim().is_empty() || !dpath.is_absolute() {
        return Err("E_DIR".into());
    }
    if un.is_file() {
        let mut cmd = Command::new(&un);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // _?= : odinstalace bezi primo (ne z kopie) a pocka se na ni
            cmd.raw_arg("/S").raw_arg(format!("_?={}", dpath.to_string_lossy()));
        }
        let mut child = cmd.spawn().map_err(|e| format!("E_START:{}", e))?;
        let code = wait_with_progress(app, &mut child, 4, 85, "remove", 3.0)?;
        if code != 0 {
            return Err(format!("E_NSIS:{}", code));
        }
    }
    emit(app, 88, "remove");
    // zbytky: obe odinstalace, prazdna slozka (nic ciziho se nemaze)
    let _ = std::fs::remove_file(&un);
    let _ = std::fs::remove_file(dpath.join(UNINSTALLER));
    if let Some(exe) = app_exe(&dpath) {
        let _ = std::fs::remove_file(exe);
    }
    let _ = std::fs::remove_dir(&dpath);
    remove_uninstall_key();
    if let Some(lnk) = desktop_lnk() {
        let _ = std::fs::remove_file(lnk);
    }
    if let Ok(a) = std::env::var("APPDATA") {
        let _ = std::fs::remove_file(PathBuf::from(&a).join("Microsoft\\Windows\\Start Menu\\Programs").join(format!("{}.lnk", PRODUCT)));
        if !keep {
            let _ = std::fs::remove_dir_all(PathBuf::from(&a).join(LAUNCHER_IDENT));
        }
    }
    if !keep {
        if let Ok(l) = std::env::var("LOCALAPPDATA") {
            let _ = std::fs::remove_dir_all(PathBuf::from(l).join(LAUNCHER_IDENT));
        }
    }
    emit(app, 100, "done");
    Ok(())
}

#[tauri::command]
async fn uninstall(app: AppHandle, dir: String, keep: bool) -> Result<(), String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("E_BUSY".into());
    }
    let a2 = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || do_uninstall(&a2, &dir, keep))
        .await
        .map_err(|e| e.to_string())
        .and_then(|x| x);
    BUSY.store(false, Ordering::SeqCst);
    r
}

#[tauri::command]
fn launch_app(dir: String) -> Result<(), String> {
    let d = PathBuf::from(&dir);
    let exe = app_exe(&d).ok_or_else(|| "E_NOEXE".to_string())?;
    Command::new(&exe).current_dir(&d).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

/// Zavreni: docasna kopie odinstalace se po zavreni sama smaze
#[tauri::command]
fn quit(app: AppHandle, info: State<StartInfo>) {
    if BUSY.load(Ordering::SeqCst) {
        return;
    }
    if info.temp_copy {
        if let Ok(me) = std::env::current_exe() {
            let cmd = format!("ping 127.0.0.1 -n 3 > nul & del /F /Q \"{}\"", me.to_string_lossy());
            let _ = hidden(Command::new("cmd").args(["/C", &cmd])).spawn();
        }
    }
    app.exit(0);
}

fn arg_value(args: &[String], key: &str) -> Option<String> {
    args.iter().position(|a| a == key).and_then(|i| args.get(i + 1).cloned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let uninstall_mode = args.iter().any(|a| a == "--uninstall");
    let temp_copy = args.iter().any(|a| a == "--temp");
    let mut dir = arg_value(&args, "--dir");

    if uninstall_mode && !temp_copy {
        // spusteno ze slozky launcheru -> pokracovat z kopie v TEMP, aby sla slozka smazat
        if let Ok(me) = std::env::current_exe() {
            let d = dir.clone().unwrap_or_else(|| me.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default());
            let tmp = std::env::temp_dir().join(format!("DreamGaming_Uninstall_{}.exe", std::process::id()));
            if std::fs::copy(&me, &tmp).is_ok()
                && Command::new(&tmp).args(["--uninstall", "--temp", "--dir", &d]).spawn().is_ok()
            {
                return;
            }
            dir = Some(d);
        }
    }

    let existing = installed_dir().is_some();
    let info = StartInfo {
        mode: if uninstall_mode { "uninstall".into() } else { "install".into() },
        dir: dir.unwrap_or_else(default_dir),
        existing,
        version: env!("CARGO_PKG_VERSION").into(),
        payload: !PAYLOAD.is_empty(),
        temp_copy,
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(info)
        .invoke_handler(tauri::generate_handler![start_info, install, uninstall, launch_app, quit])
        .run(tauri::generate_context!())
        .expect("chyba pri spusteni instalatoru");
}
