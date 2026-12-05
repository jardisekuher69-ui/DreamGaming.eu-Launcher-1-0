// Bez okna konzole ve vydane verzi
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    dg_launcher_lib::run()
}
