// Spolecny stav launcheru: nastaveni, manifest z webu, novinky z webu, stav hry, soubory z instalatoru, spusteni hry
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errText, type BundleInfo, type GameStatus, type ModState, type Settings } from "./api";
import { DEFAULT_MANIFEST, MANIFEST_URL, NEWS_API_URL, isWinter, seasonOk, type Lang, type Manifest, type WebNews } from "./config";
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
  installWinter: () => Promise<boolean>;
  winterMod: string;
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

  const lang = ((settings?.lang as Lang) || "cs") as Lang;
  const t = useMemo(() => makeT(lang), [lang]);
  const winter = isWinter(manifest);
  // zimni mod: z instalatoru, jinak z manifestu na webu
  const winterMod = useMemo(() => {
    const b = Object.keys(bundle?.mods || {})[0];
    if (b) return b;
    return manifest.mods.find((m) => m.season === "winter")?.id || "zima";
  }, [bundle, manifest]);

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
      const ids = Array.from(new Set([...manifest.mods.map((m) => m.id), ...Object.keys(bundle?.mods || {})]));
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
  }, [settings, manifest, bundle]);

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
      api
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
    return () => clearInterval(iv);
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

  // zimni mod z instalatoru (i CLEO a Mod Loader, ktere potrebuje)
  const installWinter = useCallback(async () => {
    if (!bundle?.mods[winterMod]) return false;
    setBusy(t("winter_installing"));
    try {
      let s = await api.getSettings();
      const st = await api.gameStatus(s.gta_dir || "");
      for (const need of ["cleo", "modloader"]) {
        const have = s.installed[need] || (need === "cleo" && st.cleo_found) || (need === "modloader" && st.modloader_found);
        if (have) continue;
        if (bundle.base[need]) await api.installBundled("base", need);
        else {
          const b = manifest.base.find((x) => x.id === need);
          if (b) await api.installPackage("base", b.id, b.url, b.sha256, b.version);
        }
      }
      await api.installBundled("mod", winterMod);
      s = await api.getSettings();
      setSettingsState(s);
      toast(t("winter_installed"));
      await refreshGame();
      return true;
    } catch (e) {
      toast(errText(e), "err");
      return false;
    } finally {
      setBusy("");
    }
  }, [bundle, winterMod, manifest, t, toast, refreshGame]);

  // po spusteni: chybi SA-MP -> nainstalovat z instalatoru; v zime zimni mod
  useEffect(() => {
    if (!settings || !status?.gta_found || !bundle) return;
    const key = settings.gta_dir;
    if (autoDone.current === key) return;
    autoDone.current = key;
    (async () => {
      if (bundle.samp && !status.samp_found) await installSamp();
      if (winter && settings.winter_enabled && bundle.mods[winterMod] && settings.installed[winterMod] !== bundle.mods[winterMod]) await installWinter();
    })();
  }, [settings, status, bundle, winter, winterMod, installSamp, installWinter]);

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
      const dg = isDG(address);
      const winterOn = settings.winter_enabled !== false;
      const modIds = Array.from(new Set([...manifest.mods.map((m) => m.id), ...Object.keys(bundle?.mods || {})]));
      const wanted = modIds.filter((id) => {
        if (!settings.installed[id] || settings.mod_enabled[id] === false) return false;
        const p = manifest.mods.find((m) => m.id === id);
        if (id === winterMod) return winter && winterOn;
        return p ? seasonOk(p, manifest) : true;
      });
      const active = dg || settings.mods_on_foreign ? wanted : [];
      setLaunching(true);
      try {
        await api.launchGame({ address, nick: settings.nick, password, allMods: modIds, activeMods: active, cleo: dg && active.length > 0 });
        toast(t("game_started"));
        setSettingsState(await api.getSettings());
        await refreshGame();
      } catch (e) {
        toast(errText(e), "err");
      } finally {
        setTimeout(() => setLaunching(false), 1500);
      }
    },
    [settings, status, manifest, bundle, winter, winterMod, isDG, refreshGame, toast, t, installSamp],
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
    installWinter,
    winterMod,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
