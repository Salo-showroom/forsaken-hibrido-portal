import React, { useState, useEffect, useRef } from "react";
import { Shield, Upload, CheckCircle2, Clock, XCircle, RefreshCw, Handshake, Info, Sparkles, Crown } from "lucide-react";
import { api, asset, PageHeading } from "./shared";
import { pickLang } from "./copy";

const G = {
  allianceAlt: { es: "Emblema de alianza", en: "Alliance emblem", pt: "Emblema de aliança", ru: "Эмблема альянса" },
  allianceTitle: { es: "Emblema de Alianza (izquierda)", en: "Alliance Emblem (left)", pt: "Emblema de Aliança (esquerda)", ru: "Эмблема альянса (слева)" },
  guildAlt: { es: "Emblema de gremio", en: "Guild emblem", pt: "Emblema de guilda", ru: "Эмблема гильдии" },
  guildTitle: { es: "Emblema de Gremio", en: "Guild Emblem", pt: "Emblema de Guilda", ru: "Эмблема гильдии" },
  imgMax: { es: "La imagen no debe superar 5 MB.", en: "Image must be under 5 MB.", pt: "A imagem não deve exceder 5 MB.", ru: "Размер изображения не должен превышать 5 МБ." },
  fileReadErr: { es: "No se pudo leer el archivo seleccionado.", en: "Could not read the selected file.", pt: "Não foi possível ler o arquivo selecionado.", ru: "Не удалось прочитать выбранный файл." },
  imgProcErr: { es: "No se pudo procesar la imagen seleccionada.", en: "Could not process the selected image.", pt: "Não foi possível processar a imagem selecionada.", ru: "Не удалось обработать выбранное изображение." },
  imgReadErr: { es: "No se pudo leer la imagen seleccionada.", en: "Could not read the selected image.", pt: "Não foi possível ler a imagem selecionada.", ru: "Не удалось загрузить выбранное изображение." },
  pickCrest: { es: "Elige un escudo de la galería o sube una imagen.", en: "Pick a gallery crest or upload an image.", pt: "Escolha um brasão da galeria ou envie uma imagem.", ru: "Выбери герб из галереи или загрузи изображение." },
  pickAlly: { es: "Selecciona el gremio aliado para el emblema de alianza.", en: "Select the allied guild for the alliance emblem.", pt: "Selecione a guilda aliada para o emblema de aliança.", ru: "Выбери союзную гильдию для эмблемы альянса." },
  reqSent: {
    es: "Solicitud #{id} enviada. El emblema NO entrará en vigencia hasta que el líder acepte dentro del juego (/emblema si).",
    en: "Request #{id} submitted. The emblem will NOT take effect until the Guild Leader accepts in-game (/emblema si).",
    pt: "Solicitação #{id} enviada. O emblema NÃO entrará em vigor até que o líder aceite dentro do jogo (/emblema si).",
    ru: "Заявка #{id} отправлена. Эмблема НЕ вступит в силу, пока глава гильдии не примет ее в игре (/emblema si)."
  },
  applied: { es: "Emblema aplicado y atlas actualizado.", en: "Emblem applied and atlas updated.", pt: "Emblema aplicado e atlas atualizado.", ru: "Эмблема применена, атлас обновлен." },
  rejected: { es: "Solicitud rechazada.", en: "Request rejected.", pt: "Solicitação rejeitada.", ru: "Заявка отклонена." },
  stApproved: { es: "Aprobado y activo", en: "Approved & active", pt: "Aprovado e ativo", ru: "Одобрено и активно" },
  stRejected: { es: "Rechazado", en: "Rejected", pt: "Rejeitado", ru: "Отклонено" },
  stSuperseded: { es: "Reemplazada", en: "Superseded", pt: "Substituída", ru: "Заменена" },
  stPending: { es: "Pendiente de líder en juego", en: "Pending leader in-game", pt: "Aguardando líder no jogo", ru: "Ожидает главу в игре" },
  eyebrow: { es: "E Y R D A · GREMIOS Y ALIANZAS", en: "E Y R D A · GUILDS & ALLIANCES", pt: "E Y R D A · GUILDAS E ALIANÇAS", ru: "E Y R D A · ГИЛЬДИИ И АЛЬЯНСЫ" },
  pageDesc: {
    es: "Personaliza el escudo de tu gremio con nuestra galería de escudos o sube tu propia imagen (hasta 5 MB en alta resolución 32×32) y añade emblemas de alianza 32×32 a la izquierda del escudo.",
    en: "Customize your guild crest from our crest gallery or upload your own image (up to 5 MB in crisp 32×32) and add 32×32 alliance emblems to the left of your guild crest.",
    pt: "Personalize o brasão da sua guilda com nossa galeria de brasões ou envie sua própria imagem (até 5 MB em alta resolução 32×32) e adicione emblemas de aliança 32×32 à esquerda do brasão.",
    ru: "Настрой герб гильдии с помощью нашей галереи гербов или загрузи собственное изображение (до 5 МБ в четком 32×32) и добавь эмблему альянса 32×32 слева от герба."
  },
  approvalTitle: {
    es: "Aprobación obligatoria del Líder de Gremio dentro del juego",
    en: "Mandatory In-Game Guild Leader Approval",
    pt: "Aprovação obrigatória do Líder da Guilda dentro do jogo",
    ru: "Обязательное подтверждение главы гильдии в игре"
  },
  approvalBody: {
    es: "El emblema NO entrará en vigencia hasta que el líder del gremio acepte dentro del juego. Al enviar una solicitud, el líder recibirá un mensaje en el juego preguntando si desea aplicar el emblema (/emblema si o /emblema no). Si el líder está desconectado, el sistema reservará la consulta y se la mostrará automáticamente en cuanto se conecte. Si el gremio ya tenía un emblema, al aceptar se actualizará.",
    en: "The emblem will NOT take effect until the Guild Leader accepts in-game. When submitted, the leader receives an in-game prompt (/emblema si or /emblema no). If offline, the prompt is reserved and delivered automatically on next login. Existing emblems are updated seamlessly upon approval.",
    pt: "O emblema NÃO entrará em vigor até que o líder da guilda aceite dentro do jogo. Ao enviar uma solicitação, o líder receberá uma mensagem no jogo (/emblema si ou /emblema no). Se estiver offline, a consulta ficará reservada para o próximo login. Emblemas existentes serão atualizados ao aprovar.",
    ru: "Эмблема НЕ вступит в силу, пока глава гильдии не примет ее в игре (/emblema si или /emblema no). Если глава не в сети, запрос сохранится и появится при следующем входе. Существующая эмблема обновится автоматически."
  },
  activeGuilds: { es: "Gremios activos en el reino", en: "Active guilds in realm", pt: "Guildas ativas no reino", ru: "Активные гильдии на сервере" },
  refreshGuilds: { es: "Actualizar gremios", en: "Refresh guilds", pt: "Atualizar guildas", ru: "Обновить гильдии" },
  atlasRebuilt: { es: "Atlas cliente reconstruido ({n} gremios).", en: "Client atlas rebuilt ({n} guilds).", pt: "Atlas do cliente reconstruído ({n} guildas).", ru: "Атлас клиента пересобран ({n} гильдий)." },
  syncAtlas: { es: "Sincronizar IconList_Guild2.dds", en: "Sync IconList_Guild2.dds", pt: "Sincronizar IconList_Guild2.dds", ru: "Синхронизировать IconList_Guild2.dds" },
  noGuilds: { es: "Todavía no hay gremios creados en el servidor de pruebas.", en: "No guilds exist yet on the test server.", pt: "Ainda não há guildas criadas no servidor de testes.", ru: "На тестовом сервере пока нет гильдий." },
  lv: { es: "Nv.", en: "Lv.", pt: "Nv.", ru: "Ур." },
  leader: { es: "Líder:", en: "Leader:", pt: "Líder:", ru: "Глава:" },
  members: { es: "Miembros:", en: "Members:", pt: "Membros:", ru: "Участники:" },
  alliances: { es: "Alianzas:", en: "Alliances:", pt: "Alianças:", ru: "Альянсы:" },
  none: { es: "Ninguna", en: "None", pt: "Nenhuma", ru: "Нет" },
  awaitingLeader: { es: "{n} solicitud(es) esperando al líder", en: "{n} request(s) awaiting leader", pt: "{n} solicitação(ões) aguardando o líder", ru: "Заявок, ожидающих главу: {n}" },
  emblemConfig: { es: "CONFIGURACIÓN DE EMBLEMA", en: "EMBLEM CONFIGURATION", pt: "CONFIGURAÇÃO DE EMBLEMA", ru: "НАСТРОЙКА ЭМБЛЕМЫ" },
  previewLabel: { es: "Vista previa dentro del juego (tamaño real 32×32 y zoom 1.5×):", en: "In-game preview (real 32×32 size & 1.5× zoom):", pt: "Prévia dentro do jogo (tamanho real 32×32 e zoom 1.5×):", ru: "Предпросмотр в игре (реальный размер 32×32 и масштаб 1.5×):" },
  allianceHint: {
    es: "Al tener emblema de alianza, éste aparece automáticamente justo al lado IZQUIERDO del emblema de cada gremio aliado.",
    en: "When an alliance emblem is active, it renders automatically right to the LEFT of each allied guild's emblem.",
    pt: "Quando um emblema de aliança está ativo, ele aparece automaticamente à ESQUERDA do emblema de cada guilda aliada.",
    ru: "Активная эмблема альянса автоматически отображается СЛЕВА от эмблемы каждой союзной гильдии."
  },
  noEligibleAllies: {
    es: "Para configurar un emblema de alianza, este gremio debe tener un emblema activo y estar aliado dentro del juego con otro gremio que también tenga un emblema activo.",
    en: "To set an alliance emblem, this guild must have an active emblem and be allied in-game with another guild that also has an active emblem.",
    pt: "Para definir um emblema de aliança, esta guilda precisa ter um emblema ativo e ser aliada no jogo de outra guilda que também tenha emblema ativo.",
    ru: "Чтобы установить эмблему альянса, у этой гильдии должен быть активный герб и игровой альянс с другой гильдией, у которой также есть активный герб."
  },
  selectAllyLabel: { es: "Selecciona el gremio aliado (ambos tienen emblema activo):", en: "Select allied guild (both have active emblems):", pt: "Selecione a guilda aliada (ambas têm emblema ativo):", ru: "Выбери союзную гильдию (у обеих есть активный герб):" },
  chooseAlliance: { es: "-- Elegir alianza --", en: "-- Choose alliance --", pt: "-- Escolher aliança --", ru: "-- Выбрать альянс --" },
  step1Upload: {
    es: "1. Subir imagen personalizada (PNG, JPG, BMP, WEBP · máx. 5 MB · se ajusta a 32×32 RGBA)",
    en: "1. Upload custom image (PNG, JPG, BMP, WEBP · max 5 MB · auto-resized to 32×32 RGBA)",
    pt: "1. Enviar imagem personalizada (PNG, JPG, BMP, WEBP · máx. 5 MB · ajustada para 32×32 RGBA)",
    ru: "1. Загрузи свое изображение (PNG, JPG, BMP, WEBP · макс. 5 МБ · авто-размер 32×32 RGBA)"
  },
  customReady: { es: "Imagen personalizada lista (32×32)", en: "Custom 32×32 image ready", pt: "Imagem personalizada pronta (32×32)", ru: "Изображение 32×32 готово" },
  step2Gallery: {
    es: "2. O elige un escudo de la galería ({n} emblemas disponibles)",
    en: "2. Or pick a crest from the gallery ({n} emblems available)",
    pt: "2. Ou escolha um brasão da galeria ({n} emblemas disponíveis)",
    ru: "2. Или выбери герб из галереи (доступно {n} эмблем)"
  },
  noteLeader: {
    es: "Nota: No entrará en vigencia hasta que el líder del gremio acepte en el juego (/emblema si).",
    en: "Note: Will not take effect until the Guild Leader accepts in-game (/emblema si).",
    pt: "Nota: Não entrará em vigor até que o líder da guilda aceite no jogo (/emblema si).",
    ru: "Примечание: вступит в силу только после подтверждения главы гильдии в игре (/emblema si)."
  },
  submitting: { es: "Enviando...", en: "Submitting...", pt: "Enviando...", ru: "Отправка..." },
  reqAlliance: { es: "Solicitar emblema de alianza", en: "Request alliance emblem", pt: "Solicitar emblema de aliança", ru: "Запросить эмблему альянса" },
  reqGuild: { es: "Solicitar emblema de gremio", en: "Request guild emblem", pt: "Solicitar emblema de guilda", ru: "Запросить эмблему гильдии" },
  signInReq: { es: "Iniciar sesión para solicitar", en: "Sign in to request", pt: "Entre para solicitar", ru: "Войди, чтобы отправить запрос" },
  requestsTitle: { es: "Solicitudes de emblemas y aprobaciones", en: "Emblem requests & approvals", pt: "Solicitações de emblemas e aprovações", ru: "Заявки на эмблемы и одобрения" },
  noRequests: { es: "No hay solicitudes registradas todavía.", en: "No requests recorded yet.", pt: "Nenhuma solicitação registrada ainda.", ru: "Заявок пока нет." },
  colType: { es: "Tipo", en: "Type", pt: "Tipo", ru: "Тип" },
  colGuild: { es: "Gremio", en: "Guild", pt: "Guilda", ru: "Гильдия" },
  colEmblem: { es: "Emblema", en: "Emblem", pt: "Emblema", ru: "Эмблема" },
  colLeader: { es: "Líder", en: "Leader", pt: "Líder", ru: "Глава" },
  colStatus: { es: "Estado", en: "Status", pt: "Status", ru: "Статус" },
  colAdmin: { es: "Admin / Pruebas", en: "Admin / Test", pt: "Admin / Testes", ru: "Админ / Тест" },
  kindAlliance: { es: "Alianza (izq.)", en: "Alliance (left)", pt: "Aliança (esq.)", ru: "Альянс (слева)" },
  kindGuild: { es: "Gremio", en: "Guild", pt: "Guilda", ru: "Гильдия" },
  approveYes: { es: "Aprobar (Sí)", en: "Approve (Yes)", pt: "Aprovar (Sim)", ru: "Одобрить (Да)" },
  rejectNo: { es: "Rechazar (No)", en: "Reject (No)", pt: "Rejeitar (Não)", ru: "Отклонить (Нет)" },
};

function GuildBadgePreview({ guildName, guildB64, allianceB64, zoom = 1, lang = "es" }) {
  const size = 32 * zoom;
  const g = key => pickLang(lang, G[key]);
  return (
    <span className="guild-badge-preview" style={{
      display: "inline-flex", alignItems: "center", gap: 4 * zoom,
      padding: "4px 10px", borderRadius: 8,
      background: "rgba(10, 14, 22, 0.85)", border: "1px solid rgba(212, 175, 102, 0.35)"
    }}>
      {allianceB64 && (
        <img
          src={`data:image/png;base64,${allianceB64}`}
          alt={g("allianceAlt")}
          title={g("allianceTitle")}
          style={{ width: size, height: size, imageRendering: "auto", display: "block" }}
        />
      )}
      {guildB64 ? (
        <img
          src={`data:image/png;base64,${guildB64}`}
          alt={g("guildAlt")}
          title={g("guildTitle")}
          style={{ width: size, height: size, imageRendering: "auto", display: "block" }}
        />
      ) : (
        <span style={{
          width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center",
          border: "1px dashed rgba(212,175,102,0.4)", borderRadius: 3, fontSize: 10, color: "#9aa4b2"
        }}>—</span>
      )}
      <span style={{ color: "#f6e7c1", fontWeight: 600, fontSize: zoom > 1 ? 15 : 13, letterSpacing: "0.02em" }}>
        {guildName}
      </span>
    </span>
  );
}

export default function GuildsPage({ lang, t, user, setAuth, notify, errorText }) {
  const [guilds, setGuilds] = useState([]);
  const [requests, setRequests] = useState([]);
  const [presets, setPresets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedKid, setSelectedKid] = useState(null);
  const [mode, setMode] = useState("guild");
  const [partnerKid, setPartnerKid] = useState("");
  const [selectedPreset, setSelectedPreset] = useState("");
  const [customDataUrl, setCustomDataUrl] = useState("");
  const [preview16, setPreview16] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);

  const g = (key, vars) => {
    let out = pickLang(lang, G[key]);
    if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v));
    return out;
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [gRes, pRes] = await Promise.all([
        api("/guilds"),
        api("/guilds/presets"),
      ]);
      const list = gRes.guilds || [];
      setGuilds(list);
      setRequests(gRes.requests || []);
      setPresets(pRes.presets || []);
      if (list.length > 0 && !selectedKid) {
        setSelectedKid(list[0].kid);
      }
    } catch (err) {
      notify(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  const currentGuild = guilds.find(item => item.kid === selectedKid) || guilds[0] || null;
  const eligibleAllies = (currentGuild?.alliance_options || []).filter(a => a.eligible);

  const handleFileChange = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify(g("imgMax"));
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      notify(g("fileReadErr"));
      if (fileRef.current) fileRef.current.value = "";
    };
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext("2d");
        if (!ctx || img.width <= 0 || img.height <= 0) {
          notify(g("imgProcErr"));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 32, 32);
        const png32 = canvas.toDataURL("image/png");
        setSelectedPreset("");
        setCustomDataUrl(png32);
        setPreview16(png32.split(",")[1] || "");
      };
      img.onerror = () => {
        notify(g("imgReadErr"));
        if (fileRef.current) fileRef.current.value = "";
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const selectPreset = async preset => {
    setSelectedPreset(preset.id);
    setCustomDataUrl("");
    if (fileRef.current) fileRef.current.value = "";
    try {
      const resp = await fetch(asset(preset.file));
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onload = () => setPreview16(String(reader.result || "").split(",")[1] || "");
      reader.readAsDataURL(blob);
    } catch {}
  };

  const submitEmblem = async () => {
    if (!user) {
      setAuth("login");
      return;
    }
    if (!currentGuild) return;
    if (!selectedPreset && !customDataUrl) {
      notify(g("pickCrest"));
      return;
    }
    if (mode === "alliance" && !partnerKid) {
      notify(g("pickAlly"));
      return;
    }
    setSubmitting(true);
    try {
      const res = await api("/guilds/emblems/request", {
        kind: mode,
        kid: currentGuild.kid,
        partnerKid: mode === "alliance" ? Number(partnerKid) : 0,
        presetId: selectedPreset || undefined,
        imageDataUrl: customDataUrl || undefined,
      });
      setSelectedPreset("");
      setCustomDataUrl("");
      setPreview16("");
      if (fileRef.current) fileRef.current.value = "";
      notify(g("reqSent", { id: res.request?.id || "" }));
      await loadAll();
    } catch (err) {
      notify(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  const adminDecide = async (reqId, accept) => {
    try {
      const res = await api("/admin/guilds/emblems/decide", { requestId: reqId, accept });
      notify(res.reply_text || (accept ? g("applied") : g("rejected")));
      await loadAll();
    } catch (err) {
      notify(errorText(err));
    }
  };

  const statusBadge = st => {
    if (st === "approved") return <span style={{ color: "#5ce09e", display: "inline-flex", alignItems: "center", gap: 4 }}><CheckCircle2 size={14} />{g("stApproved")}</span>;
    if (st === "rejected") return <span style={{ color: "#f87171", display: "inline-flex", alignItems: "center", gap: 4 }}><XCircle size={14} />{g("stRejected")}</span>;
    if (st === "superseded") return <span style={{ color: "#94a3b8" }}>{g("stSuperseded")}</span>;
    return <span style={{ color: "#facc15", display: "inline-flex", alignItems: "center", gap: 4 }}><Clock size={14} />{g("stPending")}</span>;
  };

  const previewGuildB64 = mode === "guild"
    ? (preview16 || currentGuild?.active_emblem?.image_b64 || "")
    : (currentGuild?.active_emblem?.image_b64 || "");
  const previewAllianceB64 = mode === "alliance"
    ? (preview16 || currentGuild?.active_alliance_emblem?.image_b64 || "")
    : (currentGuild?.active_alliance_emblem?.image_b64 || "");

  return (
    <section className="inner-page section-wrap">
      <PageHeading
        label={g("eyebrow")}
        title={t.guildsTitle}
        description={g("pageDesc")}
      />

      <div className="info-card" style={{ borderColor: "rgba(212,175,102,0.5)", marginBottom: 22 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <Info size={22} style={{ color: "#e6c37a", flexShrink: 0, marginTop: 2 }} />
          <div>
            <h3 style={{ margin: "0 0 6px 0" }}>{g("approvalTitle")}</h3>
            <p style={{ margin: 0, lineHeight: 1.55 }}>{g("approvalBody")}</p>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0 }}>{g("activeGuilds")} ({guilds.length})</h2>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="outline-button" onClick={loadAll} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            {g("refreshGuilds")}
          </button>
          {user?.role === "admin" && (
            <button className="outline-button" onClick={async () => {
              try {
                const r = await api("/admin/guilds/atlas/rebuild", {});
                notify(g("atlasRebuilt", { n: r.guild_count || 0 }));
              } catch (err) { notify(errorText(err)); }
            }}>
              <Sparkles size={15} />
              {g("syncAtlas")}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p>{t.loading}…</p>
      ) : guilds.length === 0 ? (
        <div className="info-card">
          <p>{g("noGuilds")}</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 20, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {guilds.map(item => {
              const isSel = currentGuild && currentGuild.kid === item.kid;
              return (
                <button
                  key={item.kid}
                  type="button"
                  onClick={() => { setSelectedKid(item.kid); setMode("guild"); setPartnerKid(""); setSelectedPreset(""); setCustomDataUrl(""); setPreview16(""); if (fileRef.current) fileRef.current.value = ""; }}
                  className="info-card"
                  style={{
                    textAlign: "left",
                    cursor: "pointer",
                    borderColor: isSel ? "#e6c37a" : "rgba(255,255,255,0.12)",
                    boxShadow: isSel ? "0 0 0 1px #e6c37a inset" : "none",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <GuildBadgePreview
                      guildName={item.name}
                      guildB64={item.active_emblem?.image_b64}
                      allianceB64={item.active_alliance_emblem?.image_b64}
                      lang={lang}
                    />
                    <span style={{ fontSize: 12, color: "#9aa4b2" }}>{g("lv")}{item.level}</span>
                  </div>
                  <div style={{ fontSize: 13, color: "#cbd5e1", display: "flex", flexDirection: "column", gap: 3 }}>
                    <span><Crown size={13} style={{ verticalAlign: -2, marginRight: 5, color: "#e6c37a" }} />{g("leader")} <strong>{item.master_name}</strong> (#{item.master_roleid})</span>
                    <span>{g("members")} {item.members_count} · ID #{item.kid}</span>
                    <span><Handshake size={13} style={{ verticalAlign: -2, marginRight: 5 }} />{g("alliances")} {(item.allies || []).length > 0 ? item.allies.map(a => a.name).join(", ") : g("none")}</span>
                    {(item.pending_requests || []).length > 0 && (
                      <span style={{ color: "#facc15", marginTop: 4 }}>
                        <Clock size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                        {g("awaitingLeader", { n: item.pending_requests.length })}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {currentGuild && (
            <div className="info-card" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <span className="eyebrow">{g("emblemConfig")}</span>
                  <h3 style={{ margin: "4px 0 0 0" }}>{currentGuild.name} <small style={{ color: "#94a3b8" }}>(ID #{currentGuild.kid})</small></h3>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className={mode === "guild" ? "gold-button" : "outline-button"}
                    onClick={() => { setMode("guild"); setSelectedPreset(""); setCustomDataUrl(""); setPreview16(""); if (fileRef.current) fileRef.current.value = ""; }}
                  >
                    <Shield size={15} />
                    {g("guildTitle")}
                  </button>
                  <button
                    type="button"
                    className={mode === "alliance" ? "gold-button" : "outline-button"}
                    onClick={() => { setMode("alliance"); setSelectedPreset(""); setCustomDataUrl(""); setPreview16(""); if (fileRef.current) fileRef.current.value = ""; }}
                  >
                    <Handshake size={15} />
                    {g("allianceAlt")}
                  </button>
                </div>
              </div>

              <div style={{
                padding: 14, borderRadius: 10,
                background: "linear-gradient(135deg, rgba(16,22,34,0.95), rgba(28,24,18,0.85))",
                border: "1px solid rgba(212,175,102,0.3)",
                display: "flex", flexWrap: "wrap", gap: 18, alignItems: "center", justifyContent: "space-between"
              }}>
                <div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>{g("previewLabel")}</div>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    <GuildBadgePreview guildName={currentGuild.name} guildB64={previewGuildB64} allianceB64={previewAllianceB64} zoom={1} lang={lang} />
                    <GuildBadgePreview guildName={currentGuild.name} guildB64={previewGuildB64} allianceB64={previewAllianceB64} zoom={1.5} lang={lang} />
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", maxWidth: 260 }}>{g("allianceHint")}</div>
              </div>

              {mode === "alliance" && (
                <div style={{ padding: 12, borderRadius: 8, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.1)" }}>
                  {eligibleAllies.length === 0 ? (
                    <p style={{ margin: 0, color: "#fbbf24" }}>{g("noEligibleAllies")}</p>
                  ) : (
                    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <span>{g("selectAllyLabel")}</span>
                      <select
                        value={partnerKid}
                        onChange={e => setPartnerKid(e.target.value)}
                        style={{ padding: "8px 10px", borderRadius: 6, background: "#0f172a", color: "#f8fafc", border: "1px solid rgba(212,175,102,0.4)" }}
                      >
                        <option value="">{g("chooseAlliance")}</option>
                        {eligibleAllies.map(al => (
                          <option key={al.pair_key} value={al.partner_kid}>
                            {currentGuild.name} + {al.partner_name} (ID #{al.partner_kid})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}

              <div>
                <h4 style={{ margin: "0 0 8px 0" }}>{g("step1Upload")}</h4>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/bmp"
                    onChange={handleFileChange}
                  />
                  {customDataUrl && (
                    <span style={{ fontSize: 12, color: "#5ce09e" }}>
                      <Upload size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      {g("customReady")}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <h4 style={{ margin: "0 0 8px 0" }}>{g("step2Gallery", { n: presets.length })}</h4>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(46px, 1fr))",
                  gap: 8,
                  maxHeight: 210,
                  overflowY: "auto",
                  padding: 8,
                  borderRadius: 8,
                  background: "rgba(0,0,0,0.3)",
                  border: "1px solid rgba(255,255,255,0.08)"
                }}>
                  {presets.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      title={p.label}
                      onClick={() => selectPreset(p)}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "center",
                        padding: 6, borderRadius: 6, cursor: "pointer",
                        background: selectedPreset === p.id ? "rgba(212,175,102,0.28)" : "rgba(255,255,255,0.04)",
                        border: selectedPreset === p.id ? "2px solid #e6c37a" : "1px solid rgba(255,255,255,0.1)"
                      }}
                    >
                      <img src={asset(p.file)} alt={p.label} style={{ width: 24, height: 24, imageRendering: "pixelated" }} />
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <span style={{ fontSize: 12, color: "#fbbf24" }}>{g("noteLeader")}</span>
                <button
                  type="button"
                  className="gold-button"
                  disabled={submitting || (mode === "alliance" && eligibleAllies.length === 0)}
                  onClick={submitEmblem}
                >
                  <Shield size={16} />
                  {submitting
                    ? g("submitting")
                    : (user
                      ? (mode === "alliance" ? g("reqAlliance") : g("reqGuild"))
                      : g("signInReq"))}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="info-card" style={{ marginTop: 24 }}>
        <h3 style={{ marginTop: 0 }}>{g("requestsTitle")}</h3>
        {requests.length === 0 ? (
          <p style={{ margin: 0, color: "#94a3b8" }}>{g("noRequests")}</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.12)", textAlign: "left" }}>
                  <th style={{ padding: "8px 6px" }}>#</th>
                  <th style={{ padding: "8px 6px" }}>{g("colType")}</th>
                  <th style={{ padding: "8px 6px" }}>{g("colGuild")}</th>
                  <th style={{ padding: "8px 6px" }}>{g("colEmblem")}</th>
                  <th style={{ padding: "8px 6px" }}>{g("colLeader")}</th>
                  <th style={{ padding: "8px 6px" }}>{g("colStatus")}</th>
                  {user?.role === "admin" && <th style={{ padding: "8px 6px" }}>{g("colAdmin")}</th>}
                </tr>
              </thead>
              <tbody>
                {requests.map(r => (
                  <tr key={r.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <td style={{ padding: "8px 6px" }}>#{r.id}</td>
                    <td style={{ padding: "8px 6px" }}>{r.kind === "alliance" ? g("kindAlliance") : g("kindGuild")}</td>
                    <td style={{ padding: "8px 6px" }}>
                      <strong>{r.guild_name}</strong>
                      {r.kind === "alliance" && r.partner_name ? ` + ${r.partner_name}` : ""}
                    </td>
                    <td style={{ padding: "8px 6px" }}>
                      {r.image_b64 && (
                        <img
                          src={`data:image/png;base64,${r.image_b64}`}
                          alt=""
                          style={{ width: 24, height: 24, imageRendering: "pixelated", verticalAlign: "middle" }}
                        />
                      )}
                    </td>
                    <td style={{ padding: "8px 6px" }}>{r.master_name} (#{r.master_roleid})</td>
                    <td style={{ padding: "8px 6px" }}>{statusBadge(r.status)}</td>
                    {user?.role === "admin" && (
                      <td style={{ padding: "8px 6px" }}>
                        {r.status === "pending" && (
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="outline-button" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => adminDecide(r.id, true)}>
                              {g("approveYes")}
                            </button>
                            <button className="outline-button" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => adminDecide(r.id, false)}>
                              {g("rejectNo")}
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
