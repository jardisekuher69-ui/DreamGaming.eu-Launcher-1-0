import { useEffect, useMemo, useState } from "react";
import { api, errText, type ServerInfo } from "../api";
import { SERVER_LIST_URL } from "../config";
import { useStore } from "../store";

// Polozka ze seznamu open.mp (api.open.mp/servers)
interface ListEntry {
  ip: string;
  hn: string;
  pc: number;
  pm: number;
  gm: string;
  la: string;
  pa: boolean;
  omp: boolean;
}

function mapEntry(x: any): ListEntry | null {
  const ip = String(x?.ip ?? x?.core?.ip ?? "");
  if (!ip) return null;
  const c = x.core ?? x;
  return {
    ip,
    hn: String(c.hn ?? c.hostname ?? ip),
    pc: Number(c.pc ?? c.players ?? 0),
    pm: Number(c.pm ?? c.maxplayers ?? 0),
    gm: String(c.gm ?? c.gamemode ?? ""),
    la: String(c.la ?? c.language ?? ""),
    pa: Boolean(c.pa ?? c.password ?? false),
    omp: Boolean(c.omp ?? false),
  };
}

export function useFav() {
  const { settings, setSettings, manifest } = useStore();
  const favs = settings?.favorites || [];
  const isFav = (a: string) => favs.includes(a) || a === manifest.server.address;
  const toggle = (a: string) => {
    if (!settings || a === manifest.server.address) return;
    const f = favs.includes(a) ? favs.filter((x) => x !== a) : [...favs, a];
    setSettings({ ...settings, favorites: f });
  };
  return { favs, isFav, toggle };
}

/** Detail serveru: hraci, ping, heslo, pripojeni */
export function ServerDetail({ address, onClose }: { address: string; onClose?: () => void }) {
  const { t, play, launching, playing, isDG, settings, setSettings } = useStore();
  const { isFav, toggle } = useFav();
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [pass, setPass] = useState(settings?.passwords?.[address] || "");

  const load = () => {
    setLoading(true);
    api
      .queryServer(address, true)
      .then(setInfo)
      .catch(() => setInfo(null))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    setInfo(null);
    setPass(settings?.passwords?.[address] || "");
    load();
  }, [address]);

  const connect = async () => {
    if (settings && pass && settings.passwords?.[address] !== pass) {
      await setSettings({ ...settings, passwords: { ...(settings.passwords || {}), [address]: pass } });
    }
    play(address, pass);
  };
  const web = info?.rules.find(([k]) => k === "weburl")?.[1];
  const ver = info?.rules.find(([k]) => k === "version")?.[1];

  return (
    <aside className="detail">
      <div className="d-head">
        <h3>{info?.hostname || address}</h3>
        {onClose && (
          <button className="icon" onClick={onClose} title={t("close")}>
            ✕
          </button>
        )}
      </div>
      {isDG(address) && <span className="tag">{t("official")}</span>}
      <div className="d-grid">
        <span>{t("address")}</span>
        <b className="sel">{address}</b>
        <span>{t("players")}</span>
        <b>{info?.online ? `${info.players} / ${info.max_players}` : loading ? t("loading") : t("offline")}</b>
        <span>{t("ping")}</span>
        <b>{info?.online ? `${info.ping} ms` : "–"}</b>
        <span>{t("mode")}</span>
        <b>{info?.gamemode || "–"}</b>
        <span>{t("language")}</span>
        <b>{info?.language || "–"}</b>
        {ver && (
          <>
            <span>{t("version")}</span>
            <b>{ver}</b>
          </>
        )}
        {web && (
          <>
            <span>{t("web")}</span>
            <b className="sel">{web}</b>
          </>
        )}
      </div>
      {info?.password && (
        <label className="field">
          <span>{t("password")}</span>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </label>
      )}
      <div className="d-actions">
        <button className="btn" disabled={launching || playing} onClick={connect}>
          {playing ? t("game_running") : launching ? t("connecting") : t("connect")}
        </button>
        {!isDG(address) && (
          <button className="btn-ghost" onClick={() => toggle(address)} title={isFav(address) ? t("remove_fav") : t("add_fav")}>
            {isFav(address) ? "★" : "☆"}
          </button>
        )}
        <button className="btn-ghost" onClick={load} title={t("refresh")}>
          ⟳
        </button>
      </div>
      <h4>{t("player_list")}</h4>
      <div className="players">
        {info?.player_list.length ? (
          info.player_list.map((p, i) => (
            <div key={i} className="pl">
              <span>{p.name}</span>
              <span className="muted">{p.score}</span>
            </div>
          ))
        ) : (
          <p className="muted small">{info?.online && info.players > 0 ? t("player_list_none") : "–"}</p>
        )}
      </div>
    </aside>
  );
}

type SortKey = "pc" | "hn" | "gm" | "la";
type Tab = "all" | "fav" | "add";

function AllServers({ sel, setSel }: { sel: string | null; setSel: (a: string) => void }) {
  const { t, manifest } = useStore();
  const { isFav, toggle } = useFav();
  const [list, setList] = useState<ListEntry[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [hideEmpty, setHideEmpty] = useState(false);
  const [hideFull, setHideFull] = useState(false);
  const [hidePass, setHidePass] = useState(false);
  const [onlyOmp, setOnlyOmp] = useState(false);
  const [sort, setSort] = useState<SortKey>("pc");
  const [desc, setDesc] = useState(true);
  const [limit, setLimit] = useState(200);

  const load = () => {
    setErr("");
    setList(null);
    api
      .fetchJson<any[]>(SERVER_LIST_URL)
      .then((d) => setList((Array.isArray(d) ? d : []).map(mapEntry).filter(Boolean) as ListEntry[]))
      .catch((e) => setErr(errText(e)));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    if (!list) return [];
    const s = q.trim().toLowerCase();
    let l = list.filter(
      (x) =>
        (!s || `${x.hn} ${x.gm} ${x.la} ${x.ip}`.toLowerCase().includes(s)) &&
        (!hideEmpty || x.pc > 0) &&
        (!hideFull || x.pc < x.pm) &&
        (!hidePass || !x.pa) &&
        (!onlyOmp || x.omp),
    );
    l = [...l].sort((a, b) => {
      const r = sort === "pc" ? a.pc - b.pc : String(a[sort]).localeCompare(String(b[sort]));
      return desc ? -r : r;
    });
    const dg = manifest.server.address.toLowerCase();
    return [...l.filter((x) => x.ip.toLowerCase() === dg), ...l.filter((x) => x.ip.toLowerCase() !== dg)];
  }, [list, q, hideEmpty, hideFull, hidePass, onlyOmp, sort, desc, manifest]);

  const th = (k: SortKey, label: string, w?: number) => (
    <th
      style={w ? { width: w } : undefined}
      className={sort === k ? "sorted" : ""}
      onClick={() => {
        if (sort === k) setDesc(!desc);
        else {
          setSort(k);
          setDesc(k === "pc");
        }
      }}
    >
      {label} {sort === k ? (desc ? "▾" : "▴") : ""}
    </th>
  );

  return (
    <>
      <div className="toolbar">
        <input className="search" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="chk"><input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} /> {t("hide_empty")}</label>
        <label className="chk"><input type="checkbox" checked={hideFull} onChange={(e) => setHideFull(e.target.checked)} /> {t("hide_full")}</label>
        <label className="chk"><input type="checkbox" checked={hidePass} onChange={(e) => setHidePass(e.target.checked)} /> {t("hide_pass")}</label>
        <label className="chk"><input type="checkbox" checked={onlyOmp} onChange={(e) => setOnlyOmp(e.target.checked)} /> {t("only_omp")}</label>
      </div>
      {err ? (
        <div className="empty">
          <p>{t("load_failed")}</p>
          <p className="muted small">{err}</p>
          <button className="btn" onClick={load}>{t("retry")}</button>
        </div>
      ) : !list ? (
        <div className="empty muted">{t("loading")}</div>
      ) : (
        <div className="table-wrap">
          <table className="srv-table">
            <thead>
              <tr>
                <th style={{ width: 30 }}></th>
                {th("hn", t("name"))}
                {th("pc", t("players"), 110)}
                {th("gm", t("mode"), 140)}
                {th("la", t("language"), 90)}
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((x) => (
                <tr key={x.ip} className={`${sel === x.ip ? "sel" : ""} ${x.ip.toLowerCase() === manifest.server.address.toLowerCase() ? "dg" : ""}`} onClick={() => setSel(x.ip)}>
                  <td>
                    <button
                      className={`star ${isFav(x.ip) ? "on" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(x.ip);
                      }}
                    >
                      {isFav(x.ip) ? "★" : "☆"}
                    </button>
                  </td>
                  <td className="hn">
                    {x.pa && <span title={t("password")}>🔒 </span>}
                    {x.hn}
                  </td>
                  <td className="num">{x.pc} / {x.pm}</td>
                  <td className="muted">{x.gm}</td>
                  <td className="muted">{x.la}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > limit && (
            <button className="btn-ghost more" onClick={() => setLimit(limit + 200)}>
              {t("show_more")} ({shown.length - limit})
            </button>
          )}
        </div>
      )}
    </>
  );
}

function FavServers({ sel, setSel }: { sel: string | null; setSel: (a: string) => void }) {
  const { t, manifest } = useStore();
  const { favs, toggle } = useFav();
  const all = [manifest.server.address, ...favs.filter((f) => f !== manifest.server.address)];
  const [infos, setInfos] = useState<Record<string, ServerInfo>>({});
  const load = () => api.queryMany(all).then((l) => setInfos(Object.fromEntries(l.map((i) => [i.address, i])))).catch(() => {});
  useEffect(() => {
    load();
  }, [favs.join(","), manifest.server.address]);
  return (
    <div className="fav-list">
      {all.map((a) => {
        const i = infos[a];
        const dg = a === manifest.server.address;
        return (
          <div key={a} className={`fav ${sel === a ? "sel" : ""} ${dg ? "dg" : ""}`} onClick={() => setSel(a)}>
            <span className={`dot ${i?.online ? "on" : "off"}`} />
            <div className="fav-name">
              <b>{i?.hostname || (dg ? manifest.server.name : a)}</b>
              <span className="muted small">{a}{dg ? ` · ${t("official")}` : ""}</span>
            </div>
            <span className="num">{i?.online ? `${i.players} / ${i.max_players}` : "–"}</span>
            <span className="muted small">{i?.online ? `${i.ping} ms` : ""}</span>
            {!dg && (
              <button
                className="star on"
                title={t("remove_fav")}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(a);
                }}
              >
                ★
              </button>
            )}
          </div>
        );
      })}
      {!favs.length && <p className="muted small pad">{t("fav_empty")}</p>}
    </div>
  );
}

function AddServer({ onAdded }: { onAdded: (a: string) => void }) {
  const { t, settings, setSettings, toast } = useStore();
  const { favs } = useFav();
  const [add, setAdd] = useState("");
  const doAdd = () => {
    const a = add.trim().replace(/^samp:\/\//i, "").replace(/\/$/, "");
    if (!/^[A-Za-z0-9.\-]+(:\d{1,5})?$/.test(a) || !settings) {
      toast(t("fav_add_ph"), "err");
      return;
    }
    const full = a.includes(":") ? a : `${a}:7777`;
    if (!favs.includes(full)) setSettings({ ...settings, favorites: [...favs, full] });
    setAdd("");
    toast(t("fav_added"));
    onAdded(full);
  };
  return (
    <div className="card add-card">
      <p className="muted">{t("add_info")}</p>
      <div className="row">
        <input className="search" placeholder={t("fav_add_ph")} value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && doAdd()} />
        <button className="btn" onClick={doAdd}>{t("add")}</button>
      </div>
    </div>
  );
}

export function Servers() {
  const { t, manifest } = useStore();
  const { favs } = useFav();
  const [tab, setTab] = useState<Tab>("all");
  const [sel, setSel] = useState<string | null>(manifest.server.address);
  return (
    <div className="page servers">
      <div className="hello">
        <h2>{t("nav_servers")}</h2>
        <p>{t("servers_sub")}</p>
      </div>
      <div className="tabs">
        <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>{t("tab_all")}</button>
        <button className={tab === "fav" ? "on" : ""} onClick={() => setTab("fav")}>★ {t("tab_fav")} ({favs.length + 1})</button>
        <button className={tab === "add" ? "on" : ""} onClick={() => setTab("add")}>+ {t("tab_add")}</button>
      </div>
      <div className="srv-wrap">
        <div className="srv-main">
          {tab === "all" && <AllServers sel={sel} setSel={setSel} />}
          {tab === "fav" && <FavServers sel={sel} setSel={setSel} />}
          {tab === "add" && (
            <AddServer
              onAdded={(a) => {
                setSel(a);
                setTab("fav");
              }}
            />
          )}
        </div>
        {sel ? <ServerDetail address={sel} onClose={() => setSel(null)} /> : <aside className="detail empty muted">{t("select_server")}</aside>}
      </div>
    </div>
  );
}
