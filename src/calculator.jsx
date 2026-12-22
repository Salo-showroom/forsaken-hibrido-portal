import React, {useEffect, useState} from "react";
import {Copy, Minus, Plus, RotateCcw, Save, Sparkles} from "lucide-react";
import {api, asset, Field} from "./shared";
import {pickLang} from "./copy";
import {changeRank, requirement, resolveBuildProfile, spent, validateBuild} from "./talent-rules.mjs";
import "./talent-panel.css";

const C = {
  points: {es:"Puntos de talento", en:"Talent Points", pt:"Pontos de talento", ru:"Очки талантов"},
  add: {es:"Añadir punto", en:"Add point", pt:"Adicionar ponto", ru:"Добавить очко"},
  remove: {es:"Quitar punto", en:"Remove point", pt:"Remover ponto", ru:"Убрать очко"},
  ranks: {es:"rangos", en:"ranks", pt:"níveis", ru:"рангов"}
};

function frame([left, top, width, height]) {
  return {left, top, width, height};
}

function TalentPanel({profile, ranks, selected, select, adjust, addLabel, lang, t, level, available}) {
  const {panel, nodes} = profile;
  const points = [0, 0, 0];
  for (const node of nodes) points[node.branch] += (ranks[node.id] || 0) * node.cost;
  return <div className="talent-window" aria-label={pickLang(lang, panel.title)}>
    <div className="talent-window-x" tabIndex={0} aria-label={t.calculator}>
      <div className="talent-window-surface" style={{
        "--panel-width": panel.width + "px",
        "--tp-title": `url(${asset("talent-panel/titlepicture.png")})`,
        "--tp-line": `url(${asset("talent-panel/talent_line.png")})`,
        "--tp-iconback": `url(${asset("talent-panel/iconback_gray.png")})`,
        "--tp-plus1": `url(${asset("talent-panel/treeplus_1.png")})`,
        "--tp-plus3": `url(${asset("talent-panel/treeplus_3.png")})`
      }}>
        <h2 className="talent-window-title">{pickLang(lang, panel.title)}</h2>
        <div className="talent-branch-headings">
          {(panel.branches?.[lang] || panel.branches?.en || panel.branches?.es || []).map((name, i) => <h3 key={i} style={{backgroundImage: "url(" + asset(panel.branchArt[i]) + ")"}}>
            {name} <span aria-label={points[i] + " " + t.assigned}>({points[i]})</span>
          </h3>)}
        </div>
        <div className="talent-window-scroll" key={profile.key} style={{
          height: panel.viewport, backgroundImage: "url(" + asset(panel.background) + ")"
        }}>
          <div className="talent-map" style={{height: panel.height}}>
            <span className="talent-divider" aria-hidden="true"/>
            <span className="talent-divider" aria-hidden="true"/>
            {panel.arrows.map(([src, ...rect], i) => <img key={i} src={asset(src)} alt="" className="talent-arrow"
              draggable={false} style={frame(rect)}/>)}
            {nodes.map(node => {
              const rank = ranks[node.id] || 0;
              const captions = node.captions?.[lang] || node.captions?.en || node.captions?.es;
              const addable = available >= node.cost && !requirement(node, ranks, level);
              return <div key={node.id} className="talent-slot" style={frame(node.box)}>
                <button type="button" className={
                  "talent-icon" + (selected === node.id ? " selected" : "") +
                  (rank === node.max ? " mastered" : rank ? " allocated" : addable ? " available" : " locked")
                } title={node.name + " (" + rank + "/" + node.max + ")"} aria-pressed={selected === node.id}
                  aria-label={node.name + " " + rank + "/" + node.max} onClick={() => select(node.id)}
                  onDoubleClick={() => addable && adjust(node.id, 1)} onContextMenu={event => {
                    event.preventDefault();
                    if (rank) adjust(node.id, -1);
                  }}>
                  {node.image ? <img src={asset(node.image)} alt="" loading="lazy" draggable={false}/> : <Sparkles size={22}/>}
                </button>
                {addable && <button type="button" className="talent-plus" title={addLabel + " · " + node.name}
                  aria-label={addLabel + " · " + node.name} onClick={() => {
                    select(node.id);
                    adjust(node.id, 1);
                  }}/>}
                <span className="talent-rank" aria-hidden="true">{rank}/{node.max}</span>
                {captions && <span className="talent-caption" aria-hidden="true">
                  {[captions.Name, captions.Detail].filter(Boolean).join(" ")}
                  <small>{captions.Benefit}</small>
                </span>}
              </div>;
            })}
          </div>
        </div>
        <div className="talent-window-points" aria-live="polite">
          <span>{pickLang(lang, C.points)}</span>
          <strong>{available} / {available + points.reduce((sum, value) => sum + value, 0)}</strong>
        </div>
      </div>
    </div>
  </div>;
}

export default function Calculator({catalog, lang, t, user, notify, errorText, setAuth}) {
  const [profileKey, setProfileKey] = useState(null);
  const [ranks, setRanks] = useState({});
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!catalog) return;
    function readBuild() {
      const fallback = catalog.profiles.find(p => p.key === "l2-14-1") || catalog.profiles[0];
      let profile = fallback;
      let build = {};
      try {
        const query = new URLSearchParams(location.hash.split("?")[1]);
        const key = query.get("profile");
        const requested = query.has("build") ? JSON.parse(query.get("build")) : {};
        profile = resolveBuildProfile(catalog, key, requested) || fallback;
        if (validateBuild(profile, requested, catalog.budget, catalog.level)) build = requested;
        else notify(t.badBuild);
      } catch {
        notify(t.badBuild);
      }
      setProfileKey(profile.key);
      setRanks(build);
      setSelected(null);
    }
    readBuild();
    window.addEventListener("hashchange", readBuild);
    return () => window.removeEventListener("hashchange", readBuild);
  }, [catalog]);

  if (!catalog || !profileKey) return <section className="inner-page section-wrap"><p>{t.loading}…</p></section>;
  const profile = catalog.profiles.find(p => p.key === profileKey);
  const node = profile.nodes.find(n => n.id === selected);
  const available = catalog.budget - spent(profile, ranks);
  const rank = node ? ranks[node.id] || 0 : 0;
  const addLabel = pickLang(lang, C.add);
  const removeLabel = pickLang(lang, C.remove);
  const prerequisites = node?.parent ? [node.parent] : node?.parentPoints ? node.parents : [];
  const adjust = (id, delta) => {
    const next = changeRank(profile, ranks, id, delta, catalog.budget, catalog.level);
    if (next) setRanks(next);
    else notify(t.budgetRequired);
  };
  async function share() {
    const url = new URL(location.href);
    url.hash = "talents?" + new URLSearchParams({profile: profile.key, build: JSON.stringify(ranks)});
    try {
      await navigator.clipboard.writeText(url.href);
      notify(t.copyOK);
    } catch {
      window.prompt(t.share, url.href);
    }
  }
  async function save(event) {
    event.preventDefault();
    if (!user) {
      setAuth("login");
      return;
    }
    setBusy(true);
    try {
      await api("/builds", {name: name || pickLang(lang, profile.labels), profile: profile.key, ranks});
      notify(t.saved);
    } catch (error) {
      notify(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="inner-page section-wrap calculator-page">
    <h1>{t.calculator}</h1>
    <div className="calculator-toolbar">
      <label className="field profile-select">
        <span>{t.chooseClass}</span>
        <select value={profileKey} onChange={event => {
          setProfileKey(event.target.value);
          setRanks({});
          setSelected(null);
        }}>
          {["Lineage II", "Forsaken World"].map(family => <optgroup label={family} key={family}>
            {catalog.profiles.filter(p => p.family === family).map(p =>
              <option key={p.key} value={p.key}>{pickLang(lang, p.labels)}</option>)}
          </optgroup>)}
        </select>
      </label>
      <div className="calculator-actions">
        <button type="button" className="outline-button" onClick={() => {
          if (Object.keys(ranks).length && confirm(t.resetConfirm)) setRanks({});
        }}><RotateCcw size={15}/>{t.reset}</button>
        <button type="button" className="outline-button" onClick={share}><Copy size={15}/>{t.share}</button>
      </div>
    </div>
    <div className="calculator-layout">
      <TalentPanel {...{profile, ranks, selected, select: setSelected, adjust, addLabel, lang, t, available, level: catalog.level}}/>
      <aside className="talent-inspector">
        {node ? <>
          <div className="selected-talent">
            {node.image && <img src={asset(node.image)} alt=""/>}
            <h2>{node.name}</h2>
          </div>
          {node.description && <p className="talent-description">{node.description}</p>}
          <dl>
            <div><dt>{t.max}</dt><dd>{rank} / {node.max}</dd></div>
            <div><dt>{t.level}</dt><dd>{node.levels[Math.min(rank, node.max - 1)] || "—"}</dd></div>
            {node.minimum > 0 && <div><dt>{t.requires}</dt><dd>
              {node.pool.reduce((sum, id) => sum + (ranks[id] || 0), 0)} / {node.minimum} {t.assigned}
            </dd></div>}
          </dl>
          {prerequisites?.length > 0 && <p className="talent-prerequisites">
            ↳ {prerequisites.map(id => profile.nodes.find(n => n.id === id)?.name || "#" + id).join(" · ")}
            {" ("}{node.parent ? 1 : node.parentPoints} {pickLang(lang, C.ranks)}{")"}
          </p>}
          <div className="rank-controls">
            <button type="button" className="outline-button" aria-label={removeLabel} onClick={() => adjust(node.id, -1)}
              disabled={!rank || !changeRank(profile, ranks, node.id, -1, catalog.budget, catalog.level)}><Minus size={16}/></button>
            <span>{rank}<small>/{node.max}</small></span>
            <button type="button" className="outline-button" aria-label={addLabel} onClick={() => adjust(node.id, 1)}
              disabled={available < node.cost || !!requirement(node, ranks, catalog.level)}><Plus size={16}/></button>
          </div>
        </> : <div className="talent-empty"><Sparkles size={25}/><h2>{t.selected}</h2></div>}
        <form className="save-build" onSubmit={save}>
          <Field label={t.saveName} value={name} onChange={event => setName(event.target.value)}
            maxLength={80} placeholder={pickLang(lang, profile.labels)}/>
          <button className="gold-button full" disabled={busy}><Save size={15}/>{t.save}</button>
        </form>
      </aside>
    </div>
  </section>;
}
