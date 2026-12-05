import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import { NICK_RE, useStore, type Page } from "../store";
import { LAUNCHER_VERSION, newer } from "../config";

// Logo DG + nazev (nove 2.0)
export function Logo() {
  return (
    <div className="logo">
      <img src="/logo_dg.png" alt="" draggable={false} />
      <span>
        DREAM<b>GAMING</b>
      </span>
    </div>
  );
}

type NavKey = "nav_home" | "nav_servers" | "nav_web" | "nav_discord" | "nav_vip" | "nav_settings";
const NAV: { key: NavKey; icon: string; page?: Page; link?: string }[] = [
  { key: "nav_home", icon: "home", page: "home" },
  { key: "nav_servers", icon: "list", page: "servers" },
  { key: "nav_web", icon: "web", link: "web" },
  { key: "nav_discord", icon: "discord", link: "discord" },
  { key: "nav_vip", icon: "diamond", link: "vip" },
  { key: "nav_settings", icon: "settings", page: "settings" },
];

// Ikony menu (jednoduche obrysove SVG)
const NAV_ICONS: Record<string, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  web: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.6 9h16.8M3.6 15h16.8M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z",
  discord: "M8.5 15.5c3 1.3 4 1.3 7 0M9 11h.01M15 11h.01M7.5 18.5L6 21c-2-1-3.5-2.5-4-4 0-5 1.5-9 4-11 1.5-.8 3-1.2 4.5-1.4l.5 1.4h2l.5-1.4c1.5.2 3 .6 4.5 1.4 2.5 2 4 6 4 11-.5 1.5-2 3-4 4l-1.5-2.5",
  diamond: "M6 3h12l4 6-10 12L2 9zM2 9h20M12 21L8 9l4-6 4 6z",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  nick: "M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM18 8l3 3M21 8l-3 3",
  play: "M7 4l13 8-13 8z",
  users: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  cloud: "M12 13v8M8 17l4 4 4-4M20.9 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3",
  snow: "M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1L19.1 4.9",
};

export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={NAV_ICONS[name] || ""} />
    </svg>
  );
}

export function Sidebar() {
  const { page, setPage, t, manifest, setNickOpen } = useStore();
  return (
    <aside className="side">
      <div className="side-logo" data-tauri-drag-region>
        <Logo />
      </div>
      <nav className="side-nav">
        {NAV.map((n) => (
          <button
            key={n.key}
            className={n.page && page === n.page ? "on" : ""}
            onClick={() => (n.page ? setPage(n.page) : ext(manifest.links[n.link || "web"] || manifest.links.web))}
          >
            <Icon name={n.icon} />
            {t(n.key)}
          </button>
        ))}
      </nav>
      <div className="side-fill" data-tauri-drag-region />
      <nav className="side-nav">
        <button onClick={() => setNickOpen(true)}>
          <Icon name="nick" />
          {t("change_nick")}
        </button>
      </nav>
    </aside>
  );
}

// Socialni site a tlacitka okna vpravo nahore
export function TopBar() {
  const win = getCurrentWindow();
  return (
    <div className="topbar" data-tauri-drag-region>
      <Socials />
      <div className="wbtns">
        <button className="wbtn" title="_" onClick={() => win.minimize()}>
          <svg viewBox="0 0 12 12"><path d="M2 6h8" /></svg>
        </button>
        <button className="wbtn close" title="×" onClick={() => win.close()}>
          <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
        </button>
      </div>
    </div>
  );
}

// Tmava spodni lista: copyright, stav verze, verze launcheru
export function Footer() {
  const { t, busy, status, bundle, sampOk, manifest, playing, setUpdateOpen } = useStore();
  const update = newer(manifest.launcher.version, LAUNCHER_VERSION);
  let text = t("state_ok");
  let cls = "ok";
  if (busy) {
    text = busy;
    cls = "busy";
  } else if (playing) {
    text = t("game_running");
    cls = "busy";
  } else if (update) {
    text = `${t("update_available")}: v${manifest.launcher.version}`;
    cls = "warn";
  } else if (status?.version_kind === "steam") {
    text = t("gta_v_steam");
    cls = "warn";
  } else if (status && !status.gta_found) {
    text = t("state_no_gta");
    cls = "warn";
  } else if (status?.version_kind === "new") {
    text = t("gta_v_new");
    cls = "warn";
  } else if (status && !status.samp_found) {
    text = t("state_no_samp");
    cls = "warn";
  } else if (bundle?.samp && status?.gta_found && !sampOk) {
    text = t("state_samp_other");
    cls = "ok";
  }
  return (
    <footer className="foot">
      <div className="foot-copy">
        DreamGaming.eu © {new Date().getFullYear()}
        <br />
        {t("rights")}
      </div>
      <div className={`foot-state ${cls}`} onClick={() => update && setUpdateOpen(true)}>
        <Icon name="cloud" size={15} />
        {text}
      </div>
      <div className="foot-ver">Launcher {LAUNCHER_VERSION}</div>
    </footer>
  );
}

// Okno pro zmenu nicku
export function NickModal() {
  const { t, settings, setSettings, nickOpen, setNickOpen, toast } = useStore();
  const [nick, setNick] = useState(settings?.nick || "");
  useEffect(() => {
    if (nickOpen) setNick(settings?.nick || "");
  }, [nickOpen]);
  if (!nickOpen || !settings) return null;
  const ok = NICK_RE.test(nick);
  const save = async () => {
    if (!ok) return;
    await setSettings({ ...settings, nick });
    toast(t("saved"));
    setNickOpen(false);
  };
  return (
    <div className="modal-bg" onClick={() => setNickOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{t("change_nick")}</h3>
        <label className="field">
          <span>{t("nick")}</span>
          <input
            autoFocus
            value={nick}
            maxLength={20}
            spellCheck={false}
            placeholder="Jmeno_Prijmeni"
            onChange={(e) => setNick(e.target.value.replace(/\s/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
          <small className={ok || !nick ? "muted" : "bad-text"}>{t("nick_hint")}</small>
        </label>
        <div className="modal-btns">
          <button className="btn-ghost" onClick={() => setNickOpen(false)}>{t("cancel")}</button>
          <button className="btn" disabled={!ok} onClick={save}>{t("save")}</button>
        </div>
      </div>
    </div>
  );
}

// 2.1: nova verze launcheru - stahne se, overi (sha256) a nainstaluje sama
export function UpdateModal() {
  const { t, manifest, updateOpen, setUpdateOpen, updating, doUpdate } = useStore();
  if (!updateOpen) return null;
  const run = updating !== null;
  const auto = /^[0-9a-fA-F]{64}$/.test(manifest.launcher.sha256 || "");
  return (
    <div className="modal-bg" onClick={() => !run && setUpdateOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{t("update_title")}: v{manifest.launcher.version}</h3>
        <p className="muted small">{LAUNCHER_VERSION} → {manifest.launcher.version}</p>
        <p>{t("update_text")}</p>
        {run && (
          <div className="upd-bar">
            <div style={{ width: `${updating}%` }} />
            <span>{t("updating")} {updating}%</span>
          </div>
        )}
        <div className="modal-btns">
          <button className="btn-ghost" disabled={run} onClick={() => setUpdateOpen(false)}>{t("later")}</button>
          <button className="btn" disabled={run} onClick={doUpdate}>{auto ? t("update_now") : t("update_manual")}</button>
        </div>
      </div>
    </div>
  );
}

// Padajici snih pres cely launcher (jen v zime, lze vypnout v Nastaveni)
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const flakes = Array.from({ length: 140 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 2.2,
      s: 0.0006 + Math.random() * 0.0016,
      w: Math.random() * Math.PI * 2,
    }));
    const draw = () => {
      const w = (c.width = c.clientWidth);
      const h = (c.height = c.clientHeight);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (const f of flakes) {
        f.y += f.s;
        f.w += 0.01;
        if (f.y > 1.02) {
          f.y = -0.02;
          f.x = Math.random();
        }
        ctx.globalAlpha = 0.35 + f.r / 4;
        ctx.beginPath();
        ctx.arc((f.x + Math.sin(f.w) * 0.01) * w, f.y * h, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="snow" />;
}

export function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="toasts">
      {toasts.map((x) => (
        <div key={x.id} className={`toast ${x.kind}`}>
          {x.text}
        </div>
      ))}
    </div>
  );
}

export function ext(url: string) {
  openUrl(url).catch(() => {});
}

const ICONS: Record<string, string> = {
  discord:
    "M19.5 5.3A17 17 0 0 0 15.3 4l-.5 1a15.8 15.8 0 0 0-5.6 0l-.5-1a17 17 0 0 0-4.2 1.3C1.9 9.3 1.2 13.2 1.5 17.1a17 17 0 0 0 5.2 2.6l1.1-1.7a11 11 0 0 1-1.7-.8l.4-.3a12.2 12.2 0 0 0 11 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.7a17 17 0 0 0 5.2-2.6c.4-4.5-.7-8.4-3-11.8ZM8.9 14.7c-1 0-1.9-.9-1.9-2.1s.8-2.1 1.9-2.1 1.9.9 1.9 2.1-.8 2.1-1.9 2.1Zm6.2 0c-1 0-1.9-.9-1.9-2.1s.8-2.1 1.9-2.1 1.9.9 1.9 2.1-.8 2.1-1.9 2.1Z",
  youtube:
    "M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z",
  instagram:
    "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4Zm6.4-8.4a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0ZM17 1H7a6 6 0 0 0-6 6v10a6 6 0 0 0 6 6h10a6 6 0 0 0 6-6V7a6 6 0 0 0-6-6Zm4.2 16A4.2 4.2 0 0 1 17 21.2H7A4.2 4.2 0 0 1 2.8 17V7A4.2 4.2 0 0 1 7 2.8h10A4.2 4.2 0 0 1 21.2 7v10Z",
  facebook:
    "M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v2.9h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12Z",
  web: "M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm7.9 7h-3.4a18 18 0 0 0-1.6-4.5A9.6 9.6 0 0 1 19.9 7ZM12 2.4c.9 1.3 1.7 2.8 2.1 4.6H9.9c.4-1.8 1.2-3.3 2.1-4.6ZM2.7 14.4a9.7 9.7 0 0 1 0-4.8h3.9a20 20 0 0 0 0 4.8H2.7Zm1.4 2.6h3.4c.4 1.6.9 3.1 1.6 4.5A9.6 9.6 0 0 1 4.1 17Zm3.4-10H4.1a9.6 9.6 0 0 1 5-4.5C8.4 3.9 7.9 5.4 7.5 7ZM12 21.6c-.9-1.3-1.7-2.8-2.1-4.6h4.2c-.4 1.8-1.2 3.3-2.1 4.6Zm2.6-7.2H9.4a17.5 17.5 0 0 1 0-4.8h5.2a17.5 17.5 0 0 1 0 4.8Zm.3 7.1c.7-1.4 1.2-2.9 1.6-4.5h3.4a9.6 9.6 0 0 1-5 4.5Zm2.5-7.1a20 20 0 0 0 0-4.8h3.9a9.7 9.7 0 0 1 0 4.8h-3.9Z",
};

export function Socials() {
  const { manifest } = useStore();
  return (
    <div className="socials">
      {["discord", "youtube", "instagram", "facebook"]
        .filter((k) => manifest.links[k])
        .map((k) => (
          <button key={k} title={k} onClick={() => ext(manifest.links[k])}>
            <svg viewBox="0 0 24 24">
              <path d={ICONS[k]} />
            </svg>
          </button>
        ))}
    </div>
  );
}

export function fmtSize(b?: number) {
  if (!b) return "";
  return b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`;
}
