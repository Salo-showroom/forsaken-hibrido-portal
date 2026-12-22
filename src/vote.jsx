import React, { useState, useEffect } from "react";
import { Award, ExternalLink, RefreshCw, Clock, Sparkles, LockKeyhole } from "lucide-react";
import { api, PageHeading } from "./shared";
import { pickLang } from "./copy";

const V = {
  offlineTitle: { es: "Servicio de votaciones en vivo no conectado", en: "Live voting service not connected", pt: "Serviço de votação ao vivo não conectado", ru: "Сервис голосования не подключен" },
  offlineDesc: { es: "Para votar y recibir Hojas de Alma automáticamente en tu cuenta, esta página debe apuntar al backend activo del servidor.", en: "To vote and claim Soul Leaves automatically, this site needs an active backend server.", pt: "Para votar e receber Folhas de Alma automaticamente na sua conta, esta página precisa do backend ativo do servidor.", ru: "Чтобы голосовать и получать Листья Души автоматически, нужен подключенный активный сервер." },
  cooldownNote: { es: "Disponible cada {h} horas. El voto se verifica automáticamente por el portal.", en: "Available every {h} hours. Your vote is verified automatically by the toplist.", pt: "Disponível a cada {h} horas. Seu voto é verificado automaticamente pelo portal.", ru: "Доступно каждые {h} ч. Голос проверяется рейтингом автоматически." }
};

function formatRemaining(ms) {
  if (ms <= 0) return "";
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function VotePage({ lang, t, user, setAuth, notify, errorText }) {
  const [data, setData] = useState(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    setOffline(false);
    try {
      setData(await api("/vote/sites"));
    } catch (err) {
      setOffline(true);
      notify(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); }, [user?.id]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!data) return (
    <section className="inner-page section-wrap">
      <PageHeading label="FORSAKEN HÍBRIDO · TOP MMORPG" title={t.voteTitle} description={t.voteDesc} />
      {offline ? (
        <div className="info-card centered-card">
          <LockKeyhole size={32} />
          <h3>{pickLang(lang, V.offlineTitle)}</h3>
          <p>{pickLang(lang, V.offlineDesc)}</p>
        </div>
      ) : <p>{t.loading}…</p>}
    </section>
  );

  return (
    <section className="inner-page section-wrap">
      <PageHeading label="FORSAKEN HÍBRIDO · TOP MMORPG" title={t.voteTitle} description={t.voteDesc} />

      {!user ? (
        <div className="info-card centered-card">
          <LockKeyhole size={32} />
          <h3>{t.voteLoginNeed}</h3>
          <p>{t.voteLoginDesc}</p>
          <div className="hero-buttons">
            <button className="gold-button" onClick={() => setAuth("register")}>{t.register}</button>
            <button className="outline-button" onClick={() => setAuth("login")}>{t.login}</button>
          </div>
        </div>
      ) : (
        <div className="leaves-banner info-card">
          <div>
            <span className="eyebrow">{t.leavesWallet}</span>
            <div className="leaves-stats">
              <div><strong>{data.leavesPending}</strong><span>{t.leavesPending}</span></div>
              <div><strong>{data.leavesDeliveredTotal}</strong><span>{t.leavesDelivered}</span></div>
            </div>
          </div>
          <button className="outline-button" onClick={load} disabled={busy}>
            <RefreshCw size={15} /> {t.refreshStatus}
          </button>
        </div>
      )}

      <div className="vote-grid">
        {data.sites.map(site => {
          const remaining = site.nextVoteAt ? Math.max(0, site.nextVoteAt - now) : 0;
          const locked = !!user && remaining > 0;
          return (
            <article className="info-card vote-card" key={site.id}>
              <div className="vote-card-head">
                <span className="eyebrow"><Award size={13} /> {site.name}</span>
                <span className="leaves-pill"><Sparkles size={13} /> +{site.rewardLeaves} {t.leavesUnit}</span>
              </div>
              <p className="small-note">
                {pickLang(lang, V.cooldownNote).replace("{h}", String(site.cooldownHours))}
              </p>
              {!user ? (
                <button className="outline-button" onClick={() => setAuth("login")}>{t.login}</button>
              ) : locked ? (
                <div className="cooldown-pill"><Clock size={15} /> {t.nextVoteIn}: {formatRemaining(remaining)}</div>
              ) : (
                <a className="gold-button" href={site.voteUrl} target="_blank" rel="noopener noreferrer">
                  {t.voteNow} <ExternalLink size={15} />
                </a>
              )}
            </article>
          );
        })}
      </div>

      {user && data.recentLogs?.length > 0 && (
        <div className="info-card" style={{ marginTop: 28 }}>
          <h3>{t.voteHistory}</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>{t.voteSite}</th><th>{t.leavesUnit}</th><th>{t.status}</th><th>{t.date}</th></tr>
              </thead>
              <tbody>
                {data.recentLogs.map(row => (
                  <tr key={row.id}>
                    <td>{row.site_id}</td>
                    <td>+{row.leaves_awarded}</td>
                    <td><span className={row.delivery_status === "delivered" ? "verified-label" : "pending-label"}>
                      {row.delivery_status === "delivered" ? t.delivered : t.queuedRealm}
                    </span></td>
                    <td>{new Date(row.created_at).toLocaleString(lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
