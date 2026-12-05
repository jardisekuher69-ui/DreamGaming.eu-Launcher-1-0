// Zakladni nastaveni launcheru. Vse ostatni (novinky, mody, sezona) se nacita z webu - launcher.json.
export const LAUNCHER_VERSION = "2.1.0";
// 2.1: navod na downgrade GTA (Steam / Rockstar Launcher -> 1.0)
export const DOWNGRADE_URL = "https://github.com/Zalexanninev15/Jetpack-Downgrader";
export const MANIFEST_URL = "https://dreamgaming.eu/launcher/launcher.json";
export const SERVER_LIST_URL = "https://api.open.mp/servers";
// 2.0: novinky z administrace webu (tabulka WEB_NEWS) - stejny zdroj jako stranka dreamgaming.eu/novinky
export const WEB_BASE = "https://dreamgaming.eu/";
export const NEWS_API_URL = "https://dreamgaming.eu/api/novinky.php?limit=8";
export const ARTICLE_URL = (id: number) => `https://dreamgaming.eu/clanky/clanek?id=${id}`;

// Pouzije se, kdyz web neodpovida
export const DEFAULT_MANIFEST: Manifest = {
  launcher: { version: LAUNCHER_VERSION, download: "https://dreamgaming.eu" },
  server: { name: "DreamGaming.eu", address: "play.dreamgaming.eu:8888", web: "https://dreamgaming.eu" },
  season: { winter_from: "12-01", winter_to: "02-28", force: "" },
  base: [],
  mods: [],
  news: [],
  links: {
    web: "https://dreamgaming.eu",
    vip: "https://dreamgaming.eu/obchod",
    discord: "https://discord.com/invite/9kMmXTMC2b",
    youtube: "https://www.youtube.com/@DreamgamingEu",
    instagram: "https://www.instagram.com/dreamgaming.eu/",
    facebook: "https://www.facebook.com/dreamgamingportal/",
  },
};

export type Lang = "cs" | "sk" | "en";
export type LText = Partial<Record<Lang, string>> | string;

export interface Package {
  id: string;
  name: LText;
  description?: LText;
  version: string;
  url: string;
  sha256: string;
  size?: number;
  season?: "winter" | "always";
  needs?: string[];
}

export interface NewsItem {
  date: string;
  tag?: string;
  title: LText;
  text: LText;
}

/** Novinka z webu (api/novinky.php) */
export interface WebNews {
  id: number;
  title: string;
  category: string;
  perex: string;
  image: string;
  image_pos: string;
  date: string;
  time: number;
}

/** Kategorie novinek - stejne nazvy a barvy jako na webu (core/web_news.php) */
export const NEWS_CATS: Record<string, { cs: string; sk: string; en: string; color: string }> = {
  update: { cs: "Aktualizace", sk: "Aktualizácia", en: "Update", color: "#38b6ff" },
  event: { cs: "Event", sk: "Event", en: "Event", color: "#4ade80" },
  news: { cs: "Novinka", sk: "Novinka", en: "News", color: "#d4b64a" },
  bug: { cs: "Chyby a bugy", sk: "Chyby a bugy", en: "Bugs", color: "#f87171" },
  akce: { cs: "Akce na serveru", sk: "Akcia na serveri", en: "Server action", color: "#fb923c" },
  soutez: { cs: "Soutěže", sk: "Súťaže", en: "Contests", color: "#c084fc" },
};

export function newsImage(n: WebNews): string {
  const i = (n.image || "").trim();
  if (!i) return "";
  return /^https?:\/\//i.test(i) ? i : WEB_BASE + i.replace(/^\.?\//, "");
}

export interface Manifest {
  /** 2.1: sha256 instalatoru - bez nej se aktualizace jen otevre v prohlizeci */
  launcher: { version: string; download: string; sha256?: string };
  server: { name: string; address: string; web?: string };
  season: { winter_from: string; winter_to: string; force?: string };
  base: Package[];
  mods: Package[];
  news?: NewsItem[];
  links: Record<string, string>;
}

export function lt(v: LText | undefined, lang: Lang): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  return v[lang] || v.cs || v.en || "";
}

/** Je zimni obdobi? (MM-DD, rozsah muze jit pres Novy rok) */
export function isWinter(m: Manifest, now = new Date()): boolean {
  if (m.season.force === "winter") return true;
  if (m.season.force === "off") return false;
  const md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const { winter_from: a, winter_to: b } = m.season;
  return a <= b ? md >= a && md <= b : md >= a || md <= b;
}

export function seasonOk(p: Package, m: Manifest): boolean {
  return !p.season || p.season === "always" || (p.season === "winter" && isWinter(m));
}

/** Je novejsi verze? ("1.2.0" > "1.1.9") */
export function newer(a: string, b: string): boolean {
  const x = a.split(".").map((n) => parseInt(n, 10) || 0);
  const y = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}
