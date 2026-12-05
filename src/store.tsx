// Spolecny stav launcheru: nastaveni, manifest z webu, novinky z webu, stav hry, soubory z instalatoru, spusteni hry
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errText, type BundleInfo, type GameStatus, type ModState, type Settings } from "./api";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DEFAULT_MANIFEST, LAUNCHER_VERSION, MANIFEST_URL, NEWS_API_URL, isWinter, newer, type Lang, type Manifest, type WebNews } from "./config";
import { makeT, type TKey } from "./i18n";

export type Page = "home" | "servers" | "settings";

interface Toast {
  id: number;
  text: string;
  kind: "ok" | "err";
}

interface Store {
  settings: Settings | null;
  setSettings: (s: Settings) => Promise<void>;
  manifest: Manifest;
  news: WebNews[] | null;
  bundle: BundleInfo | null;
  status: GameStatus | null;
  sampOk: boolean;
  modStates: Record<string, ModState>;
  refreshGame: () => Promise<void>;
  lang: Lang;
  t: (k: TKey) => string;
  page: Page;
  setPage: (p: Page) => void;
  winter: boolean;
  toasts: Toast[];
  toast: (text: string, kind?: "ok" | "err") => void;
  launching: boolean;
  busy: string;
  play: (address: string, password: string) => Promise<void>;
  isDG: (address: string) => boolean;
  nickOpen: boolean;
  setNickOpen: (v: boolean) => void;
  installSamp: () => Promise<boolean>;
  /** 2.1: hra bezi (launcher zastavi animace a obnovovani) */
  playing: boolean;
  updateAvail: boolean;
  updateOpen: boolean;
  setUpdateOpen: (v: boolean) => void;
  updating: number | null;
  doUpdate: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("Store chybi");
  return s;
};

export const NICK_RE = /^[A-Za-z0-9_\[\].$=@()]{3,20}$/;
const NEWS_CACHE = "dg_news_cache";

function readNewsCache(): WebNews[] | null {
  try {
    const v = localStorage.getItem(NEWS_CACHE);
    return v ? (JSON.parse(v) as WebNews[]) : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<Settings | null>(null);
  const [manifest, setManifest] = useState<Manifest>(DEFAULT_MANIFEST);
  const [news, setNews] = useState<WebNews[] | null>(readNewsCache());
  const [bundle, setBundle] = useState<BundleInfo | null>(null);
  const [status, setStatus] = useState<GameStatus | null>(null);
  const [sampOk, setSampOk] = useState(false);
  const [modStates, setModStates] = useState<Record<string, ModState>>({});
  const [page, setPage] = useState<Page>("home");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [launching, setLaunching] = useState(false);
  const [busy, setBusy] = useState("");
  const [nickOpen, setNickOpen] = useState(false);
  const autoDone = useRef("");
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updating, setUpdating] = useState<number | null>(null);
  const updShown = useRef(false);

  const lang = ((settings?.lang as Lang) || "cs") as Lang;
  const t = useMemo(() => makeT(lang), [lang]);
  const winter = isWinter(manifest);
  const toast = useCallback((text: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((l) => [...l, { id, text, kind }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), kind === "err" ? 7000 : 3500);
  }, []);

  const refreshGame = useCallback(async () => {
    const s = settings;
    if (!s) return;
    const st = await api.gameStatus(s.gta_dir || "");
    setStatus(st);
    if (st.gta_found) {
      api.sampBundledOk().then(setSampOk).catch(() => setSampOk(false));
      const ids = Object.keys(settings.installed || {}).filter((k) => k !== "cleo" && k !== "modloader");
      if (ids.length) {
        try {
          const list = await api.modStates(ids);
          setModStates(Object.fromEntries(list.map((m) => [m.id, m])));
        } catch {
          /* slozka hry jeste neni ulozena */
        }
      }
    } else {
      setSampOk(false);
    }
  }, [settings]);

  const setSettings = useCallback(async (s: Settings) => {
    setSettingsState(s);
    await api.saveSettings(s);
  }, []);

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettingsState(s);
      api.saveSettings(s).catch(() => {});
    });
    api.bundleInfo().then(setBundle).catch(() => setBundle(null));
    api
      .fetchJson<Manifest>(MANIFEST_URL)
      .then((m) => setManifest({ ...DEFAULT_MANIFEST, ...m, links: { ...DEFAULT_MANIFEST.links, ...(m.links || {}) } }))
      .catch(() => {});
    const loadNews = () =>
      playingRef.current
        ? Promise.resolve()
        : api
        .fetchJson<{ ok: boolean; news: WebNews[] }>(NEWS_API_URL)
        .then((d) => {
          if (d && Array.isArray(d.news)) {
            setNews(d.news);
            try {
              localStorage.setItem(NEWS_CACHE, JSON.stringify(d.news));
            } catch {
              /* bez cache */
            }
          }
        })
        .catch(() => setNews((n) => n ?? []));
    loadNews();
    const iv = setInterval(loadNews, 10 * 60 * 1000);
    // 2.1: hra spustena / ukoncena (posila jadro launcheru)
    api.gameRunning().then((r) => {
      playingRef.current = r;
      setPlaying(r);
    }).catch(() => {});
    const un = listen<boolean>("game-state", (e) => {
      playingRef.current = e.payload;
      setPlaying(e.payload);
      if (!e.payload) loadNews();
    });
    return () => {
      clearInterval(iv);
      un.then((f) => f());
    };
  }, []);

  // 2.1: automaticke aktualizace launcheru (verze + sha256 z launcher.json na webu)
  const updateAvail = newer(manifest.launcher.version, LAUNCHER_VERSION);
  useEffect(() => {
    if (updateAvail && !updShown.current) {
      updShown.current = true;
      setUpdateOpen(true);
    }
  }, [updateAvail]);
  useEffect(() => {
    const un = listen<{ id: string; done: number; total: number }>("dl-progress", (e) => {
      if (e.payload.id === "launcher") setUpdating(e.payload.total ? Math.round((e.payload.done / e.payload.total) * 100) : 0);
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  useEffect(() => {
    refreshGame();
  }, [refreshGame]);

  // SA-MP z instalatoru do slozky hry
  const installSamp = useCallback(async () => {
    setBusy(t("samp_installing"));
    try {
      await api.installSamp();
      toast(t("samp_installed"));
      await refreshGame();
      return true;
    } catch (e) {
      toast(errText(e), "err");
      return false;
    } finally {
      setBusy("");
    }
  }, [t, toast, refreshGame]);

  // po spusteni: chybi SA-MP -> nainstalovat z instalatoru;
  // 2.1: hra zustava originalni - mody a CLEO od starsi verze launcheru se vypnou a smazou
  useEffect(() => {
    if (!settings || !status?.gta_found || !bundle) return;
    const key = settings.gta_dir;
    if (autoDone.current === key) return;
    autoDone.current = key;
    (async () => {
      if (Object.keys(settings.installed || {}).length > 0 || settings.winter_enabled) {
        try {
          if ((await api.cleanupMods()) > 0) toast(t("mods_removed"));
          setSettingsState(await api.getSettings());
        } catch (e) {
          toast(errText(e), "err");
        }
      }
      if (bundle.samp && !status.samp_found) await installSamp();
    })();
  }, [settings, status, bundle, installSamp, toast, t]);

  const doUpdate = useCallback(async () => {
    const { download, sha256 } = manifest.launcher;
    if (!sha256 || !/^[0-9a-fA-F]{64}$/.test(sha256)) {
      // bez kontrolniho souctu se nic samo neinstaluje - jen odkaz ke stazeni
      openUrl(download).catch(() => {});
      return;
    }
    setUpdating(0);
    try {
      await api.updateLauncher(download, sha256);
    } catch (e) {
      toast(errText(e), "err");
      setUpdating(null);
    }
  }, [manifest, toast]);

  const isDG = useCallback(
    (address: string) => address.trim().toLowerCase() === manifest.server.address.toLowerCase(),
    [manifest],
  );

  const play = useCallback(
    async (address: string, password: string) => {
      if (!settings) return;
      if (!NICK_RE.test(settings.nick)) {
        toast(t("err_nick"), "err");
        setNickOpen(true);
        return;
      }
      if (!status?.gta_found) {
        toast(t("err_gta"), "err");
        setPage("settings");
        return;
      }
      if (!status.samp_found) {
        if (!bundle?.samp || !(await installSamp())) {
          setPage("settings");
          return;
        }
      }
      if (playingRef.current) {
        toast(t("game_running"), "err");
        return;
      }
      if (status.version_kind === "new") toast(t("gta_new_warn"), "err");
      setLaunching(true);
      try {
        // 2.1: originalni hra - zadne mody ani CLEO
        const warn = await api.launchGame({ address, nick: settings.nick, password, allMods: Object.keys(settings.installed || {}), activeMods: [], cleo: false });
        toast(t("game_started"));
        if (warn) toast(warn, "err");
        setSettingsState(await api.getSettings());
        await refreshGame();
      } catch (e) {
        toast(errText(e), "err");
      } finally {
        setTimeout(() => setLaunching(false), 1500);
      }
    },
    [settings, status, bundle, refreshGame, toast, t, installSamp],
  );

  const value: Store = {
    settings,
    setSettings,
    manifest,
    news,
    bundle,
    status,
    sampOk,
    modStates,
    refreshGame,
    lang,
    t,
    page,
    setPage,
    winter,
    toasts,
    toast,
    launching,
    busy,
    play,
    isDG,
    nickOpen,
    setNickOpen,
    installSamp,
    playing,
    updateAvail,
    updateOpen,
    setUpdateOpen,
    updating,
    doUpdate,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
