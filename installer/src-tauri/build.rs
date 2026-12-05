// DG_PAYLOAD = cesta k instalatoru launcheru (NSIS), ktery se vlozi primo do setupu
fn main() {
    println!("cargo:rerun-if-env-changed=DG_PAYLOAD");
    println!("cargo:rustc-check-cfg=cfg(dg_payload)");
    if let Ok(p) = std::env::var("DG_PAYLOAD") {
        if std::path::Path::new(&p).is_file() {
            println!("cargo:rustc-cfg=dg_payload");
            println!("cargo:rerun-if-changed={}", p);
        } else {
            println!("cargo:warning=DG_PAYLOAD neexistuje: {}", p);
        }
    }
    tauri_build::build()
}
