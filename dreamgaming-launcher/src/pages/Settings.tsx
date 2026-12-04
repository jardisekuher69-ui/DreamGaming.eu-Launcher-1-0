import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { api, errText, type Progress } from "../api";
import { LAUNCHER_VERSION, lt, newer, type Lang, type Package } from "../config";
import { ext, fmtSize } from "../components/common";
import { useStore } from "../store";

export function useProgress() {
  const [p, setP] = useState<Record<string, Progress>>({});
  useEffect(() => {
    const un = listen<Progress>("dl-progress", (e) => setP((o) => ({ ...o, [e.payload.id]: e.payload })));
    return () => {
      un.then((f) => f());
    };
  }, []);
  return p;
}

function Check({ on, okText, badText }: { on: boolean | undefined; okText: string; badText: string }) {
  return <li className={on ? "ok" : "bad"}>{on ? okText : badText}</li>;
}

function GameCard() {
  const { t, settings, setSettings, status, bundle, sampOk, installSamp, busy } = useStore();
  const choose = async () => {
    const dir = await open({ directory: true, multiple: false, title: t("gta_dir") });
    if (typeof dir === "string" && settings) await setSettings({ ...settings, gta_dir: dir });
  };
  return (
    <div className="card">
      <h3>{t("game")}</h3>
      <span className="label">{t("gta_dir")}</span>
      <div className="row">
        <input readOnly value={settings?.gta_dir || ""} placeholder={"C:\\Games\\GTA San Andreas"} />
        <button className="btn-ghost" onClick={choose}>{t("choose")}</button>
      </div>
      <ul className="checks">
        <Check on={status?.gta_found} okText={t("gta_ok")} badText={t("gta_missing")} />
        <Check on={status?.samp_found} okText={sampOk ? t("samp_ok_bundled") : t("samp_ok")} badText={t("samp_missing")} />
        {bundle?.omp && <li className="ok">{t("omp_ok")}</li>}
      </ul>
      {bundle?.samp && status?.gta_found && (
        <button className="btn-ghost" disabled={!!busy} onClick={installSamp}>
          {status.samp_found ? t("samp_reinstall") : t("samp_install")}
        </button>
      )}
      <p className="muted small">{t("gta_version_hint")}</p>
    </div>
  );
}

function PlayerCard() {
  const { t, settings, setSettings, setNickOpen } = useStore();
  if (!settings) return null;
  const setLang = (l: Lang) => setSettings({ ...settings, lang: l });
  return (
    <div className="card">
      <h3>{t("settings_player")}</h3>
      <span className="label">{t("nick")}</span>
      <div className="row">
        <input readOnly value={settings.nick} placeholder="Jmeno_Prijmeni" />
        <button className="btn" onClick={() => setNickOpen(true)}>{t("change")}</button>
      </div>
      <span className="label">{t("launcher_lang")}</span>
      <div className="langs">
        {(["cs", "sk", "en"] as Lang[]).map((l) => (
          <button key={l} className={settings.lang === l ? "on" : ""} onClick={() => setLang(l)}>
            {l === "cs" ? "CZ" : l.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

// Mod z webu (launcher.json), ktery neni v instalatoru
function WebModRow({ p }: { p: Package }) {
  const { t, lang, settings, setSettings, manifest, status, toast, refreshGame } = useStore();
  const prog = useProgress()[p.id];
  const [busy, setBusy] = useState(false);
  const inst = settings?.installed[p.id];
  const upd = inst && newer(p.version, inst);
  const install = async () => {
    setBusy(true);
    try {
      for (const need of p.needs || []) {
        const b = manifest.base.find((x) => x.id === need);
        const have = settings?.installed[need] || (need === "cleo" && status?.cleo_found) || (need === "modloader" && status?.modloader_found);
        if (b && !have) await api.installPackage("base", b.id, b.url, b.sha256, b.version);
      }
      await api.installPackage("mod", p.id, p.url, p.sha256, p.version);
      await setSettings(await api.getSettings());
      toast(`${lt(p.name, lang)}: ${t("done")}`);
    } catch (e) {
      toast(errText(e), "err");
    } finally {
      setBusy(false);
      refreshGame();
    }
  };
  const pct = prog && prog.total ? Math.round((prog.done / prog.total) * 100) : 0;
  return (
    <div className="mod-row">
      <div>
        <b>{lt(p.name, lang)}</b> <span className="muted small">v{p.version} {p.size ? `· ${fmtSize(p.size)}` : ""}</span>
        {p.description && <p className="muted small">{lt(p.description, lang)}</p>}
        {busy && prog && prog.phase !== "done" && (
          <div className="progress">
            <div className="bar"><i style={{ width: prog.phase === "install" ? "100%" : `${pct}%` }} /></div>
            <span className="small">{prog.phase === "install" ? t("installing") : `${t("downloading")} ${pct} %`}</span>
          </div>
        )}
      </div>
      {!inst || upd ? (
        <button className="btn" disabled={busy || !status?.gta_found} onClick={install}>{upd ? t("update") : t("install")}</button>
      ) : (
        <span className="ok-text small">✓ {t("installed")}</span>
      )}
    </div>
  );
}

function ModsCard() {
  const { t, settings, setSettings, bundle, winter, winterMod, installWinter, busy, manifest, status } = useStore();
  if (!settings) return null;
  const set = (k: "mods_on_foreign" | "use_omp" | "snow_effect" | "winter_enabled", v: boolean) => setSettings({ ...settings, [k]: v });
  const winterBundled = bundle?.mods[winterMod];
  const winterInst = settings.installed[winterMod];
  const webMods = manifest.mods.filter((m) => !bundle?.mods[m.id]);
  return (
    <div className="card wide">
      <div className="card-head">
        <h3>{t("settings_mods")}</h3>
        {winter && settings.winter_enabled && winterInst && <span className="winter-on">❄ {t("winter_on")}</span>}
      </div>
      <div className="opts">
        <label className="opt">
          <input type="checkbox" checked={settings.winter_enabled !== false} onChange={(e) => set("winter_enabled", e.target.checked)} />
          <span>
            {t("winter_mod")}
            <small>
              {winterInst ? `${t("installed")} v${winterInst}` : winterBundled ? t("winter_ready") : t("winter_none")}
              {winter ? "" : ` · ${t("winter_off_season")}`}
            </small>
          </span>
        </label>
        <label className="opt">
          <input type="checkbox" checked={settings.snow_effect} onChange={(e) => set("snow_effect", e.target.checked)} />
          <span>{t("snow_effect")}</span>
        </label>
        <label className="opt">
          <input type="checkbox" checked={settings.mods_on_foreign} onChange={(e) => set("mods_on_foreign", e.target.checked)} />
          <span>
            {t("mods_on_foreign")}
            <small>{t("mods_on_foreign_hint")}</small>
          </span>
        </label>
        <label className={`opt ${bundle?.omp || status?.omp_found ? "" : "disabled"}`}>
          <input type="checkbox" disabled={!(bundle?.omp || status?.omp_found)} checked={settings.use_omp} onChange={(e) => set("use_omp", e.target.checked)} />
          <span>
            {t("use_omp")}
            <small>{t("use_omp_hint")}</small>
          </span>
        </label>
      </div>
      {winterBundled && status?.gta_found && settings.winter_enabled !== false && (!winterInst || winterInst !== winterBundled) && (
        <button className="btn" disabled={!!busy} onClick={installWinter}>{t("winter_install")}</button>
      )}
      {webMods.map((p) => (
        <WebModRow key={p.id} p={p} />
      ))}
    </div>
  );
}

function AboutCard() {
  const { t, manifest } = useStore();
  const [lic, setLic] = useState(false);
  const upd = newer(manifest.launcher.version, LAUNCHER_VERSION);
  return (
    <div className="card wide">
      <div className="card-head">
        <h3>Launcher</h3>
        <span className="muted small">{t("version")} {LAUNCHER_VERSION}</span>
      </div>
      {upd && (
        <div className="row">
          <b>{t("update_available")}: v{manifest.launcher.version}</b>
          <button className="btn" onClick={() => ext(manifest.launcher.download)}>{t("download")}</button>
        </div>
      )}
      <button className="link" onClick={() => setLic(!lic)}>{t("licenses")} {lic ? "▴" : "▾"}</button>
      {lic && (
        <div className="lic small">
          <p><b>DreamGaming Launcher</b> © DreamGaming.eu</p>
          <p><b>SA-MP 0.3.7</b> – San Andreas Multiplayer, © SA-MP Team. {t("lic_samp")}</p>
          <p><b>open.mp client</b> – © open.mp team. {t("lic_omp")}</p>
          <p><b>CLEO</b> – © CLEO team · <b>Mod Loader</b> – © LINK/2012 (MIT).</p>
          <p>{t("lic_gta")}</p>
        </div>
      )}
    </div>
  );
}

export function SettingsPage() {
  const { t } = useStore();
  return (
    <div className="page settings">
      <div className="hello">
        <h2>{t("nav_settings")}</h2>
        <p>{t("settings_sub")}</p>
      </div>
      <div className="set-grid">
        <PlayerCard />
        <GameCard />
        <ModsCard />
        <AboutCard />
      </div>
    </div>
  );
}
