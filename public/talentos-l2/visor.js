const get = id => document.getElementById(id);

const labels = {
  es: {
    language: "Idioma", title: "Árboles de talentos de Lineage II",
    notice: "Vista previa con las posiciones exactas del mapa de iconos y los requisitos de la especificación.",
    adjusted: "Propuesta de comparación. Esta distribución adelanta 17 pasivas para desbloquear las 36 supremas.",
    thresholds: "Propuesta con el mapa exacto y 40 ajustes de umbral. Las 36 supremas conservan los 40 puntos y los niveles 75 y 80.",
    openAdjusted: "Ver reubicación de pasivas", openExact: "Ver mapa y umbrales originales", openThresholds: "Ver mapa exacto con umbrales ajustados",
    race: "Raza", profession: "Profesión", branch: "Rama", listed: "Puntos según los rangos",
    reachable: "Puntos alcanzables", connections: "conexiones", tier: "Fila", points: "ptos.",
    blocked: (tier, points, need) => `Bloqueo en fila ${tier}. Las filas anteriores suman ${points} puntos y el requisito es ${need}.`,
    type: "Tipo", active: "Activa", passive: "Pasiva", supreme: "Suprema", rank: "Rango máximo",
    prerequisite: "Prerrequisito", level: "Nivel por rango", element: "Elemento de la ficha", icon: "Identificador de icono",
    runes: "Runas de la rama", runeLevel: "Rango de runa", target: "Talento asociado", runeEffect: "Efecto de rango 5",
    trueRune: "Verdadera", standardRune: "Estándar", tutor: "Elementos de habilidades de tutor",
    proposed: "Nuevas habilidades de tutor propuestas", reference: "Referencia de las otras tres razas",
    effects: "Los efectos conservan el texto original en español.", notReachable: "Talento bloqueado por la progresión de la rama.",
    fail: "No se pudo cargar el catálogo.", source: "Línea de la especificación", none: "—",
    sourceIcon: "Icono de origen", dds: "Archivo DDS de destino", frame: "Estilo de marco", position: "Posición del mapa",
  },
  en: {
    language: "Language", title: "Lineage II talent trees",
    notice: "Design preview with the exact icon-map positions and specification requirements.",
    adjusted: "Comparison layout. This proposal moves 17 passives to earlier tiers to unlock all 36 ultimates.",
    thresholds: "Proposal with the exact icon map and 40 tier threshold changes. All 36 ultimates still require 40 points and levels 75 and 80.",
    openAdjusted: "View proposed layout adjustment", openExact: "View original map and thresholds", openThresholds: "View exact map with adjusted thresholds",
    race: "Race", profession: "Profession", branch: "Branch", listed: "Points listed by rank",
    reachable: "Reachable points", connections: "connections", tier: "Tier", points: "pts",
    blocked: (tier, points, need) => `Blocked at tier ${tier}. Earlier tiers offer ${points} points and the requirement is ${need}.`,
    type: "Type", active: "Active", passive: "Passive", supreme: "Ultimate", rank: "Maximum rank",
    prerequisite: "Prerequisite", level: "Level by rank", element: "Listed element", icon: "Icon identifier",
    runes: "Branch runes", runeLevel: "Rune rank", target: "Target talent", runeEffect: "Rank 5 effect",
    trueRune: "True", standardRune: "Standard", tutor: "Existing tutor skill elements",
    proposed: "Proposed new tutor skills", reference: "Reference for the other three races",
    effects: "Talent and rune names and effects use the original Spanish text.", notReachable: "Talent blocked by branch progression.",
    fail: "The catalogue could not be loaded.", source: "Specification line", none: "—",
    sourceIcon: "Source icon", dds: "DDS output path", frame: "Frame style", position: "Icon-map position",
  },
};

const raceNames = {dark_elf: "Dark Elf", orc: "Orc", kamael: "Kamael", ertheia: "Ertheia"};
const elementNames = {
  PHYSICAL: ["Físico", "Physical"], FIRE: ["Fuego", "Fire"], WATER: ["Agua", "Water"],
  WIND: ["Viento", "Wind"], EARTH: ["Tierra", "Earth"], LIGHT: ["Luz", "Light"], DARK: ["Oscuridad", "Dark"],
};

let catalog;
let tree;
let selected;
let lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "es";
let icons = new Set();
const variants = [
  [null, "talentos_paridad.json", "notice", "openExact"],
  ["umbrales", "talentos_umbrales.json", "thresholds", "openThresholds"],
  ["ajustada", "talentos_ajustados.json", "adjusted", "openAdjusted"],
];
const variant = variants.find(([id]) => id === new URLSearchParams(location.search).get("layout")) || variants[0];

function make(tag, value, className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function elementName(code) {
  return elementNames[code][lang === "es" ? 0 : 1];
}

function elementBadge(code) {
  const element = make("span", elementName(code), "element");
  element.dataset.element = code;
  return element;
}

function plain(markdown) {
  return markdown.replace(/`|\*\*|(?<!\*)\*(?!\*)/g, "");
}

function fillSelect(select, options) {
  const current = select.value;
  select.replaceChildren(...options.map(([id, label]) => new Option(label, id)));
  if (options.some(([id]) => id === current)) select.value = current;
}

function row(list, term, value) {
  const div = make("div");
  const description = make("dd");
  description.append(value);
  div.append(make("dt", term), description);
  list.append(div);
}

function renderInspector() {
  const t = labels[lang];
  const inspector = get("inspector");
  const byId = new Map(tree.nodes.map(node => [node.node_id, node]));
  const node = selected;
  const stat = make("dl");
  row(stat, t.type, t[node.type.toLowerCase()]);
  row(stat, t.element, elementBadge(node.element));
  row(stat, t.rank, String(node.max_rank));
  row(stat, t.level, [...new Set(node.rank_levels)].join(" / "));
  row(stat, t.prerequisite, node.requires.map(id => byId.get(id).name_es).join(" · ") || t.none);
  row(stat, t.icon, make("code", node.icon_id));
  row(stat, t.sourceIcon, make("code", node.asset_mapping.l2_icon));
  row(stat, t.dds, make("code", node.asset_mapping.target_dds));
  row(stat, t.frame, make("code", node.asset_mapping.frame_style));
  if (node.source_position) row(stat, t.position, `${node.source_position.tier}${node.source_position.col} → ${node.tier}${node.col}`);
  row(stat, t.source, String(node.source_line));
  inspector.replaceChildren(make("h2", node.name_es), make("p", plain(node.effect_summary)), stat);
  if (tree.first_blocked_tier && node.tier >= tree.first_blocked_tier) {
    inspector.append(make("p", t.notReachable, "blocked"));
  }
  inspector.append(make("h3", `${t.runes} (${tree.runes.length})`));
  for (const rune of tree.runes) {
    const rankLabel = rune.is_true_rune ? t.trueRune : t.standardRune;
    const item = make("article", "", "rune");
    item.append(make("strong", rune.name_es),
      make("p", `${rankLabel} · ${rune.alignment} · ${t.runeLevel} ${rune.min_rune_level}–${rune.max_rune_level}`, "subtle"),
      make("p", `${t.target}: ${byId.get(rune.target_node_id).name_es}`, "subtle"),
      make("p", `${t.runeEffect}: ${plain(rune.effect_level_5)}`));
    inspector.append(item);
  }
}

function drawConnections() {
  if (!tree) return;
  const canvas = get("connections");
  const bounds = get("grid-wrap").getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(bounds.height * scale);
  canvas.style.width = `${bounds.width}px`;
  canvas.style.height = `${bounds.height}px`;
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  const edges = tree.nodes.flatMap(node => node.requires.map(parent => [parent, node.node_id]));
  edges.sort((left, right) => Number(left.includes(selected.node_id)) - Number(right.includes(selected.node_id)));
  for (const [parent, child] of edges) {
    const from = get(parent).getBoundingClientRect();
    const to = get(child).getBoundingClientRect();
    const x1 = from.left + from.width / 2 - bounds.left;
    const x2 = to.left + to.width / 2 - bounds.left;
    const y1 = from.bottom - bounds.top;
    const y2 = to.top - bounds.top;
    const bend = y1 + Math.min((y2 - y1) / 2, 7);
    const highlighted = parent === selected.node_id || child === selected.node_id;
    context.strokeStyle = highlighted ? "#f6d195" : "#9c8362";
    context.fillStyle = context.strokeStyle;
    context.lineWidth = highlighted ? 2.25 : 1.45;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x1, bend);
    context.lineTo(x2, bend);
    context.lineTo(x2, y2 - 5);
    context.stroke();
    context.beginPath();
    context.moveTo(x2, y2 - 1);
    context.lineTo(x2 - 4, y2 - 7);
    context.lineTo(x2 + 4, y2 - 7);
    context.closePath();
    context.fill();
  }
}

function selectNode(node) {
  if (selected) get(selected.node_id)?.setAttribute("aria-pressed", "false");
  selected = node;
  get(node.node_id).setAttribute("aria-pressed", "true");
  renderInspector();
  drawConnections();
}

function renderTree(profile) {
  const t = labels[lang];
  tree = profile.trees.find(entry => entry.tree_id === get("tree").value);
  const grid = get("grid");
  const title = get("branch-title");
  const blocker = get("branch-blocker");
  const thresholds = tree.tier_point_thresholds || catalog.tier_point_thresholds;
  title.textContent = tree.name_es;
  const connections = tree.nodes.reduce((total, node) => total + node.requires.length, 0);
  get("branch-metrics").textContent = `${t.listed} ${tree.listed_max_points} · ${t.reachable} ${tree.reachable_max_points} · ${connections} ${t.connections}`;
  blocker.hidden = !tree.first_blocked_tier;
  if (tree.first_blocked_tier) {
    const before = tree.nodes.filter(node => node.tier < tree.first_blocked_tier)
      .reduce((sum, node) => sum + node.max_rank, 0);
    blocker.textContent = t.blocked(tree.first_blocked_tier, before, thresholds[tree.first_blocked_tier - 1]);
  }
  grid.replaceChildren();
  grid.setAttribute("aria-label", tree.name_es);
  for (const [index, column] of catalog.columns.entries()) {
    const label = make("span", column, "col");
    label.style.gridArea = `1 / ${index + 2}`;
    grid.append(label);
  }
  for (const [index, points] of thresholds.entries()) {
    const label = make("span", `${t.tier} ${index + 1}`, "tier");
    label.append(make("small", `${points} ${t.points}`));
    label.style.gridArea = `${index + 2} / 1`;
    grid.append(label);
  }
  for (const node of [...tree.nodes].sort((a,b) => a.tier - b.tier || a.col.localeCompare(b.col))) {
    const button = make("button", node.name_es, "node");
    button.dataset.element = node.element;
    button.dataset.frame = node.asset_mapping.frame_style;
    button.id = node.node_id;
    button.type = "button";
    button.title = node.icon_id;
    const source = node.asset_mapping.l2_icon;
    if (icons.has(source)) {
      const icon = make("img", "", "node-icon");
      icon.src = `iconos/${source.slice(5)}.png`;
      icon.alt = "";
      icon.loading = "lazy";
      icon.width = icon.height = 24;
      button.prepend(icon);
    }
    button.setAttribute("aria-pressed", "false");
    button.style.gridArea = `${node.tier + 1} / ${catalog.columns.indexOf(node.col) + 2}`;
    button.append(make("small", `${t[node.type.toLowerCase()]} · ${elementName(node.element)}`));
    if (tree.first_blocked_tier && node.tier >= tree.first_blocked_tier) button.dataset.unreachable = "";
    button.addEventListener("click", () => selectNode(node));
    grid.append(button);
  }
  selectNode(tree.nodes.find(node => node.node_id === selected?.node_id) || tree.nodes[0]);
}

function disclosure(label, items) {
  const details = make("details");
  const list = make("ul");
  list.append(...items.map(item => make("li", item)));
  details.append(make("summary", label), list);
  return details;
}

function render() {
  const t = labels[lang];
  document.documentElement.lang = lang;
  get("language").value = lang;
  for (const [id, key] of [["lang-label", "language"], ["title", "title"], ["race-label", "race"], ["profession-label", "profession"], ["tree-label", "branch"]]) {
    get(id).textContent = t[key];
  }
  const notice = t[variant[2]];
  get("notice").textContent = lang === "es" ? notice : `${notice} ${t.effects}`;
  const layoutLinks = get("layout-links");
  const links = variants.filter(item => item !== variant).map(([id, , , label]) => {
    const link = make("a", t[label]);
    const params = new URLSearchParams({lang});
    if (id) params.set("layout", id);
    link.href = `?${params}#talents`;
    return link;
  });
  layoutLinks.replaceChildren(...links);
  layoutLinks.hidden = false;
  const races = new Map(catalog.profiles.map(entry => [entry.race_id, lang === "es" ? entry.race_es : raceNames[entry.race_id]]));
  fillSelect(get("race"), [...races]);
  const profiles = catalog.profiles.filter(entry => entry.race_id === get("race").value);
  fillSelect(get("profession"), profiles.map(entry => [entry.profession_id, lang === "es" ? entry.name_es : entry.name_en]));
  const profile = profiles.find(entry => entry.profession_id === get("profession").value);
  fillSelect(get("tree"), profile.trees.map(entry => [entry.tree_id, entry.name_es]));
  renderTree(profile);
  const additional = get("additional");
  additional.replaceChildren(disclosure(t.tutor, profile.existing_tutor_elements.map(row => `${row.name_es} · ${plain(row.description)}`)));
  if (profile.proposed_tutor_skills.length) {
    additional.append(disclosure(t.proposed, profile.proposed_tutor_skills.map(row =>
      `${row.name_es} · ${t.level.split(" ")[0]} ${row.level} · ${row.cooldown_seconds} s CD · ${row.elements.map(elementName).join(" / ")} · ${row.description}`)));
  }
  additional.append(disclosure(t.reference, catalog.elemental_parity_reference.map(row =>
    `${row.race_es} · ${row.profession_es} · ${row.existing_tree_names_es.join(" / ")} · ${row.elements.map(elementName).join(" / ")}`)));
}

get("language").addEventListener("change", event => {
  lang = event.target.value;
  if (catalog) render();
});
for (const id of ["race", "profession", "tree"]) get(id).addEventListener("change", render);
new ResizeObserver(drawConnections).observe(get("grid-wrap"));

try {
  const [response, available] = await Promise.all([
    fetch(variant[1]),
    fetch("iconos/disponibles.json").then(result => result.ok ? result.json() : []).catch(() => []),
  ]);
  icons = new Set(available);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  catalog = await response.json();
  get("workspace").hidden = false;
  render();
  get("status").hidden = true;
} catch (error) {
  get("status").textContent = labels[lang].fail;
  get("workspace").hidden = true;
  console.error(error);
}
