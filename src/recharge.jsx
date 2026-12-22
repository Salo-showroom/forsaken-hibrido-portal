import React, { useState, useEffect } from "react";
import { QrCode, Upload, Clock, Sparkles, CheckCircle2, LockKeyhole } from "lucide-react";
import { api, apiUrl, PageHeading, Field } from "./shared";
import { pickLang } from "./copy";

const R = {
  imgLimit: { es: "La imagen supera el límite de 5 MB.", en: "Image exceeds the 5 MB limit.", pt: "A imagem excede o limite de 5 MB.", ru: "Размер изображения превышает 5 МБ." },
  attachReceipt: { es: "Adjunta la captura del comprobante (PNG, JPG o WebP).", en: "Please attach your receipt image (PNG, JPG or WebP).", pt: "Anexe a captura do comprovante (PNG, JPG ou WebP).", ru: "Прикрепи скриншот чека (PNG, JPG или WebP)." },
  offlineTitle: { es: "Servicio de recargas en vivo no conectado", en: "Live top-up service not connected", pt: "Serviço de recargas ao vivo não conectado", ru: "Сервис пополнения не подключен" },
  offlineDesc: { es: "El envío de comprobantes y verificación de recargas requiere conectar el backend activo del servidor.", en: "Submitting receipts requires an active backend server.", pt: "O envio de comprovantes requer o servidor backend ativo.", ru: "Отправка чеков требует подключенный активный сервер." },
  slaBanner: {
    es: "Entrega manual garantizada en máximo {h} hora",
    en: "Manual delivery within a maximum of {h} hour",
    pt: "Entrega manual garantida em no máximo {h} hora",
    ru: "Ручная доставка гарантирована не более чем за {h} час"
  },
  voucherMax: { es: "PNG / JPG / WebP · máx. 5 MB", en: "PNG / JPG / WebP · max 5 MB", pt: "PNG / JPG / WebP · máx. 5 MB", ru: "PNG / JPG / WebP · макс. 5 МБ" },
  refPlaceholder: { es: "N° operación / comprobante", en: "Operation / receipt number", pt: "Nº operação / comprovante", ru: "Номер операции / чека" }
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(Error("INVALID_IMAGE"));
    reader.readAsDataURL(file);
  });
}

export default function RechargePage({ lang, t, text, user, setAuth, notify, errorText }) {
  const [config, setConfig] = useState(null);
  const [offline, setOffline] = useState(false);
  const [history, setHistory] = useState([]);
  const [selectedPkg, setSelectedPkg] = useState("custom");
  const [gameName, setGameName] = useState(user?.gameName || user?.username || "");
  const [characterName, setCharacterName] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [leavesRequested, setLeavesRequested] = useState("");
  const [referenceCode, setReferenceCode] = useState("");
  const [voucherDataUrl, setVoucherDataUrl] = useState("");
  const [voucherName, setVoucherName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentId, setSentId] = useState(null);

  const load = async () => {
    try {
      setOffline(false);
      const cfg = await api("/recharges/config");
      setConfig(cfg);
      if (cfg.packages?.length && selectedPkg === "custom") {
        setSelectedPkg(String(cfg.packages[0].id));
        setAmountPaid(cfg.packages[0].price_label);
      }
      if (user) {
        const mine = await api("/recharges/mine");
        setHistory(mine.items || []);
      }
    } catch (err) {
      setOffline(true);
      notify(errorText(err));
    }
  };

  useEffect(() => { load(); }, [user?.id]);
  useEffect(() => {
    if (user && !gameName) setGameName(user.gameName || user.username || "");
  }, [user]);

  const choosePackage = value => {
    setSelectedPkg(value);
    if (value === "custom") {
      setAmountPaid("");
    } else {
      const pkg = config?.packages?.find(p => String(p.id) === String(value));
      if (pkg) setAmountPaid(pkg.price_label);
    }
  };

  const onFileChange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify(pickLang(lang, R.imgLimit));
      return;
    }
    try {
      setVoucherDataUrl(await readFileAsDataUrl(file));
      setVoucherName(file.name);
    } catch (err) {
      notify(errorText(err));
    }
  };

  const submit = async e => {
    e.preventDefault();
    if (!voucherDataUrl) {
      notify(pickLang(lang, R.attachReceipt));
      return;
    }
    setBusy(true);
    try {
      const payload = {
        gameName,
        characterName,
        amountPaid,
        referenceCode,
        voucherImage: voucherDataUrl,
        ...(selectedPkg !== "custom"
          ? { packageId: Number(selectedPkg) }
          : { leavesRequested: leavesRequested ? Number(leavesRequested) : null })
      };
      const res = await api("/recharges", payload);
      setSentId(res.id);
      setReferenceCode("");
      setVoucherDataUrl("");
      setVoucherName("");
      notify(t.rechargeSent);
      await load();
    } catch (err) {
      notify(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (!config) return (
    <section className="inner-page section-wrap">
      <PageHeading label="HOJAS DE ALMA · QR" title={t.rechargeTitle} description={t.rechargeDesc} />
      {offline ? (
        <div className="info-card centered-card">
          <LockKeyhole size={32} />
          <h3>{pickLang(lang, R.offlineTitle)}</h3>
          <p>{pickLang(lang, R.offlineDesc)}</p>
        </div>
      ) : <p>{t.loading}…</p>}
    </section>
  );

  return (
    <section className="inner-page section-wrap">
      <PageHeading label="HOJAS DE ALMA · QR" title={t.rechargeTitle} description={t.rechargeDesc} />

      <div className="sla-banner info-card">
        <Clock size={22} />
        <div>
          <strong>{pickLang(lang, R.slaBanner).replace("{h}", String(config.slaHours))}</strong>
          <p>{text(config.instructions)}</p>
        </div>
      </div>

      <div className="recharge-layout">
        <div className="info-card qr-card">
          <span className="eyebrow"><QrCode size={14} /> {t.officialQr}</span>
          {config.hasQr ? (
            <img className="qr-preview" src={apiUrl("/public/qr")} alt="QR" />
          ) : (
            <p className="notice">{t.qrPending}</p>
          )}
          <div className="package-list">
            {config.packages.map(pkg => (
              <button
                type="button"
                key={pkg.id}
                className={"package-card" + (String(selectedPkg) === String(pkg.id) ? " active" : "")}
                onClick={() => choosePackage(String(pkg.id))}
              >
                <div>
                  <strong>{pkg[`label_${lang}`] || pkg.label_en || pkg.label_es}</strong>
                  <small><Sparkles size={12} /> {pkg.leaves}{pkg.bonus_leaves > 0 ? ` + ${pkg.bonus_leaves} bonus` : ""} {t.leavesUnit}</small>
                </div>
                <span className="package-price">{pkg.price_label}</span>
              </button>
            ))}
            <button
              type="button"
              className={"package-card" + (selectedPkg === "custom" ? " active" : "")}
              onClick={() => choosePackage("custom")}
            >
              <div>
                <strong>{t.customAmount}</strong>
                <small>{text(config.customRateHint)}</small>
              </div>
              <span className="package-price">±</span>
            </button>
          </div>
        </div>

        <div className="info-card">
          <h3>{t.sendVoucher}</h3>
          {!user ? (
            <div className="centered-card">
              <LockKeyhole size={28} />
              <p>{t.rechargeLoginNeed}</p>
              <button className="gold-button" onClick={() => setAuth("login")}>{t.login}</button>
            </div>
          ) : (
            <form className="stack-form" onSubmit={submit}>
              {sentId && (
                <div className="verify-success">
                  <CheckCircle2 size={28} />
                  <p>{t.rechargeSent} (#{sentId})</p>
                </div>
              )}
              <Field label={t.gameUsername} value={gameName} onChange={e => setGameName(e.target.value)} required minLength={3} maxLength={30} />
              <Field label={t.characterName} value={characterName} onChange={e => setCharacterName(e.target.value)} required minLength={2} maxLength={40} />
              <Field label={t.amountPaid} value={amountPaid} onChange={e => setAmountPaid(e.target.value)} required maxLength={60} placeholder="$10 USD / 70 Bs" />
              {selectedPkg === "custom" && (
                <Field label={t.leavesRequested} type="number" min={1} max={1000000} value={leavesRequested} onChange={e => setLeavesRequested(e.target.value)} placeholder="1000" />
              )}
              <Field label={t.referenceCode} value={referenceCode} onChange={e => setReferenceCode(e.target.value)} required minLength={2} maxLength={80} placeholder={pickLang(lang, R.refPlaceholder)} />
              <label className="field">
                <span>{t.voucherFile} ({pickLang(lang, R.voucherMax)})</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFileChange} required />
                {voucherName && <small>{voucherName}</small>}
              </label>
              {voucherDataUrl && <img className="voucher-thumb" src={voucherDataUrl} alt="" />}
              <button className="gold-button full" disabled={busy}>
                <Upload size={16} /> {busy ? t.loading : t.sendVoucher}
              </button>
            </form>
          )}
        </div>
      </div>

      {user && history.length > 0 && (
        <div className="info-card" style={{ marginTop: 28 }}>
          <h3>{t.rechargeHistory}</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>#</th><th>{t.characterName}</th><th>{t.amountPaid}</th><th>{t.leavesUnit}</th><th>{t.status}</th><th>{t.date}</th></tr>
              </thead>
              <tbody>
                {history.map(item => (
                  <tr key={item.id}>
                    <td>#{item.id}</td>
                    <td>{item.character_name} ({item.game_name})</td>
                    <td>{item.amount_paid}</td>
                    <td>{item.leaves_approved ?? item.leaves_requested ?? "—"}</td>
                    <td>
                      <span className={item.status === "approved" ? "verified-label" : item.status === "rejected" ? "error-message" : "pending-label"}>
                        {item.status === "approved" ? t.approved : item.status === "rejected" ? t.rejected : t.pending}
                      </span>
                      {item.admin_note && <small className="block-note">{item.admin_note}</small>}
                    </td>
                    <td>{new Date(item.created_at).toLocaleString(lang)}</td>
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
