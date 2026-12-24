import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, ArrowUpRight, ChevronDown, Download, Globe2, ShieldCheck, Swords, Sparkles, UserRound, BookOpen, Menu, X, CircleHelp, Crown, Settings2 } from "lucide-react";
import { copy, errors, SUPPORTED_LANGS, LANG_INDEX, pickLang } from "./copy";
import { api, asset, Emblem, PageHeading, NewsCards, Modal } from "./shared";
import { AuthModal, Verify, ResetPassword, Account } from "./account";
import Calculator from "./calculator";
import Admin from "./admin";
import VotePage from "./vote";
import RechargePage from "./recharge";
import VideosPage, { VideoEmbed } from "./videos";
import WikiPage from "./wiki";
import GuildsPage from "./guilds";
import "./style.css";

const getRoute = () => (location.hash.slice(1).split("?")[0] || "home").split("/")[0] || "home";
const races = [
    ["Ertheia", { es: "El espíritu del viento", en: "The spirit of the wind", pt: "O espírito do vento", ru: "Дух ветра" }, "Gravedad · Sayha · Cantor", Sparkles],
    ["Elfo oscuro", { es: "La elegancia de las sombras", en: "The elegance of shadows", pt: "A elegância das sombras", ru: "Изящество теней" }, "Assassin · Mage · Priest", Crown],
    ["Orco", { es: "La fuerza de un legado", en: "The strength of a legacy", pt: "A força de um legado", ru: "Сила наследия" }, "Warrior · Mage · Priest", Swords],
    ["Kamael", { es: "Un destino alado", en: "A winged destiny", pt: "Um destino alado", ru: "Крылатая судьба" }, "Warrior · Assassin · Marksman", ShieldCheck],
    ["Humano L2", { es: "El valor de lo imprevisible", en: "The courage of the unexpected", pt: "A coragem do imprevisível", ru: "Отвага непредсказуемого" }, "Warrior · Assassin · Mage · Priest", UserRound],
    ["Elfo L2", { es: "La memoria de la naturaleza", en: "The memory of nature", pt: "A memória da natureza", ru: "Память природы" }, "Warrior · Priest · Bard", BookOpen],
    ["Enano", { es: "Ingenio que deja huella", en: "Ingenuity that leaves a mark", pt: "Engenhosidade que deixa marca", ru: "Мастерство, оставляющее след" }, "Marksman", Settings2]
];

const UI_TEXT = {
    skip: { es: "Ir al contenido", en: "Skip to content", pt: "Ir para o conteúdo", ru: "Перейти к содержимому" },
    navLabel: { es: "Principal", en: "Main", pt: "Principal", ru: "Основная" },
    heroNote: { es: "Tu aventura. Tu personaje. Tu legado.", en: "Your adventure. Your character. Your legacy.", pt: "Sua aventura. Seu personagem. Seu legado.", ru: "Твое приключение. Твой герой. Твое наследие." },
    scrollCue: { es: "TU HISTORIA COMIENZA AQUÍ", en: "YOUR STORY STARTS HERE", pt: "SUA HISTÓRIA COMEÇA AQUI", ru: "ТВОЯ ИСТОРИЯ НАЧИНАЕТСЯ ЗДЕСЬ" },
    welcomeEyebrow: { es: "BIENVENIDO A TU PRÓXIMO MUNDO", en: "WELCOME TO YOUR NEXT WORLD", pt: "BEM-VINDO AO SEU PRÓXIMO MUNDO", ru: "ДОБРО ПОЖАЛОВАТЬ В НОВЫЙ МИР" },
    eyrdaAlt: { es: "Ciudad fantástica de Eyrda entre montañas", en: "Fantasy city of Eyrda among mountains", pt: "Cidade fantástica de Eyrda entre montanhas", ru: "Фантастический город Эйрда среди гор" },
    harborCaption: { es: "EL PUERTO DE LAS POSIBILIDADES", en: "THE HARBOR OF POSSIBILITIES", pt: "O PORTO DAS POSSIBILIDADES", ru: "ГАВАНЬ ВОЗМОЖНОСТЕЙ" },
    legacyEyebrow: { es: "EL LEGADO CONTINÚA", en: "THE LEGACY CONTINUES", pt: "O LEGADO CONTINUA", ru: "НАСЛЕДИЕ ПРОДОЛЖАЕТСЯ" },
    community: { es: "Comunidad independiente", en: "Independent community", pt: "Comunidade independente", ru: "Независимое сообщество" },
    opFailed: { es: "No se pudo completar la operación.", en: "The operation could not be completed.", pt: "Não foi possível concluir a operação.", ru: "Не удалось выполнить операцию." },
};

function App() {
    const [language, setLanguage] = useState(localStorage.getItem("fw-language") || "es");
    const lang = SUPPORTED_LANGS.includes(language) ? language : "es", t = copy[lang];
    const [route, setRoute] = useState(getRoute()), [site, setSite] = useState(null), [user, setUser] = useState(null), [catalog, setCatalog] = useState(null);
    const [auth, setAuth] = useState(null), [toast, setToast] = useState(""), [menu, setMenu] = useState(false), [selectedNews, setSelectedNews] = useState(null);
    const notify = msg => { setToast(msg); setTimeout(() => setToast(""), 4500); };
    const errorText = error => {
        const code = typeof error?.message === "string" ? error.message : "";
        const idx = LANG_INDEX[lang] ?? 0;
        if (errors[code]) return errors[code][idx] || errors[code][1] || errors[code][0];
        const safeCode = /^[A-Z0-9_]{3,40}$/.test(code) ? ` (${code})` : "";
        return pickLang(lang, UI_TEXT.opFailed) + safeCode;
    };
    const fallbackSite = {
        content: {
            title: "Forsaken Híbrido",
            headline: { es: "Dos mundos.\nUn nuevo destino.", en: "Two worlds.\nOne new destiny.", pt: "Dois mundos.\nUm novo destino.", ru: "Два мира.\nНовая судьба." },
            description: { es: "La magia de Eyrda y el legado de Lineage II se encuentran.", en: "The magic of Eyrda meets the legacy of Lineage II.", pt: "A magia de Eyrda encontra o legado de Lineage II.", ru: "Магия Эйрды и наследие Lineage II объединяются." },
            downloads: [], discord: "", videos: [], news: []
        },
        online: false, staticMode: true
    };
    const reload = async () => {
        try {
            const value = await api("/public");
            setSite(previous => previous && JSON.stringify(previous.content) === JSON.stringify(value.content) ? { ...value, content: previous.content } : value);
            return value;
        } catch {
            try {
                const snapRes = await fetch(asset("public-snapshot.json"), { cache: "no-cache" });
                const snap = snapRes.ok ? await snapRes.json() : fallbackSite;
                setSite(previous => previous || snap);
                return snap;
            } catch {
                setSite(previous => previous || fallbackSite);
                return fallbackSite;
            }
        }
    };
    useEffect(() => {
        reload().catch(() => { });
        api("/me").then(r => setUser(r.user)).catch(() => { });
        fetch(asset("talents.json"), { cache: "no-cache" }).then(r => r.json()).then(setCatalog).catch(() => notify(t.badBuild));
        const timer = setInterval(() => reload().catch(() => { }), 60000);
        const update = () => { setRoute(getRoute()); setMenu(false); window.scrollTo({ top: 0 }); };
        window.addEventListener("hashchange", update);
        return () => { clearInterval(timer); window.removeEventListener("hashchange", update); };
    }, []);
    useEffect(() => { localStorage.setItem("fw-language", lang); document.documentElement.lang = lang; }, [lang]);
    const navigate = name => { if (getRoute() === name) { setRoute(name); window.scrollTo({ top: 0, behavior: "smooth" }); } else location.hash = name; };
    const text = value => pickLang(lang, value);
    const common = { lang, t, user, setUser, site, reload, notify, errorText, catalog, navigate, setAuth };
    if (!site) return <div className="loading-screen"><Emblem /><span>{t.loading} Eyrda…</span>{toast && <p role="alert">{toast}</p>}</div>;
    return <>
        <a className="skip-link" href="#main" onClick={e => { e.preventDefault(); document.getElementById("main").focus(); }}>{pickLang(lang, UI_TEXT.skip)}</a>
        <header className="header"><a href="#home" className="brand" aria-label={site.content.title}><Emblem /><span>FORSAKEN<span className="brand-sub">H Í B R I D O</span></span></a>
            <nav className={menu ? "nav is-open" : "nav"} aria-label={pickLang(lang, UI_TEXT.navLabel)}>{["home", "realm", "wiki", "guilds", "talents", "vote", "recharge", "videos", "download", "news"].map(name => <a key={name} href={"#" + name} className={route === name ? "active" : ""}>{t[name]}</a>)}</nav>
            <div className="header-actions"><label className="language"><Globe2 size={15} /><span className="sr-only">Idioma / Language</span><select value={lang} onChange={e => setLanguage(e.target.value)}><option value="es">ES</option><option value="en">EN</option><option value="pt">PT</option><option value="ru">RU</option></select><ChevronDown size={12} /></label>
                <button className="login-button" onClick={() => user ? navigate(user.role === "admin" ? "admin" : "account") : setAuth("login")}><UserRound size={15} /><span>{user?.username || t.login}</span></button><button className="menu-button" aria-label="Menú" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button></div></header>
        <main id="main" tabIndex={-1}>
            {route === "home" && <>
                <section className="hero"><img className="hero-art" src={asset("images/eyrda-hero.webp")} alt="" fetchPriority="high" /><div className="hero-shade" />
                    <div className="hero-content"><div className="eyebrow"><span className="ornament" />FORSAKEN WORLD × LINEAGE II</div>
                        <h1>{text(site.content.headline).split("\n").map((line, i) => <React.Fragment key={i}>{i > 0 && <br />}{line}</React.Fragment>)}</h1>
                        <p className="hero-description">{text(site.content.description)}</p>
                        <div className="hero-buttons"><button className="gold-button" onClick={() => user ? navigate("download") : setAuth("register")}>{t.play}<ArrowRight size={17} /></button><button className="text-button" onClick={() => navigate("realm")}>{t.discover}<ArrowUpRight size={17} /></button></div>
                        <div className="hero-note"><ShieldCheck size={15} /><span>{pickLang(lang, UI_TEXT.heroNote)}</span></div></div>
                    <div className="hero-bottom"><div className="realm-status"><span className={site.online ? "status-dot" : "status-dot offline"} /><span>{t.server}</span><b>{site.online ? t.online : t.offline}</b></div>
                        <a href="#legado" onClick={e => { e.preventDefault(); document.querySelector("#legado")?.scrollIntoView({ behavior: "smooth" }); }} className="scroll-cue">{pickLang(lang, UI_TEXT.scrollCue)}<ChevronDown size={15} /></a><span className="hero-location">E Y R D A <span>✧</span></span></div></section>
                <section className="intro section-wrap" id="legado"><div className="section-heading"><span className="eyebrow">{pickLang(lang, UI_TEXT.welcomeEyebrow)}</span><h2>{t.legacy}</h2><p>{t.legacyDesc}</p></div>
                    <div className="feature-grid">{[[Swords, t.races, t.racesDesc, t.explore, "realm"], [Sparkles, t.build, t.buildDesc, t.createBuild, "talents"], [Globe2, t.adventure, t.adventureDesc, t.getClient, "download"]].map(([Icon, title, desc, action, page], i) => <a className={"feature-card feature-" + i} href={"#" + page} key={title}><div className="feature-icon"><Icon size={23} strokeWidth={1.3} /></div><h3>{title}</h3><p>{desc}</p><span>{action}<ArrowUpRight size={16} /></span></a>)}</div></section>
                <section className="realm-band section-wrap"><div className="realm-window"><img src={asset("images/eyrda-hero.webp")} loading="lazy" alt={pickLang(lang, UI_TEXT.eyrdaAlt)} /><span className="picture-caption">{pickLang(lang, UI_TEXT.harborCaption)}</span></div><div className="realm-copy"><span className="eyebrow">{pickLang(lang, UI_TEXT.legacyEyebrow)}</span><h2>{t.realmTitle}</h2><p>{t.realmText}</p><div className="realm-statistics"><div><strong>7</strong><span>{t.seven}</span></div><div><strong>3</strong><span>{t.branches}</span></div><div><strong>71</strong><span>{t.points}</span></div></div><a className="underlined-link" href="#realm">{t.discover}<ArrowRight size={16} /></a></div></section>
                <section className="news-section section-wrap"><div className="split-heading"><div><span className="eyebrow">{t.latest}</span><h2>{t.latestSub}</h2></div><a href="#news" className="text-button">{t.allNews}<ArrowUpRight size={17} /></a></div><NewsCards items={site.content.news.slice(0, 2)} {...{ lang, t, text, setSelectedNews }} /></section>
                {(site.content.videos || []).length > 0 && <section className="news-section section-wrap"><div className="split-heading"><div><span className="eyebrow">E Y R D A · MEDIA</span><h2>{t.videosTitle}</h2></div><a href="#videos" className="text-button">{t.allVideos}<ArrowUpRight size={17} /></a></div><div className="video-grid">{site.content.videos.slice(0, 2).map((v, i) => <article className="info-card video-card" key={v.id || i}><VideoEmbed url={v.url} title={text(v.title)} /><div className="video-meta"><span className="eyebrow">{text(v.category)}</span><h3>{text(v.title)}</h3><time>{v.date}</time></div></article>)}</div></section>}
                <section className="join-banner section-wrap"><span className="eyebrow">FORSAKEN HÍBRIDO</span><h2>{t.join}</h2><p>{t.joinDesc}</p><button className="gold-button" onClick={() => user ? navigate("download") : setAuth("register")}>{user ? t.getClient : t.register}<ArrowRight size={16} /></button></section>
            </>}
            {route === "realm" && <Realm {...common} />}
            {route === "wiki" && <WikiPage {...common} />}
            {route === "guilds" && <GuildsPage {...common} />}
            {route === "download" && <section className="inner-page section-wrap"><PageHeading label="E Y R D A" title={t.downloadsTitle} description={t.downloadsDesc} /><div className="download-layout"><div className="download-card"><div className="big-icon"><Download size={38} /></div><span className="eyebrow">{t.windows}</span><h2>{site.content.title}</h2>{site.content.downloads.length ? <div className="download-list">{site.content.downloads.map((item, i) => <a className={i === 0 ? "gold-button" : "outline-button"} href={item.url} key={item.id || i} target="_blank" rel="noopener noreferrer"><Download size={17} />{text(item.label)}<ArrowUpRight size={15} /></a>)}</div> : <p className="notice">{t.downloadPending}</p>}</div><aside className="info-card"><BookOpen size={26} /><h3>{t.install}</h3><p>{t.installText}</p><a href="#talents" className="underlined-link">{t.createBuild}<ArrowRight size={16} /></a></aside></div></section>}
            {route === "talents" && <Calculator {...common} />}
            {route === "vote" && <VotePage {...common} />}
            {route === "recharge" && <RechargePage {...common} text={text} />}
            {route === "videos" && <VideosPage {...common} text={text} />}
            {route === "news" && <section className="inner-page section-wrap"><PageHeading label={t.latest} title={t.latestSub} /><NewsCards items={site.content.news} {...{ lang, t, text, setSelectedNews }} />{!site.content.news.length && <p>{t.newsEmpty}</p>}</section>}
            {route === "admin" && <Admin {...common} />}
            {route === "account" && <Account {...common} />}
            {route === "verify" && <Verify {...common} />}
            {route === "reset" && <ResetPassword {...common} />}
            {route === "privacy" && <section className="inner-page section-wrap prose"><PageHeading title={t.privacy} /><p>{t.privacyText}</p></section>}
            {!["home", "realm", "wiki", "guilds", "download", "talents", "vote", "recharge", "videos", "news", "admin", "account", "verify", "reset", "privacy"].includes(route) && <section className="inner-page section-wrap"><h1>404</h1><a href="#home">{t.home}</a></section>}
        </main>
        <footer className="footer section-wrap"><div className="footer-main"><a href="#home" className="brand footer-brand"><Emblem /><span>FORSAKEN<span className="brand-sub">H Í B R I D O</span></span></a><p>{t.footer}</p><div className="footer-links"><a href="#wiki">{t.wiki}</a><a href="#guilds">{t.guilds}</a><a href="#talents">{t.talents}</a><a href="#vote">{t.vote}</a><a href="#recharge">{t.recharge}</a><a href="#videos">{t.videos}</a><a href="#download">{t.download}</a><a href="#admin">{t.admin}</a>{site.content.discord && <a href={site.content.discord} target="_blank" rel="noreferrer">Discord<ArrowUpRight size={13} /></a>}</div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} {site.content.title} · {pickLang(lang, UI_TEXT.community)}</span><a href="#privacy">{t.privacy}</a><label className="language"><Globe2 size={14} /><select aria-label="Idioma / Language" value={lang} onChange={e => setLanguage(e.target.value)}><option value="es">Español</option><option value="en">English</option><option value="pt">Português</option><option value="ru">Русский</option></select></label></div></footer>
        {auth && <AuthModal mode={auth} setMode={setAuth} {...common} />}
        {selectedNews && <Modal close={() => setSelectedNews(null)} title={text(selectedNews.title)} t={t}><span className="eyebrow">{text(selectedNews.category)}</span>{selectedNews.imageUrl && <img className="news-modal-img" src={selectedNews.imageUrl} alt="" />}{selectedNews.videoUrl && <VideoEmbed url={selectedNews.videoUrl} title={text(selectedNews.title)} />}<p className="article-text">{text(selectedNews.text)}</p><time>{selectedNews.date}</time></Modal>}
        {toast && <div className="toast" role="status"><CircleHelp size={18} />{toast}</div>}
    </>;
}
function Realm({ lang, t, navigate }) {
    const [index, setIndex] = useState(0);
    const [race, subtitle, classes, Icon] = races[index];
    return <section className="inner-page section-wrap"><PageHeading label="FORSAKEN × LINEAGE II" title={t.races} description={t.racesDesc} /><div className="race-tabs" role="tablist">{races.map(([name], i) => <button role="tab" aria-selected={index === i} onClick={() => setIndex(i)} key={name}>{name}</button>)}</div><div className="race-panel"><div className="race-portrait"><img src={asset("images/eyrda-hero.webp")} alt="" /><div className="race-sigil"><Icon size={100} strokeWidth={.65} /></div></div><div className="race-details"><span className="eyebrow">LINEAGE II · {index + 1}/7</span><h2>{race}</h2><h3>{pickLang(lang, subtitle)}</h3><p>{t.realmText}</p><div className="class-label"><Swords size={17} />{classes}</div><button className="gold-button" onClick={() => navigate("talents")}>{t.createBuild}<ArrowRight size={17} /></button></div></div></section>;
}
createRoot(document.getElementById("root")).render(<App />);
