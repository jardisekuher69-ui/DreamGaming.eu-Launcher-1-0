// Volani jadra launcheru (Rust)
import { invoke } from "@tauri-apps/api/core";

export interface Settings {
  nick: string;
  gta_dir: string;
  lang: string;
  favorites: string[];
  mods_on_foreign: boolean;
  mod_enabled: Record<string, boolean>;
  installed: Record<string, string>;
  cleo_by_us: boolean;
  modloader_by_us: boolean;
  use_omp: boolean;
  snow_effect: boolean;
  passwords: Record<string, string>;
  last_address: string;
  last_played: number;
  winter_enabled: boolean;
  hide_on_play: boolean;
}

/** 2.0: co je pribalene v instalatoru */
export interface BundleInfo {
  samp: boolean;
  samp_version: string;
  omp: boolean;
  omp_version: string;
  base: Record<string, string>;
  mods: Record<string, string>;
}

export interface GameStatus {
  gta_dir: string;
  gta_found: boolean;
  samp_found: boolean;
  omp_found: boolean;
  cleo_found: boolean;
  modloader_found: boolean;
  asi_loader_found: boolean;
  /** 2.1: ok | new | steam | unknown | missing */
  version_kind: string;
  exe_year: number;
}

export interface ServerInfo {
  address: string;
  online: boolean;
  password: boolean;
  players: number;
  max_players: number;
  hostname: string;
  gamemode: string;
  language: string;
  ping: number;
  rules: [string, string][];
  player_list: { name: string; score: number }[];
}

export interface ModState {
  id: string;
  installed: boolean;
  active: boolean;
}

export interface Progress {
  id: string;
  done: number;
  total: number;
  phase: "download" | "install" | "done";
}

export const api = {
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { settings }),
  gameStatus: (dir: string) => invoke<GameStatus>("game_status", { dir }),
  queryServer: (address: string, details: boolean) => invoke<ServerInfo>("query_server", { address, details }),
  queryMany: (addresses: string[]) => invoke<ServerInfo[]>("query_many", { addresses }),
  fetchJson: <T>(url: string) => invoke<T>("fetch_json", { url }),
  installPackage: (kind: "base" | "mod", id: string, url: string, sha256: string, version: string) =>
    invoke<void>("install_package", { kind, id, url, sha256, version }),
  modStates: (ids: string[]) => invoke<ModState[]>("mod_states", { ids }),
  uninstallMod: (id: string) => invoke<void>("uninstall_mod", { id }),
  bundleInfo: () => invoke<BundleInfo>("bundle_info"),
  sampBundledOk: () => invoke<boolean>("samp_bundled_ok"),
  installSamp: () => invoke<number>("install_samp"),
  cleanupMods: () => invoke<number>("cleanup_mods"),
  installBundled: (kind: "base" | "mod", id: string) => invoke<void>("install_bundled", { kind, id }),
  launchGame: (a: {
    address: string;
    nick: string;
    password: string;
    allMods: string[];
    activeMods: string[];
    cleo: boolean;
  }) => invoke<string | null>("launch_game", a),
  gameRunning: () => invoke<boolean>("game_running"),
  updateLauncher: (url: string, sha256: string) => invoke<void>("update_launcher", { url, sha256 }),
};

export function errText(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e);
}
