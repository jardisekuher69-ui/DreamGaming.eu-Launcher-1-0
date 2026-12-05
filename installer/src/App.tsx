// Instalace a odinstalace DreamGaming Launcheru - stejny vzhled jako launcher (menu s kroky vlevo)
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { errMsg, guessLang, makeT, type Lang, type TKey } from "./i18n";

const DISCORD = "https://discord.com/invite/9kMmXTMC2b";
const APP_FOLDER = "DreamGaming Launcher";

interface StartInfo {
  mode: "install" | "uninstall";
  dir: string;
  existing: boolean;
  version: string;
  payload: boolean;
  temp_copy: boolean;
}

interface Prog {
  pct: number;
  phase: string;
}

function Logo({ size = 26 }: { size?: number }) {
  return (
    <div className="brand">
      <img src="/logo_dg.png" width={size} height={size} alt="" />
      <span className="brand-name">
        <b>DREAM</b>
        <i>GAMING</i>
      </span>
    </div>
  );
}

function Steps({ items, at }: { items: string[]; at: number }) {
  return (
    <ol className="steps">
      {items.map((s, i) => (
        <li key={s} className={i === at ? "on" : i < at ? "done" : ""}>
          <span className="num">{i < at ? "✓" : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function Bar({ p, t }: { p: Prog; t: (k: TKey) => string }) {
  const key = `ph_${p.phase}` as TKey;
  return (
    <div className="progress">
      <div className="bar">
        <div style={{ width: `${p.pct}%` }} />
      </div>
      <div className="bar-txt">
        <span>{t(key) || p.phase}</span>
        <b>{p.pct} %</b>
      </div>
    </div>
  );
}

export function App() {
  const [info, setInfo] = useState<StartInfo | null>(null);
  const [lang, setLang] = useState<Lang>(guessLang());
  const t = useMemo(() => makeT(lang), [lang]);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState("");
  const [desktop, setDesktop] = useState(true);
  const [keep, setKeep] = useState(true);
  const [prog, setProg] = useState<Prog>({ pct: 0, phase: "prepare" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    invoke<StartInfo>("start_info").then((i) => {
      setInfo(i);
      setDir(i.dir);
    });
    const un = listen<Prog>("setup-progress", (e) => setProg(e.payload));
    return () => {
      un.then((f) => f());
    };
  }, []);

  const uninstallMode = info?.mode === "uninstall";
  useEffect(() => {
    getCurrentWindow()
      .setTitle(uninstallMode ? t("title_uninstall") : t("title_install"))
      .catch(() => {});
  }, [uninstallMode, t]);

  const quit = () => {
    if (!busy) invoke("quit").catch(() => getCurrentWindow().close());
  };

  const pickDir = async () => {
    const d = await open({ directory: true, multiple: false, defaultPath: dir, title: t("folder_label") });
    if (typeof d !== "string" || !d) return;
    const clean = d.replace(/[\\/]+$/, "");
    const last = clean.split(/[\\/]/).pop() || "";
    // vybrana obecna slozka (napr. C:\Hry) -> launcher do podslozky, at se nic nemicha
    setDir(last.toLowerCase() === APP_FOLDER.toLowerCase() ? clean : `${clean}\\${APP_FOLDER}`);
  };

  const runInstall = async () => {
    setErr("");
    setBusy(true);
    setStep(2);
    setProg({ pct: 0, phase: "prepare" });
    try {
      await invoke("install", { dir, desktop, lang });
      setStep(3);
    } catch (e) {
      setErr(errMsg(e, t));
    } finally {
      setBusy(false);
    }
  };

  const runUninstall = async () => {
    setErr("");
    setBusy(true);
    setStep(1);
    setProg({ pct: 0, phase: "remove" });
    try {
      await invoke("uninstall", { dir, keep });
      setStep(2);
    } catch (e) {
      setErr(errMsg(e, t));
    } finally {
      setBusy(false);
    }
  };

  const launch = async () => {
    try {
      await invoke("launch_app", { dir });
      quit();
    } catch (e) {
      setErr(errMsg(e, t));
    }
  };

  if (!info) return <div className="setup" />;

  const steps = uninstallMode
    ? [t("st_confirm"), t("st_remove"), t("st_bye")]
    : [t("st_welcome"), t("st_folder"), t("st_install"), t("st_done")];

  return (
    <div className="setup">
      <aside className="side">
        <Logo />
        <Steps items={steps} at={step} />
        <div className="side-foot">
          DreamGaming.eu © {new Date().getFullYear()}
          <br />
          Launcher {info.version}
        </div>
      </aside>

      <section className="main">
        <header className="top" data-tauri-drag-region>
          <div className="langs">
            {(["cs", "en"] as Lang[]).map((l) => (
              <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)} title={t("lang_label")}>
                {l === "cs" ? "CZ" : "EN"}
              </button>
            ))}
          </div>
          <button className="win" onClick={() => getCurrentWindow().minimize()} aria-label="minimize">
            –
          </button>
          <button className="win close" disabled={busy} onClick={quit} aria-label="close">
            ✕
          </button>
        </header>

        <div className="body">
          {/* ---------------- instalace */}
          {!uninstallMode && step === 0 && (
            <>
              <h1>{info.existing ? t("welcome_update_h") : t("welcome_h")}</h1>
              <p className="lead">{info.existing ? t("welcome_update_p") : t("welcome_p")}</p>
              <ul className="feat">
                <li>{t("welcome_list1")}</li>
                <li>{t("welcome_list2")}</li>
                <li>{t("welcome_list3")}</li>
              </ul>
              {!info.payload && <div className="err">{t("E_PAYLOAD")}</div>}
            </>
          )}
          {!uninstallMode && step === 1 && (
            <>
              <h1>{t("folder_h")}</h1>
              <p className="lead">{t("folder_p")}</p>
              <span className="label">{t("folder_label")}</span>
              <div className="row">
                <input readOnly value={dir} />
                <button className="btn-ghost" onClick={pickDir}>
                  {t("change")}
                </button>
              </div>
              <label className="check">
                <input type="checkbox" checked={desktop} onChange={(e) => setDesktop(e.target.checked)} />
                {t("opt_desktop")}
              </label>
            </>
          )}
          {!uninstallMode && step === 2 && (
            <>
              <h1>{t("installing_h")}</h1>
              <p className="lead">{t("installing_p")}</p>
              <Bar p={prog} t={t} />
            </>
          )}
          {!uninstallMode && step === 3 && (
            <>
              <h1 className="big">{t("done_h")}</h1>
              <p className="lead">{t("done_p")}</p>
              <p className="see">{t("done_p2")}</p>
            </>
          )}

          {/* ---------------- odinstalace */}
          {uninstallMode && step === 0 && (
            <>
              <h1>{t("confirm_h")}</h1>
              <p className="lead">{t("confirm_p")}</p>
              <label className="check box">
                <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
                {t("keep")}
              </label>
            </>
          )}
          {uninstallMode && step === 1 && (
            <>
              <h1>{t("removing_h")}</h1>
              <p className="lead">{t("removing_p")}</p>
              <Bar p={prog} t={t} />
            </>
          )}
          {uninstallMode && step === 2 && (
            <>
              <h1 className="big">{t("bye_h")}</h1>
              <p className="lead">{t("bye_p")}</p>
              <p className="see">
                {t("bye_p2")} <span>{t("bye_see")}</span>
              </p>
            </>
          )}

          {err && (
            <div className="err">
              <b>{t("err_h")}</b>
              <br />
              {err}
            </div>
          )}
        </div>

        <footer className="actions">
          {!uninstallMode && step === 0 && (
            <>
              <button className="btn-ghost" onClick={quit}>{t("cancel")}</button>
              <button className="btn" disabled={!info.payload} onClick={() => setStep(1)}>{t("next")}</button>
            </>
          )}
          {!uninstallMode && step === 1 && (
            <>
              <button className="btn-ghost" onClick={() => setStep(0)}>{t("back")}</button>
              <button className="btn" disabled={!dir} onClick={runInstall}>{info.existing ? t("update") : t("install")}</button>
            </>
          )}
          {!uninstallMode && step === 2 && err && (
            <>
              <button className="btn-ghost" onClick={quit}>{t("close")}</button>
              <button className="btn" onClick={() => { setErr(""); setStep(1); }}>{t("retry")}</button>
            </>
          )}
          {!uninstallMode && step === 3 && (
            <>
              <button className="btn-ghost" onClick={quit}>{t("close")}</button>
              <button className="btn" onClick={launch}>{t("launch")}</button>
            </>
          )}
          {uninstallMode && step === 0 && (
            <>
              <button className="btn-ghost" onClick={quit}>{t("stay")}</button>
              <button className="btn danger" onClick={runUninstall}>{t("do_uninstall")}</button>
            </>
          )}
          {uninstallMode && step === 1 && err && (
            <>
              <button className="btn-ghost" onClick={quit}>{t("close")}</button>
              <button className="btn" onClick={() => { setErr(""); setStep(0); }}>{t("retry")}</button>
            </>
          )}
          {uninstallMode && step === 2 && (
            <>
              <button className="btn-ghost" onClick={() => openUrl(DISCORD).catch(() => {})}>{t("feedback")}</button>
              <button className="btn" onClick={quit}>{t("close")}</button>
            </>
          )}
        </footer>
      </section>
    </div>
  );
}
