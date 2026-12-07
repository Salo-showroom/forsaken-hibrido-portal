import React from "react";
import { Play } from "lucide-react";
import { PageHeading } from "./shared";

export function VideoEmbed({ url, title }) {
  if (!url) return null;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  const host = parsed.hostname.toLowerCase();

  if (["www.youtube.com", "youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"].includes(host)) {
    let vid = "";
    if (host === "youtu.be") vid = parsed.pathname.slice(1).split("/")[0];
    else if (parsed.pathname.startsWith("/embed/")) vid = parsed.pathname.split("/embed/")[1]?.split("/")[0] || "";
    else if (parsed.pathname.startsWith("/shorts/")) vid = parsed.pathname.split("/shorts/")[1]?.split("/")[0] || "";
    else vid = parsed.searchParams.get("v") || "";
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(vid)) return null;
    return (
      <div className="video-frame">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${vid}`}
          title={title || "YouTube video"}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
        />
      </div>
    );
  }

  if (["www.twitch.tv", "twitch.tv", "player.twitch.tv"].includes(host)) {
    const parent = typeof window !== "undefined" ? window.location.hostname : "localhost";
    const parts = parsed.pathname.split("/").filter(Boolean);
    let src = "";
    if (host === "player.twitch.tv") src = url;
    else if (parts[0] === "videos" && parts[1]) src = `https://player.twitch.tv/?video=${encodeURIComponent(parts[1])}&parent=${encodeURIComponent(parent)}&autoplay=false`;
    else if (parts[0]) src = `https://player.twitch.tv/?channel=${encodeURIComponent(parts[0])}&parent=${encodeURIComponent(parent)}&autoplay=false`;
    if (!src) return null;
    return (
      <div className="video-frame">
        <iframe src={src} title={title || "Twitch"} allowFullScreen loading="lazy" />
      </div>
    );
  }

  if (/\.mp4($|\?)/i.test(parsed.pathname + parsed.search)) {
    return (
      <div className="video-frame">
        <video controls preload="metadata" src={url} />
      </div>
    );
  }

  return null;
}

export default function VideosPage({ site, lang, t, text }) {
  const videos = site.content.videos || [];
  return (
    <section className="inner-page section-wrap">
      <PageHeading label="E Y R D A · MEDIA" title={t.videosTitle} description={t.videosDesc} />
      {!videos.length ? (
        <div className="info-card centered-card">
          <Play size={34} />
          <p>{t.videosEmpty}</p>
        </div>
      ) : (
        <div className="video-grid">
          {videos.map((v, i) => (
            <article className="info-card video-card" key={v.id || i}>
              <VideoEmbed url={v.url} title={text(v.title)} />
              <div className="video-meta">
                <span className="eyebrow">{text(v.category)}</span>
                <h3>{text(v.title)}</h3>
                <time>{v.date}</time>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
