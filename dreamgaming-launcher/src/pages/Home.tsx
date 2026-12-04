import { useEffect, useState } from "react";
import { api, type ServerInfo } from "../api";
import { ARTICLE_URL, NEWS_CATS, newsImage, type WebNews } from "../config";
import { Icon, ext } from "../components/common";
import { useStore } from "../store";
import type { TKey } from "../i18n";

export function useServer(address: string, every = 30000) {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  useEffect(() => {
    let stop = false;
    const go = () =>
      api
        .queryServer(address, false)
        .then((i) => !stop && setInfo(i))
        .catch(() => !stop && setInfo(null));
    go();
    const iv = setInterval(go, every);
    return () => {
      stop = true;
      clearInterval(iv);
    };
  }, [address, every]);
  return info;
}

/** "pred 3 minutami" */
function ago(sec: number, t: (k: TKey) => string): string {
  if (!sec) return t("never");
  const d = Math.max(0, Math.floor(Date.now() / 1000) - sec);
  if (d < 60) return t("ago_now");
  if (d < 3600) return `${t("ago")} ${Math.floor(d / 60)} min`;
  if (d < 86400) return `${t("ago")} ${Math.floor(d / 3600)} h`;
  return `${t("ago")} ${Math.floor(d / 86400)} ${t("days")}`;
}

function fmtDate(n: WebNews): string {
  if (!n.time) return n.date;
  const d = new Date(n.time * 1000);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function NewsCard({ n }: { n: WebNews }) {
  const { t, lang } = useStore();
  const cat = NEWS_CATS[n.category] || NEWS_CATS.news;
  const img = newsImage(n);
  return (
    <article className="news-card" onClick={() => ext(ARTICLE_URL(n.id))}>
      <div className={`nc-img cat-${n.category}`} style={img ? { backgroundImage: `url("${img.replace(/"/g, "%22")}")`, backgroundPosition: n.image_pos || "center" } : undefined}>
        <span className="nc-tag" style={{ background: cat.color }}>
          {cat[lang] || cat.cs}
        </span>
      </div>
      <div className="nc-body">
        <h4>{n.title}</h4>
        <p>{n.perex}</p>
        <span className="nc-more">{t("read_more")}</span>
        <span className="nc-date">
          {t("published")}: {fmtDate(n)}
        </span>
      </div>
      <i className="nc-bar" />
    </article>
  );
}

export function Home() {
  const { t, settings, manifest, play, launching, winter, news, isDG, winterMod } = useStore();
  const last = settings?.last_address || manifest.server.address;
  const info = useServer(last);
  const dg = isDG(last);
  const winterOn = winter && settings?.winter_enabled !== false && !!settings?.installed[winterMod];

  return (
    <div className="page home">
      <div className="hello">
        <h2>{settings?.nick ? `${t("welcome")}, ${settings.nick}` : t("welcome")}</h2>
        <p>{t("slogan")}</p>
      </div>

      <h3 className="sec">{t("last_played")}</h3>
      <div className="last">
        <div className="last-info">
          <div className="last-name">
            <span className={`dot ${info?.online ? "on" : info ? "off" : ""}`} />
            {info?.hostname || (dg ? manifest.server.name : last)}
          </div>
          <div className="last-players">
            <Icon name="users" size={13} /> <b>{info?.online ? info.players : "–"}</b> / {info?.online ? info.max_players : "–"}
            {info?.online && <span className="muted"> · {info.ping} ms</span>}
            {info?.gamemode && <span className="muted"> · {info.gamemode}</span>}
          </div>
          <div className="last-when">
            {t("last_session")}: <b>{ago(settings?.last_played || 0, t)}</b>
            {dg && winterOn && (
              <span className="winter-on">
                <Icon name="snow" size={12} /> {t("winter_on")}
              </span>
            )}
          </div>
        </div>
        <button className="btn-play" disabled={launching} onClick={() => play(last, settings?.passwords?.[last] || "")}>
          <Icon name="play" size={14} />
          {launching ? t("connecting") : t("play")}
        </button>
      </div>

      <h3 className="sec">{t("latest_news")}</h3>
      <p className="sec-sub">{t("latest_news_sub")}</p>
      <div className="news-grid">
        {(news || []).slice(0, 4).map((n) => (
          <NewsCard key={n.id} n={n} />
        ))}
        {news === null && <p className="muted">{t("loading")}</p>}
        {news && !news.length && <p className="muted">{t("no_news")}</p>}
      </div>
    </div>
  );
}
