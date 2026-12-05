import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { type Progress } from "../api";
import { DOWNGRADE_URL, LAUNCHER_VERSION, type Lang } from "../config";
import { ext } from "../components/common";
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
        {status?.version_kind === "ok" && <li className="ok">{t("gta_v_ok")}</li>}
        {status?.version_kind === "new" && <li className="bad">{t("gta_v_new")}</li>}
        {status?.version_kind === "steam" && <li className="bad">{t("gta_v_steam")}</li>}
        {status?.version_kind === "unknown" && <li className="warn">{t("gta_v_unknown")}</li>}
      </ul>
      {(status?.version_kind === "new" || status?.version_kind === "steam") && (
        <div className="downgrade">
          <p className="small">{t("downgrade_steps")}</p>
          <button className="btn" onClick={() => ext(DOWNGRADE_URL)}>{t("downgrade_guide")}</button>
        </div>
      )}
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

function ModsCard() {
  const { t, settings, setSettings, bundle, status } = useStore();
  if (!settings) return null;
  const set = (k: "use_omp" | "snow_effect" | "hide_on_play", v: boolean) => setSettings({ ...settings, [k]: v });
  return (
    <div className="card wide">
      <h3>{t("settings_client")}</h3>
      <div className="opts">
        <label className={`opt ${bundle?.omp || status?.omp_found ? "" : "disabled"}`}>
          <input type="checkbox" disabled={!(bundle?.omp || status?.omp_found)} checked={settings.use_omp} onChange={(e) => set("use_omp", e.target.checked)} />
          <span>
            {t("use_omp")}
            <small>{t("use_omp_hint")}</small>
          </span>
        </label>
        <label className="opt">
          <input type="checkbox" checked={settings.snow_effect} onChange={(e) => set("snow_effect", e.target.checked)} />
          <span>{t("snow_effect")}</span>
        </label>
        <label className="opt">
          <input type="checkbox" checked={settings.hide_on_play !== false} onChange={(e) => set("hide_on_play", e.target.checked)} />
          <span>
            {t("hide_on_play")}
            <small>{t("hide_on_play_hint")}</small>
          </span>
        </label>
      </div>
      <p className="muted small">{t("original_game")}</p>
    </div>
  );
}

function AboutCard() {
  const { t, manifest, updateAvail, setUpdateOpen, toast } = useStore();
  const [lic, setLic] = useState(false);
  const upd = updateAvail;
  return (
    <div className="card wide">
      <div className="card-head">
        <h3>Launcher</h3>
        <span className="muted small">{t("version")} {LAUNCHER_VERSION}</span>
      </div>
      {upd && (
        <div className="row">
          <b>{t("update_available")}: v{manifest.launcher.version}</b>
          <button className="btn" onClick={() => setUpdateOpen(true)}>{t("update_now")}</button>
        </div>
      )}
      {!upd && (
        <button className="btn-ghost" onClick={() => toast(t("up_to_date"))}>{t("check_update")}</button>
      )}
      <button className="link" onClick={() => setLic(!lic)}>{t("licenses")} {lic ? "▴" : "▾"}</button>
      {lic && (
        <div className="lic small">
          <p><b>DreamGaming Launcher</b> © DreamGaming.eu</p>
          <p><b>SA-MP 0.3.7</b> – San Andreas Multiplayer, © SA-MP Team. {t("lic_samp")}</p>
          <p><b>open.mp client</b> – © open.mp team. {t("lic_omp")}</p>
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
