import React, { useState, useEffect, useRef } from "react";
import { Shield, Upload, CheckCircle2, Clock, XCircle, RefreshCw, Handshake, Info, Sparkles, Crown } from "lucide-react";
import { api, asset, PageHeading } from "./shared";

function GuildBadgePreview({ guildName, guildB64, allianceB64, zoom = 1, es = true }) {
  const size = 32 * zoom;
  return (
    <span className="guild-badge-preview" style={{
      display: "inline-flex", alignItems: "center", gap: 4 * zoom,
      padding: "4px 10px", borderRadius: 8,
      background: "rgba(10, 14, 22, 0.85)", border: "1px solid rgba(212, 175, 102, 0.35)"
    }}>
      {allianceB64 && (
        <img
          src={`data:image/png;base64,${allianceB64}`}
          alt={es ? "Emblema de alianza" : "Alliance emblem"}
          title={es ? "Emblema de Alianza (izquierda)" : "Alliance Emblem (left)"}
          style={{ width: size, height: size, imageRendering: "auto", display: "block" }}
        />
      )}
      {guildB64 ? (
        <img
          src={`data:image/png;base64,${guildB64}`}
          alt={es ? "Emblema de gremio" : "Guild emblem"}
          title={es ? "Emblema de Gremio" : "Guild Emblem"}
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
  const [mode, setMode] = useState("guild"); // "guild" | "alliance"
  const [partnerKid, setPartnerKid] = useState("");
  const [selectedPreset, setSelectedPreset] = useState("");
  const [customDataUrl, setCustomDataUrl] = useState("");
  const [preview16, setPreview16] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);

  const es = lang === "es";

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

  const currentGuild = guilds.find(g => g.kid === selectedKid) || guilds[0] || null;
  const eligibleAllies = (currentGuild?.alliance_options || []).filter(a => a.eligible);

  const handleFileChange = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify(es ? "La imagen no debe superar 5 MB." : "Image must be under 5 MB.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      notify(es ? "No se pudo leer el archivo seleccionado." : "Could not read the selected file.");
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
          notify(es ? "No se pudo procesar la imagen seleccionada." : "Could not process the selected image.");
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
        notify(es ? "No se pudo leer la imagen seleccionada." : "Could not read the selected image.");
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
      notify(es ? "Elige un escudo de la galería FW Free o sube una imagen." : "Pick a FW Free preset or upload an image.");
      return;
    }
    if (mode === "alliance" && !partnerKid) {
      notify(es ? "Selecciona el gremio aliado para el emblema de alianza." : "Select the allied guild for the alliance emblem.");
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
      const clearPicker = () => {
        setSelectedPreset("");
        setCustomDataUrl("");
        setPreview16("");
        if (fileRef.current) fileRef.current.value = "";
      };
      notify(es
        ? `Solicitud #${res.request?.id || ""} enviada. El emblema NO entrará en vigencia hasta que el líder acepte dentro del juego (/emblema si).`
        : `Request #${res.request?.id || ""} submitted. The emblem will NOT take effect until the Guild Leader accepts in-game (/emblema si).`);
      clearPicker();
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
      notify(res.reply_text || (accept ? (es ? "Emblema aplicado y atlas actualizado." : "Emblem applied and atlas updated.") : (es ? "Solicitud rechazada." : "Request rejected.")));
      await loadAll();
    } catch (err) {
      notify(errorText(err));
    }
  };

  const statusBadge = st => {
    if (st === "approved") return <span style={{ color: "#5ce09e", display: "inline-flex", alignItems: "center", gap: 4 }}><CheckCircle2 size={14} />{es ? "Aprobado y activo" : "Approved & active"}</span>;
    if (st === "rejected") return <span style={{ color: "#f87171", display: "inline-flex", alignItems: "center", gap: 4 }}><XCircle size={14} />{es ? "Rechazado" : "Rejected"}</span>;
    if (st === "superseded") return <span style={{ color: "#94a3b8" }}>{es ? "Reemplazada" : "Superseded"}</span>;
    return <span style={{ color: "#facc15", display: "inline-flex", alignItems: "center", gap: 4 }}><Clock size={14} />{es ? "Pendiente de líder en juego" : "Pending leader in-game"}</span>;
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
        label={es ? "E Y R D A · GREMIOS Y ALIANZAS" : "E Y R D A · GUILDS & ALLIANCES"}
        title={t.guildsTitle || (es ? "Emblemas de Gremio y Alianza" : "Guild & Alliance Emblems")}
        description={es
          ? "Personaliza el escudo de tu gremio tal como en Forsaken World Free (42 escudos extraídos o imagen propia hasta 5 MB en alta resolución 32×32) y añade emblemas de alianza 32×32 a la izquierda del escudo."
          : "Customize your guild crest like Forsaken World Free (42 extracted crests or custom image up to 5 MB in crisp 32×32) and add 32×32 alliance emblems to the left of your guild crest."}
      />

      <div className="info-card" style={{ borderColor: "rgba(212,175,102,0.5)", marginBottom: 22 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <Info size={22} style={{ color: "#e6c37a", flexShrink: 0, marginTop: 2 }} />
          <div>
            <h3 style={{ margin: "0 0 6px 0" }}>
              {es ? "Aprobación obligatoria del Líder de Gremio dentro del juego" : "Mandatory In-Game Guild Leader Approval"}
            </h3>
            <p style={{ margin: 0, lineHeight: 1.55 }}>
              {es
                ? "El emblema NO entrará en vigencia hasta que el líder del gremio acepte dentro del juego. Al enviar una solicitud, el líder recibirá un mensaje en el juego preguntando si desea aplicar el emblema (/emblema si o /emblema no). Si el líder está desconectado, el sistema reservará la consulta y se la mostrará automáticamente en cuanto se conecte. Si el gremio ya tenía un emblema, al aceptar se actualizará."
                : "The emblem will NOT take effect until the Guild Leader accepts in-game. When submitted, the leader receives an in-game prompt (/emblema si or /emblema no). If offline, the prompt is reserved and delivered automatically on next login. Existing emblems are updated seamlessly upon approval."}
            </p>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0 }}>{es ? `Gremios activos en el reino (${guilds.length})` : `Active guilds in realm (${guilds.length})`}</h2>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="outline-button" onClick={loadAll} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
            {es ? "Actualizar gremios" : "Refresh guilds"}
          </button>
          {user?.role === "admin" && (
            <button className="outline-button" onClick={async () => {
              try {
                const r = await api("/admin/guilds/atlas/rebuild", {});
                notify(es ? `Atlas cliente reconstruido (${r.guild_count || 0} gremios).` : `Client atlas rebuilt (${r.guild_count || 0} guilds).`);
              } catch (err) { notify(errorText(err)); }
            }}>
              <Sparkles size={15} />
              {es ? "Sincronizar IconList_Guild2.dds" : "Sync IconList_Guild2.dds"}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p>{t.loading}…</p>
      ) : guilds.length === 0 ? (
        <div className="info-card">
          <p>{es ? "Todavía no hay gremios creados en el servidor de pruebas." : "No guilds exist yet on the test server."}</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 20, alignItems: "start" }}>
          {/* Left column: Guild selector cards */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {guilds.map(g => {
              const isSel = currentGuild && currentGuild.kid === g.kid;
              return (
                <button
                  key={g.kid}
                  type="button"
                  onClick={() => { setSelectedKid(g.kid); setMode("guild"); setPartnerKid(""); setSelectedPreset(""); setCustomDataUrl(""); setPreview16(""); if (fileRef.current) fileRef.current.value = ""; }}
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
                      guildName={g.name}
                      guildB64={g.active_emblem?.image_b64}
                      allianceB64={g.active_alliance_emblem?.image_b64}
                      es={es}
                    />
                    <span style={{ fontSize: 12, color: "#9aa4b2" }}>{es ? "Nv." : "Lv."}{g.level}</span>
                  </div>
                  <div style={{ fontSize: 13, color: "#cbd5e1", display: "flex", flexDirection: "column", gap: 3 }}>
                    <span><Crown size={13} style={{ verticalAlign: -2, marginRight: 5, color: "#e6c37a" }} />{es ? "Líder:" : "Leader:"} <strong>{g.master_name}</strong> (#{g.master_roleid})</span>
                    <span>{es ? "Miembros:" : "Members:"} {g.members_count} · ID #{g.kid}</span>
                    <span><Handshake size={13} style={{ verticalAlign: -2, marginRight: 5 }} />{es ? "Alianzas:" : "Alliances:"} {(g.allies || []).length > 0 ? g.allies.map(a => a.name).join(", ") : (es ? "Ninguna" : "None")}</span>
                    {(g.pending_requests || []).length > 0 && (
                      <span style={{ color: "#facc15", marginTop: 4 }}>
                        <Clock size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                        {es ? `${g.pending_requests.length} solicitud(es) esperando al líder` : `${g.pending_requests.length} request(s) awaiting leader`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right column: Emblem editor & preview */}
          {currentGuild && (
            <div className="info-card" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <span className="eyebrow">{es ? "CONFIGURACIÓN DE EMBLEMA" : "EMBLEM CONFIGURATION"}</span>
                  <h3 style={{ margin: "4px 0 0 0" }}>{currentGuild.name} <small style={{ color: "#94a3b8" }}>(ID #{currentGuild.kid})</small></h3>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className={mode === "guild" ? "gold-button" : "outline-button"}
                    onClick={() => { setMode("guild"); setSelectedPreset(""); setCustomDataUrl(""); setPreview16(""); if (fileRef.current) fileRef.current.value = ""; }}
                  >
                    <Shield size={15} />
                    {es ? "Emblema de Gremio" : "Guild Emblem"}
                  </button>
                  <button
                    type="button"
                    className={mode === "alliance" ? "gold-button" : "outline-button"}
                    onClick={() => { setMode("alliance"); setSelectedPreset(""); setCustomDataUrl(""); setPreview16(""); if (fileRef.current) fileRef.current.value = ""; }}
                  >
                    <Handshake size={15} />
                    {es ? "Emblema de Alianza" : "Alliance Emblem"}
                  </button>
                </div>
              </div>

              {/* Visual in-game preview */}
              <div style={{
                padding: 14, borderRadius: 10,
                background: "linear-gradient(135deg, rgba(16,22,34,0.95), rgba(28,24,18,0.85))",
                border: "1px solid rgba(212,175,102,0.3)",
                display: "flex", flexWrap: "wrap", gap: 18, alignItems: "center", justifyContent: "space-between"
              }}>
                <div>
                  <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>
                    {es ? "Vista previa dentro del juego (tamaño real 32×32 y zoom 1.5×):" : "In-game preview (real 32×32 size & 1.5× zoom):"}
                  </div>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    <GuildBadgePreview guildName={currentGuild.name} guildB64={previewGuildB64} allianceB64={previewAllianceB64} zoom={1} es={es} />
                    <GuildBadgePreview guildName={currentGuild.name} guildB64={previewGuildB64} allianceB64={previewAllianceB64} zoom={1.5} es={es} />
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", maxWidth: 260 }}>
                  {es
                    ? "Al tener emblema de alianza, éste aparece automáticamente justo al lado IZQUIERDO del emblema de cada gremio aliado."
                    : "When an alliance emblem is active, it renders automatically right to the LEFT of each allied guild's emblem."}
                </div>
              </div>

              {/* Alliance selector if in alliance mode */}
              {mode === "alliance" && (
                <div style={{ padding: 12, borderRadius: 8, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.1)" }}>
                  {eligibleAllies.length === 0 ? (
                    <p style={{ margin: 0, color: "#fbbf24" }}>
                      {es
                        ? "Para configurar un emblema de alianza, este gremio debe tener un emblema activo y estar aliado dentro del juego con otro gremio que también tenga un emblema activo."
                        : "To set an alliance emblem, this guild must have an active emblem and be allied in-game with another guild that also has an active emblem."}
                    </p>
                  ) : (
                    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <span>{es ? "Selecciona el gremio aliado (ambos tienen emblema activo):" : "Select allied guild (both have active emblems):"}</span>
                      <select
                        value={partnerKid}
                        onChange={e => setPartnerKid(e.target.value)}
                        style={{ padding: "8px 10px", borderRadius: 6, background: "#0f172a", color: "#f8fafc", border: "1px solid rgba(212,175,102,0.4)" }}
                      >
                        <option value="">{es ? "-- Elegir alianza --" : "-- Choose alliance --"}</option>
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

              {/* Option 1: Upload custom image */}
              <div>
                <h4 style={{ margin: "0 0 8px 0" }}>
                  {es ? "1. Subir imagen personalizada (PNG, JPG, BMP, WEBP · máx. 5 MB · se ajusta a 32×32 RGBA)" : "1. Upload custom image (PNG, JPG, BMP, WEBP · max 5 MB · auto-resized to 32×32 RGBA)"}
                </h4>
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
                      {es ? "Imagen personalizada lista (32×32)" : "Custom 32×32 image ready"}
                    </span>
                  )}
                </div>
              </div>

              {/* Option 2: 42 Extracted FW Free shields */}
              <div>
                <h4 style={{ margin: "0 0 8px 0" }}>
                  {es ? `2. O elige un escudo clásico de FW Free (${presets.length} emblemas extraídos)` : `2. Or pick a classic FW Free crest (${presets.length} extracted emblems)`}
                </h4>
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

              {/* Submit button */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <span style={{ fontSize: 12, color: "#fbbf24" }}>
                  {es
                    ? "Nota: No entrará en vigencia hasta que el líder del gremio acepte en el juego (/emblema si)."
                    : "Note: Will not take effect until the Guild Leader accepts in-game (/emblema si)."}
                </span>
                <button
                  type="button"
                  className="gold-button"
                  disabled={submitting || (mode === "alliance" && eligibleAllies.length === 0)}
                  onClick={submitEmblem}
                >
                  <Shield size={16} />
                  {submitting
                    ? (es ? "Enviando..." : "Submitting...")
                    : (user
                      ? (mode === "alliance"
                        ? (es ? "Solicitar emblema de alianza" : "Request alliance emblem")
                        : (es ? "Solicitar emblema de gremio" : "Request guild emblem"))
                      : (es ? "Iniciar sesión para solicitar" : "Sign in to request"))}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pending & Recent Requests */}
      <div className="info-card" style={{ marginTop: 24 }}>
        <h3 style={{ marginTop: 0 }}>{es ? "Solicitudes de emblemas y aprobaciones" : "Emblem requests & approvals"}</h3>
        {requests.length === 0 ? (
          <p style={{ margin: 0, color: "#94a3b8" }}>
            {es ? "No hay solicitudes registradas todavía." : "No requests recorded yet."}
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.12)", textAlign: "left" }}>
                  <th style={{ padding: "8px 6px" }}>#</th>
                  <th style={{ padding: "8px 6px" }}>{es ? "Tipo" : "Type"}</th>
                  <th style={{ padding: "8px 6px" }}>{es ? "Gremio" : "Guild"}</th>
                  <th style={{ padding: "8px 6px" }}>{es ? "Emblema" : "Emblem"}</th>
                  <th style={{ padding: "8px 6px" }}>{es ? "Líder" : "Leader"}</th>
                  <th style={{ padding: "8px 6px" }}>{es ? "Estado" : "Status"}</th>
                  {user?.role === "admin" && <th style={{ padding: "8px 6px" }}>{es ? "Admin / Pruebas" : "Admin / Test"}</th>}
                </tr>
              </thead>
              <tbody>
                {requests.map(r => (
                  <tr key={r.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <td style={{ padding: "8px 6px" }}>#{r.id}</td>
                    <td style={{ padding: "8px 6px" }}>{r.kind === "alliance" ? (es ? "Alianza (izq.)" : "Alliance (left)") : (es ? "Gremio" : "Guild")}</td>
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
                              {es ? "Aprobar (Sí)" : "Approve (Yes)"}
                            </button>
                            <button className="outline-button" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => adminDecide(r.id, false)}>
                              {es ? "Rechazar (No)" : "Reject (No)"}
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
