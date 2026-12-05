// GTA San Andreas: hledani slozky hry a spusteni SA-MP klienta (gta_sa.exe + samp.dll)
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Default)]
pub struct GameStatus {
    pub gta_dir: String,
    pub gta_found: bool,
    pub samp_found: bool,
    pub omp_found: bool,
    pub cleo_found: bool,
    pub modloader_found: bool,
    pub asi_loader_found: bool,
    /// 2.1: verze gta_sa.exe: ok (1.0/1.01 z roku 2005), new (Steam/Rockstar Launcher), steam (jen gta-sa.exe), unknown
    pub version_kind: String,
    /// rok sestaveni gta_sa.exe (z hlavicky PE)
    pub exe_year: u32,
}

/// Rok sestaveni EXE z hlavicky PE (TimeDateStamp). GTA SA 1.0 = 2005, Steam 3.0 = 2014, Rockstar Launcher = 2019+.
fn pe_year(exe: &Path) -> Option<u32> {
    use std::io::Read;
    let mut f = std::fs::File::open(exe).ok()?;
    let mut buf = vec![0u8; 4096];
    let n = f.read(&mut buf).ok()?;
    buf.truncate(n);
    if buf.len() < 0x40 || &buf[0..2] != b"MZ" {
        return None;
    }
    let off = u32::from_le_bytes(buf[0x3C..0x40].try_into().ok()?) as usize;
    if off + 12 > buf.len() || &buf[off..off + 4] != b"PE\0\0" {
        return None;
    }
    let ts = u32::from_le_bytes(buf[off + 8..off + 12].try_into().ok()?) as u64;
    if ts == 0 {
        return None;
    }
    Some(1970 + (ts / 31_556_952) as u32)
}

pub fn version_kind(d: &Path) -> (String, u32) {
    let exe = d.join("gta_sa.exe");
    if !exe.is_file() {
        if d.join("gta-sa.exe").is_file() {
            return ("steam".into(), 0);
        }
        return ("missing".into(), 0);
    }
    match pe_year(&exe) {
        Some(y) if (2004..=2007).contains(&y) => ("ok".into(), y),
        Some(y) if y >= 2008 && y < 2100 => ("new".into(), y),
        Some(y) => ("unknown".into(), y),
        None => ("unknown".into(), 0),
    }
}

pub fn status(dir: &str) -> GameStatus {
    let d = Path::new(dir);
    let (version_kind, exe_year) = if dir.is_empty() { ("missing".to_string(), 0) } else { version_kind(d) };
    GameStatus {
        version_kind,
        exe_year,
        gta_dir: dir.to_string(),
        gta_found: !dir.is_empty() && d.join("gta_sa.exe").is_file(),
        samp_found: d.join("samp.dll").is_file(),
        omp_found: d.join("omp-client.dll").is_file(),
        cleo_found: d.join("cleo.asi").is_file() || d.join("cleo.asi.dgoff").is_file(),
        modloader_found: d.join("modloader.asi").is_file() || d.join("modloader.asi.dgoff").is_file(),
        asi_loader_found: d.join("vorbisHooked.dll").is_file(),
    }
}

/// Slozka GTA z registru SA-MP (HKCU\Software\SAMP\gta_sa_exe)
#[cfg(windows)]
pub fn detect_gta_dir() -> Option<String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\SAMP").ok()?;
    let exe: String = key.get_value("gta_sa_exe").ok()?;
    let p = PathBuf::from(exe);
    let dir = p.parent()?.to_path_buf();
    if dir.join("gta_sa.exe").is_file() {
        Some(dir.to_string_lossy().into_owned())
    } else {
        None
    }
}

#[cfg(not(windows))]
pub fn detect_gta_dir() -> Option<String> {
    None
}

/// Ulozi nick a cestu ke hre i do registru SA-MP (pouziva je i puvodni SA-MP prohlizec)
#[cfg(windows)]
pub fn save_samp_registry(gta_dir: &str, nick: &str) {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    if let Ok((key, _)) = RegKey::predef(HKEY_CURRENT_USER).create_subkey("Software\\SAMP") {
        let _ = key.set_value("PlayerName", &nick.to_string());
        let exe = Path::new(gta_dir).join("gta_sa.exe");
        let _ = key.set_value("gta_sa_exe", &exe.to_string_lossy().into_owned());
    }
}

#[cfg(not(windows))]
pub fn save_samp_registry(_gta_dir: &str, _nick: &str) {}

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

/// Nacte DLL do pozastaveneho procesu hry (stejne jako SA-MP / open.mp launcher)
#[cfg(windows)]
/// Vlozi DLL do hry pres LoadLibraryW. Launcher MUSI byt 32bitovy (target i686) jako gta_sa.exe,
/// jinak je adresa LoadLibraryW z 64bitoveho kernel32 v 32bitove hre neplatna a hra hned spadne.
unsafe fn inject(process: windows_sys::Win32::Foundation::HANDLE, dll: &Path) -> Result<(), String> {
    #[cfg(target_pointer_width = "64")]
    {
        let _ = (process, dll);
        return Err("launcher je 64bitovy – sestav ho pro i686-pc-windows-msvc".into());
    }
    #[allow(unreachable_code)]
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Diagnostics::Debug::WriteProcessMemory;
    use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
    use windows_sys::Win32::System::Memory::{VirtualAllocEx, VirtualFreeEx, MEM_COMMIT, MEM_RELEASE, MEM_RESERVE, PAGE_READWRITE};
    use windows_sys::Win32::System::Threading::{CreateRemoteThread, WaitForSingleObject, INFINITE};

    let path = wide(&dll.to_string_lossy());
    let bytes = path.len() * 2;
    let mem = VirtualAllocEx(process, std::ptr::null(), bytes, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if mem.is_null() {
        return Err("VirtualAllocEx selhal".into());
    }
    let mut written: usize = 0;
    if WriteProcessMemory(process, mem, path.as_ptr() as *const _, bytes, &mut written) == 0 {
        VirtualFreeEx(process, mem, 0, MEM_RELEASE);
        return Err("WriteProcessMemory selhal".into());
    }
    let k32 = wide("kernel32.dll");
    let module = GetModuleHandleW(k32.as_ptr());
    let proc_addr = GetProcAddress(module, b"LoadLibraryW\0".as_ptr());
    let start: unsafe extern "system" fn(*mut core::ffi::c_void) -> u32 = match proc_addr {
        Some(f) => std::mem::transmute(f),
        None => {
            VirtualFreeEx(process, mem, 0, MEM_RELEASE);
            return Err("LoadLibraryW nenalezeno".into());
        }
    };
    let thread = CreateRemoteThread(process, std::ptr::null(), 0, Some(start), mem, 0, std::ptr::null_mut());
    if thread.is_null() {
        VirtualFreeEx(process, mem, 0, MEM_RELEASE);
        return Err("CreateRemoteThread selhal (blokuje to antivir?)".into());
    }
    WaitForSingleObject(thread, INFINITE);
    CloseHandle(thread);
    VirtualFreeEx(process, mem, 0, MEM_RELEASE);
    Ok(())
}

/// Spusti hru a pripoji ji na server: gta_sa.exe -c -n NICK -h IP -p PORT [-z HESLO]
#[cfg(windows)]
pub fn launch(gta_dir: &str, host: &str, port: u16, nick: &str, password: &str, omp: Option<PathBuf>) -> Result<(usize, Option<String>), String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        CreateProcessW, ResumeThread, TerminateProcess, CREATE_SUSPENDED, PROCESS_INFORMATION, STARTUPINFOW,
    };

    let dir = PathBuf::from(gta_dir);
    let exe = dir.join("gta_sa.exe");
    let samp = dir.join("samp.dll");
    if !exe.is_file() {
        return Err("V nastavené složce není gta_sa.exe.".into());
    }
    if !samp.is_file() {
        return Err("Ve složce hry chybí samp.dll – v Nastavení klikni na Nainstalovat SA-MP.".into());
    }
    save_samp_registry(gta_dir, nick);

    let mut cmd = format!("\"{}\" -c -n {} -h {} -p {}", exe.to_string_lossy(), nick, host, port);
    if !password.is_empty() {
        cmd.push_str(&format!(" -z {}", password));
    }
    let mut cmd_w = wide(&cmd);
    let dir_w = wide(&dir.to_string_lossy());
    let exe_w = wide(&exe.to_string_lossy());

    unsafe {
        let mut si: STARTUPINFOW = std::mem::zeroed();
        si.cb = std::mem::size_of::<STARTUPINFOW>() as u32;
        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        let ok = CreateProcessW(
            exe_w.as_ptr(),
            cmd_w.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            0,
            CREATE_SUSPENDED,
            std::ptr::null(),
            dir_w.as_ptr(),
            &si,
            &mut pi,
        );
        if ok == 0 {
            return Err("Hru se nepodařilo spustit (zkus launcher spustit jako správce).".into());
        }
        let res = inject(pi.hProcess, &samp);
        if let Err(e) = res {
            TerminateProcess(pi.hProcess, 1);
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
            return Err(format!("Nepodařilo se načíst SA-MP do hry: {}", e));
        }
        ResumeThread(pi.hThread);
        // 2.0: open.mp klient az do bezici hry (hned po startu), par pokusu
        let mut omp_err = None;
        if let Some(o) = omp.as_ref() {
            if o.is_file() {
                for i in 0..5 {
                    match inject(pi.hProcess, o) {
                        Ok(()) => {
                            omp_err = None;
                            break;
                        }
                        Err(e) => {
                            omp_err = Some(e);
                            std::thread::sleep(std::time::Duration::from_millis(300 + 200 * i));
                        }
                    }
                }
            }
        }
        CloseHandle(pi.hThread);
        // 2.1: proces hry si launcher necha a pocka na jeho konec (wait_exit)
        let warn = omp_err.map(|e| format!("Hra běží se SA-MP, ale open.mp klient se nenačetl ({}). V Nastavení ho můžeš vypnout.", e));
        Ok((pi.hProcess as usize, warn))
    }
}

/// Pocka, az hra skonci (handle z launch), a zavre ho
#[cfg(windows)]
pub fn wait_exit(h: usize) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{WaitForSingleObject, INFINITE};
    unsafe {
        let h = h as windows_sys::Win32::Foundation::HANDLE;
        WaitForSingleObject(h, INFINITE);
        CloseHandle(h);
    }
}

#[cfg(not(windows))]
pub fn wait_exit(_h: usize) {}

#[cfg(not(windows))]
pub fn launch(_gta_dir: &str, _host: &str, _port: u16, _nick: &str, _password: &str, _omp: Option<PathBuf>) -> Result<(usize, Option<String>), String> {
    Err("Hru lze spustit jen ve Windows.".into())
}
