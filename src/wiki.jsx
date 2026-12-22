import React, { useEffect, useMemo, useRef, useState } from "react";
import { pickLang } from "./copy";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Compass,
  Crown,
  Flame,
  Search,
  Shield,
  Sparkles,
  Swords,
  Users,
  X,
} from "lucide-react";
import { Modal } from "./shared";
import { asset } from "./shared";
import "./wiki.css";

const TAB_ICONS = {
  personaje: Swords,
  progresion: Sparkles,
  misiones: BookOpen,
  mazmorras: Flame,
  mundo: Compass,
  comunidad: Users,
  colecciones: Crown,
};

const articleCache = new Map();

function parseWikiHash() {
  const raw = location.hash.slice(1);
  const [pathPart, queryPart = ""] = raw.split("?");
  const params = new URLSearchParams(queryPart);
  if (!pathPart.startsWith("wiki")) return { mode: "hub", tab: "personaje", slug: "", params };
  const rest = pathPart.replace(/^wiki\/?/, "");
  if (!rest) return { mode: "hub", tab: params.get("tab") || "personaje", slug: "", params };
  if (rest === "galeria") return { mode: "gallery", tab: "colecciones", slug: "galeria", params };
  if (rest.startsWith("tab/")) {
    return { mode: "hub", tab: rest.slice(4) || "personaje", slug: "", params };
  }
  if (TAB_ICONS[rest]) {
    return { mode: "hub", tab: rest, slug: "", params };
  }
  return { mode: "article", tab: "", slug: rest, params };
}

function normalize(str) {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function countTabLinks(tab) {
  let n = 0;
  for (const col of tab.columns || []) {
    if (col.index) n += 1;
    for (const grp of col.groups || []) n += (grp.items || []).length;
  }
  return n;
}

export default function WikiPage({ lang, t }) {
  const [indexData, setIndexData] = useState(null);
  const [galleryData, setGalleryData] = useState(null);
  const [article, setArticle] = useState(null);
  const [loadingArticle, setLoadingArticle] = useState(false);
  const [articleError, setArticleError] = useState("");
  const [wikiLoc, setWikiLoc] = useState(parseWikiHash);
  const [globalQuery, setGlobalQuery] = useState("");
  const [tabFilter, setTabFilter] = useState("");
  const [siblingFilter, setSiblingFilter] = useState("");
  const [galleryCat, setGalleryCat] = useState("all");
  const [galleryQuery, setGalleryQuery] = useState("");
  const [selectedVisual, setSelectedVisual] = useState(null);
  const [visualViewIdx, setVisualViewIdx] = useState(0);
  const bodyRef = useRef(null);

  useEffect(() => {
    fetch(asset("wiki/index.json"), { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("INDEX_FAILED"))))
      .then(setIndexData)
      .catch(() => setArticleError("No se pudo cargar el índice de la Wiki."));
  }, []);

  useEffect(() => {
    const onHash = () => {
      const parsed = parseWikiHash();
      setWikiLoc(parsed);
      if (parsed.mode === "gallery") {
        setGalleryCat(parsed.params.get("categoria") || "all");
      }
    };
    window.addEventListener("hashchange", onHash);
    onHash();
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (wikiLoc.mode !== "gallery" || galleryData) return;
    fetch(asset("wiki/galeria.json"), { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setGalleryData)
      .catch(() => {});
  }, [wikiLoc.mode, galleryData]);

  useEffect(() => {
    if (wikiLoc.mode !== "article" || !wikiLoc.slug) {
      setArticle(null);
      setArticleError("");
      return;
    }
    const slug = wikiLoc.slug;
    if (articleCache.has(slug)) {
      setArticle(articleCache.get(slug));
      setArticleError("");
      setLoadingArticle(false);
      return;
    }
    let cancelled = false;
    setLoadingArticle(true);
    setArticleError("");
    fetch(asset(`wiki/articles/${slug}.json`), { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("NOT_FOUND"))))
      .then((data) => {
        if (cancelled) return;
        articleCache.set(slug, data);
        setArticle(data);
        setLoadingArticle(false);
      })
      .catch(() => {
        if (cancelled) return;
        setArticle(null);
        setArticleError("No se encontró esta guía en la biblioteca de Eyrda.");
        setLoadingArticle(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wikiLoc.mode, wikiLoc.slug]);

  const tabs = indexData?.tabs || [];
  const activeTabId =
    wikiLoc.mode === "article"
      ? article?.tab || "mazmorras"
      : wikiLoc.mode === "gallery"
      ? "colecciones"
      : wikiLoc.tab || tabs[0]?.id || "personaje";

  const activeTab = useMemo(
    () => tabs.find((tb) => tb.id === activeTabId) || tabs[0] || null,
    [tabs, activeTabId]
  );

  const searchResults = useMemo(() => {
    const q = normalize(globalQuery.trim());
    if (!q || !indexData?.articles) return [];
    return indexData.articles
      .filter((a) => {
        const hay = normalize(`${a.title} ${a.subtitle} ${a.tabTitle} ${a.col} ${a.group}`);
        return hay.includes(q);
      })
      .slice(0, 36);
  }, [globalQuery, indexData]);

  const siblingArticles = useMemo(() => {
    if (!indexData?.articles || !article) return [];
    const q = normalize(siblingFilter.trim());
    return indexData.articles.filter((a) => {
      if (a.tab !== article.tab) return false;
      if (!q) return true;
      return normalize(`${a.title} ${a.col} ${a.group}`).includes(q);
    });
  }, [indexData, article, siblingFilter]);

  const filteredGalleryItems = useMemo(() => {
    const items = galleryData?.items || [];
    const q = normalize(galleryQuery.trim());
    return items.filter((it) => {
      if (galleryCat !== "all" && it.category !== galleryCat) return false;
      if (!q) return true;
      return normalize(`${it.title} ${it.description || ""} ${it.category}`).includes(q);
    });
  }, [galleryData, galleryCat, galleryQuery]);

  const openTab = (tabId) => {
    setGlobalQuery("");
    setTabFilter("");
    location.hash = `wiki/tab/${tabId}`;
  };

  const scrollToAnchor = (id) => {
    const root = bodyRef.current;
    if (!root) return;
    const target = root.querySelector(`[id="${CSS.escape(id)}"]`) || document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleBodyClick = (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    if (href.startsWith("#") && !href.startsWith("#wiki") && !href.startsWith("#talents") && !href.startsWith("#download") && !href.startsWith("#videos") && !href.startsWith("#home")) {
      e.preventDefault();
      scrollToAnchor(href.slice(1));
    }
  };

  if (!indexData) {
    return (
      <section className="wiki-page section-wrap">
        <div className="wiki-hero">
          <div className="wiki-hero-copy">
            <span className="eyebrow"><span className="ornament" />WIKI · EYRDA</span>
            <h1>Enciclopedia de Forsaken Híbrido</h1>
            <p>{articleError || pickLang(lang, { es: "Cargando biblioteca de guías…", en: "Loading guide library…", pt: "Carregando biblioteca de guias…", ru: "Загрузка библиотеки гайдов…" })}</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="wiki-page section-wrap">
      <div className="wiki-hero">
        <div className="wiki-hero-copy">
          <span className="eyebrow">
            <span className="ornament" />
            WIKI · FORSAKEN HÍBRIDO · {indexData.totalArticles} GUÍAS
          </span>
          <h1>Enciclopedia de Eyrda</h1>
          <p>
            Todas las guías de personaje, progresión, misiones, mazmorras, mundo, comunidad y colecciones organizadas para tu aventura en Forsaken Híbrido.
          </p>
        </div>
        <div className="wiki-search-box">
          <Search size={16} />
          <input
            type="search"
            value={globalQuery}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="Buscar guías (ej. Arena de Almas, Guerrero, Gemas, Mascotas…)"
            aria-label="Buscar en la Wiki"
          />
          {globalQuery && (
            <button className="wiki-search-clear" onClick={() => setGlobalQuery("")} aria-label="Limpiar búsqueda">
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {/* 7-Tab Ordered Navigation Bar */}
      <nav className="wiki-tab-bar" aria-label="Categorías de la Wiki">
        {tabs.map((tab) => {
          const Icon = TAB_ICONS[tab.id] || Shield;
          const isActive = !globalQuery && activeTabId === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`wiki-tab-btn${isActive ? " active" : ""}`}
              onClick={() => openTab(tab.id)}
            >
              <Icon size={15} />
              <span>{tab.title}</span>
              <span className="wiki-tab-count">{countTabLinks(tab)}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Search Results */}
      {globalQuery.trim() ? (
        <div className="wiki-search-results">
          <div className="wiki-search-header">
            <h2>
              Resultados para “{globalQuery.trim()}” ({searchResults.length})
            </h2>
            <button className="text-button" onClick={() => setGlobalQuery("")}>
              Volver a categorías <X size={14} />
            </button>
          </div>
          {searchResults.length ? (
            <div className="wiki-results-grid">
              {searchResults.map((item) => (
                <a
                  key={item.slug}
                  href={`#wiki/${item.slug}`}
                  className="wiki-result-card"
                  onClick={() => setGlobalQuery("")}
                >
                  <span className="wiki-result-meta">
                    {item.tabTitle} {item.col ? `· ${item.col}` : ""}
                  </span>
                  <h3>{item.title}</h3>
                  {item.subtitle && <p>{item.subtitle}</p>}
                </a>
              ))}
            </div>
          ) : (
            <p className="notice">No encontramos guías con ese término. Prueba con otra palabra clave o explora las 7 pestañas superiores.</p>
          )}
        </div>
      ) : wikiLoc.mode === "gallery" ? (
        /* Interactive Collections Visual Gallery */
        <div>
          <div className="wiki-breadcrumb">
            <a href="#wiki">Wiki</a>
            <span className="sep">/</span>
            <a href="#wiki/tab/colecciones">Colecciones</a>
            <span className="sep">/</span>
            <span className="current">Galería visual</span>
          </div>
          <div className="wiki-article-header">
            <span className="eyebrow">COLECCIONES · GALERÍA VISUAL</span>
            <h1>Apariencias de Eyrda</h1>
            <p>
              Explora trajes (fashions), monturas, vuelos, mascotas, alas y escenarios. Pulsa cualquier elemento para verlo en detalle.
            </p>
          </div>
          <div className="wiki-cat-toolbar">
            <div className="wiki-gallery-filters">
              <button
                type="button"
                className={`wiki-tab-btn${galleryCat === "all" ? " active" : ""}`}
                onClick={() => setGalleryCat("all")}
              >
                Todas ({galleryData?.items?.length || 0})
              </button>
              {(galleryData?.categories || []).map((cat) => {
                const cnt = (galleryData?.items || []).filter((i) => i.category === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`wiki-tab-btn${galleryCat === cat.id ? " active" : ""}`}
                    onClick={() => setGalleryCat(cat.id)}
                  >
                    {cat.label} ({cnt})
                  </button>
                );
              })}
            </div>
            <input
              type="search"
              className="wiki-cat-filter"
              value={galleryQuery}
              onChange={(e) => setGalleryQuery(e.target.value)}
              placeholder="Filtrar colección…"
            />
          </div>
          {!galleryData ? (
            <p className="notice">Cargando galería visual…</p>
          ) : (
            <div className="wiki-gallery-grid">
              {filteredGalleryItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="wiki-gallery-card"
                  onClick={() => {
                    setSelectedVisual(item);
                    setVisualViewIdx(0);
                  }}
                >
                  <div className="wiki-gallery-thumb">
                    <img src={item.thumbnail || item.image} alt={item.title} loading="lazy" />
                  </div>
                  <div className="wiki-gallery-info">
                    <span className="wiki-result-meta">{item.category}</span>
                    <h3>{item.title}</h3>
                    {item.description && <p>{item.description}</p>}
                  </div>
                </button>
              ))}
            </div>
          )}
          {selectedVisual && (
            <Modal close={() => setSelectedVisual(null)} title={selectedVisual.title} t={t}>
              <span className="eyebrow">{selectedVisual.category}</span>
              {Array.isArray(selectedVisual.views) && selectedVisual.views.length > 1 && (
                <div className="wiki-view-switcher">
                  {selectedVisual.views.map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`wiki-quick-pill${visualViewIdx === idx ? " active" : ""}`}
                      onClick={() => setVisualViewIdx(idx)}
                    >
                      {v.label || `Vista ${idx + 1}`}
                    </button>
                  ))}
                </div>
              )}
              <img
                className="wiki-lightbox-img"
                src={
                  selectedVisual.views?.[visualViewIdx]?.image ||
                  selectedVisual.image ||
                  selectedVisual.thumbnail
                }
                alt={selectedVisual.title}
              />
              {selectedVisual.description && <p className="article-text">{selectedVisual.description}</p>}
              {selectedVisual.acquisition && (
                <p className="notice">
                  <strong>Obtención:</strong> {selectedVisual.acquisition}
                </p>
              )}
            </Modal>
          )}
        </div>
      ) : wikiLoc.mode === "article" ? (
        /* Article Reader View */
        <div>
          <div className="wiki-breadcrumb">
            <a href="#wiki">Wiki</a>
            <span className="sep">/</span>
            <a href={`#wiki/tab/${article?.tab || "mazmorras"}`}>{article?.tabTitle || "Guía"}</a>
            {article?.col && (
              <>
                <span className="sep">/</span>
                <span>{article.col}</span>
              </>
            )}
            <span className="sep">/</span>
            <span className="current">{article?.title || wikiLoc.slug}</span>
          </div>

          {loadingArticle ? (
            <p className="notice">Cargando guía…</p>
          ) : articleError || !article ? (
            <div className="info-card">
              <h3>Guía no disponible</h3>
              <p>{articleError}</p>
              <a className="underlined-link" href="#wiki">
                <ArrowLeft size={15} /> Volver al índice de la Wiki
              </a>
            </div>
          ) : (
            <div className="wiki-reader-layout">
              <aside className="wiki-sidebar">
                <div className="wiki-side-box">
                  <a className="underlined-link" href={`#wiki/tab/${article.tab}`}>
                    <ArrowLeft size={14} /> Todo en {article.tabTitle}
                  </a>
                </div>
                {article.toc?.length > 0 && (
                  <div className="wiki-side-box">
                    <h4>En esta página</h4>
                    <nav className="wiki-toc-list">
                      {article.toc.map((sec) => (
                        <button
                          key={sec.id}
                          type="button"
                          className="wiki-toc-btn"
                          onClick={() => scrollToAnchor(sec.id)}
                        >
                          {sec.title}
                        </button>
                      ))}
                    </nav>
                  </div>
                )}
                <div className="wiki-side-box">
                  <h4>Guías en {article.tabTitle} ({siblingArticles.length})</h4>
                  <input
                    type="search"
                    className="wiki-sibling-filter"
                    value={siblingFilter}
                    onChange={(e) => setSiblingFilter(e.target.value)}
                    placeholder="Filtrar categoría…"
                  />
                  <div className="wiki-sibling-list">
                    {siblingArticles.map((sib) => (
                      <a
                        key={sib.slug}
                        href={`#wiki/${sib.slug}`}
                        className={`wiki-sibling-link${sib.slug === article.slug ? " active" : ""}`}
                      >
                        {sib.title}
                      </a>
                    ))}
                  </div>
                </div>
              </aside>

              <article className="wiki-article-shell">
                <header className="wiki-article-header">
                  <span className="eyebrow">{article.eyebrow}</span>
                  <h1>{article.title}</h1>
                  {article.subtitle && <p>{article.subtitle}</p>}
                  <div className="wiki-article-badges">
                    <span className="wiki-badge">{article.tabTitle}</span>
                    {article.col && <span className="wiki-badge">{article.col}</span>}
                    {article.group && <span className="wiki-badge">{article.group}</span>}
                  </div>
                </header>

                <div
                  ref={bodyRef}
                  className="wiki-article-body"
                  onClick={handleBodyClick}
                  dangerouslySetInnerHTML={{ __html: article.bodyHtml }}
                />

                {article.related?.length > 0 && (
                  <section className="wiki-related">
                    <h3>Guías relacionadas</h3>
                    <div className="wiki-related-grid">
                      {article.related.map((rel) => (
                        <a key={rel.route} href={rel.route} className="wiki-result-card">
                          <span className="wiki-result-meta">Continuar leyendo</span>
                          <h3>{rel.title}</h3>
                        </a>
                      ))}
                    </div>
                  </section>
                )}
              </article>
            </div>
          )}
        </div>
      ) : (
        /* Category Explorer Hub (7 Ordered Tabs) */
        <div>
          <div className="wiki-quick-strip">
            <span className="wiki-quick-label">Destacados</span>
            <a className="wiki-quick-pill" href="#wiki/instancias/arena-almas">
              Arena de Almas <ArrowRight size={12} />
            </a>
            <a className="wiki-quick-pill" href="#wiki/classes/classes">
              Todas las clases <ArrowRight size={12} />
            </a>
            <a className="wiki-quick-pill" href="#wiki/sistema/sistemas">
              Sistemas de progresión <ArrowRight size={12} />
            </a>
            <a className="wiki-quick-pill" href="#wiki/galeria">
              Galería visual <ArrowRight size={12} />
            </a>
            <a className="wiki-quick-pill" href="#talents">
              Calculadora de talentos <ArrowRight size={12} />
            </a>
          </div>

          {activeTab && (
            <>
              <div className="wiki-cat-toolbar">
                <div>
                  <span className="eyebrow">PESTAÑA ACTIVA · {activeTab.columns.length} SECCIONES</span>
                  <h2>{activeTab.title}</h2>
                </div>
                <input
                  type="search"
                  className="wiki-cat-filter"
                  value={tabFilter}
                  onChange={(e) => setTabFilter(e.target.value)}
                  placeholder={`Filtrar dentro de ${activeTab.title}…`}
                />
              </div>

              <div className="wiki-columns-grid">
                {activeTab.columns.map((col, cIdx) => {
                  const q = normalize(tabFilter.trim());
                  const filteredGroups = col.groups
                    .map((grp) => ({
                      ...grp,
                      items: q
                        ? grp.items.filter((it) =>
                            normalize(`${it.title} ${grp.title} ${col.title}`).includes(q)
                          )
                        : grp.items,
                    }))
                    .filter((grp) => grp.items.length > 0);

                  const showIndex =
                    col.index && (!q || normalize(`${col.index.title} ${col.title}`).includes(q));
                  if (!showIndex && filteredGroups.length === 0) return null;

                  return (
                    <section key={`${col.title}-${cIdx}`} className="wiki-column-card">
                      <div className="wiki-column-head">
                        <h3>{col.title}</h3>
                        {showIndex && (
                          <a className="wiki-column-index-link" href={col.index.route}>
                            {col.index.title} <ChevronRight size={13} />
                          </a>
                        )}
                      </div>

                      {filteredGroups.map((grp, gIdx) =>
                        grp.title ? (
                          <details
                            key={`${grp.title}-${gIdx}`}
                            className="wiki-family"
                            open={Boolean(q) || gIdx < 2}
                          >
                            <summary>
                              <span>{grp.title}</span>
                              <span className="wiki-family-count">{grp.items.length} guías</span>
                            </summary>
                            <div className="wiki-link-list">
                              {grp.items.map((it) => (
                                <a key={`${it.route}-${it.title}`} href={it.route} className="wiki-guide-link">
                                  <span>{it.title}</span>
                                  <ChevronRight size={14} />
                                </a>
                              ))}
                            </div>
                          </details>
                        ) : (
                          <div key={`direct-${gIdx}`} className="wiki-link-list direct">
                            {grp.items.map((it) => (
                              <a key={`${it.route}-${it.title}`} href={it.route} className="wiki-guide-link">
                                <span>{it.title}</span>
                                <ChevronRight size={14} />
                              </a>
                            ))}
                          </div>
                        )
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
