import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { saveImageToDir, hasQrImage } from "./media-utils.mjs";
import { DEFAULT_RECHARGE_SETTINGS, enqueueDriveEvent } from "./portal-store.mjs";
import { fillLocalizedMap } from "./translator.mjs";

export function readRechargeSettings(db) {
  const row = db.prepare("SELECT value FROM content WHERE key='recharge_settings'").get();
  if (!row) return structuredClone(DEFAULT_RECHARGE_SETTINGS);
  try { return { ...DEFAULT_RECHARGE_SETTINGS, ...JSON.parse(row.value) }; }
  catch { return structuredClone(DEFAULT_RECHARGE_SETTINGS); }
}

export async function getRechargeConfig(db, dataDir, isAdmin = false) {
  const settings = readRechargeSettings(db);
  const packages = db.prepare(
    isAdmin
      ? "SELECT * FROM recharge_packages ORDER BY sort_order ASC, id ASC"
      : "SELECT * FROM recharge_packages WHERE enabled=1 ORDER BY sort_order ASC, id ASC"
  ).all();
  return {
    hasQr: await hasQrImage(dataDir),
    instructions: settings.instructions,
    customRateHint: settings.customRateHint,
    slaHours: Number(settings.slaHours || 1),
    ...(isAdmin ? { notifyEmail: settings.notifyEmail || "" } : {}),
    packages
  };
}

export async function updateRechargeConfig(db, input, translateOptions = {}) {
  if (!input || typeof input !== "object") throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
  const prev = readRechargeSettings(db);
  const instructions = await fillLocalizedMap(input.instructions || prev.instructions, prev.instructions, translateOptions);
  const customRateHint = await fillLocalizedMap(input.customRateHint || prev.customRateHint, prev.customRateHint, translateOptions);
  const nextSettings = {
    instructions: {
      es: instructions.es.slice(0, 1500),
      en: instructions.en.slice(0, 1500),
      pt: instructions.pt.slice(0, 1500),
      ru: instructions.ru.slice(0, 1500)
    },
    customRateHint: {
      es: customRateHint.es.slice(0, 400),
      en: customRateHint.en.slice(0, 400),
      pt: customRateHint.pt.slice(0, 400),
      ru: customRateHint.ru.slice(0, 400)
    },
    slaHours: Math.max(1, Math.min(24, Number(input.slaHours || 1) | 0)),
    notifyEmail: String(input.notifyEmail ?? prev.notifyEmail ?? "").trim().toLowerCase()
  };
  if (nextSettings.notifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextSettings.notifyEmail)) {
    throw Object.assign(Error("INVALID_EMAIL"), { status: 400 });
  }

  let preparedPackages = null;
  if (Array.isArray(input.packages)) {
    if (input.packages.length > 20) throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
    const prevRows = db.prepare("SELECT * FROM recharge_packages ORDER BY sort_order ASC, id ASC").all();
    const prevById = new Map(prevRows.map(r => [Number(r.id), r]));
    preparedPackages = [];
    for (let idx = 0; idx < input.packages.length; idx++) {
      const p = input.packages[idx];
      const labelEs = String(p.label_es || "").trim();
      const priceLabel = String(p.price_label || "").trim();
      const leaves = Math.max(1, Math.min(1000000, Number(p.leaves || 0) | 0));
      const bonus = Math.max(0, Math.min(1000000, Number(p.bonus_leaves || 0) | 0));
      if (!labelEs || !priceLabel) throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
      const prevRow = (p.id != null ? prevById.get(Number(p.id)) : null) || null;
      const prevMap = prevRow ? {
        es: prevRow.label_es_src || prevRow.label_es,
        en: prevRow.label_en,
        pt: prevRow.label_pt,
        ru: prevRow.label_ru
      } : null;
      const labels = await fillLocalizedMap({
        es: labelEs,
        en: p.label_en ?? "",
        pt: p.label_pt ?? "",
        ru: p.label_ru ?? ""
      }, prevMap, translateOptions);
      preparedPackages.push({
        label_es: labels.es.slice(0, 80),
        label_en: labels.en.slice(0, 80),
        label_pt: labels.pt.slice(0, 80),
        label_ru: labels.ru.slice(0, 80),
        label_es_src: labels.es.slice(0, 80),
        price_label: priceLabel.slice(0, 60),
        leaves,
        bonus_leaves: bonus,
        enabled: p.enabled === false || p.enabled === 0 ? 0 : 1,
        sort_order: idx + 1
      });
    }
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT INTO content(key,value) VALUES('recharge_settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .run(JSON.stringify(nextSettings));
    if (preparedPackages) {
      db.prepare("DELETE FROM recharge_packages").run();
      const ins = db.prepare(`INSERT INTO recharge_packages(label_es,label_en,label_pt,label_ru,label_es_src,price_label,leaves,bonus_leaves,enabled,sort_order)
        VALUES(?,?,?,?,?,?,?,?,?,?)`);
      for (const p of preparedPackages) {
        ins.run(p.label_es, p.label_en, p.label_pt, p.label_ru, p.label_es_src, p.price_label, p.leaves, p.bonus_leaves, p.enabled, p.sort_order);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export async function createRechargeRequest(db, { user, input, dataDir, mailDir, transport, smtpFrom, adminNotifyEmail, triggerDriveSync }) {
  const gameName = String(input.gameName || "").trim();
  const characterName = String(input.characterName || "").trim();
  const amountPaid = String(input.amountPaid || "").trim();
  const referenceCode = String(input.referenceCode || "").trim();
  if (gameName.length < 3 || gameName.length > 30 || characterName.length < 2 || characterName.length > 40 ||
      amountPaid.length < 1 || amountPaid.length > 60 || referenceCode.length < 2 || referenceCode.length > 80) {
    throw Object.assign(Error("INVALID_RECHARGE"), { status: 400 });
  }

  let packageId = null;
  let leavesRequested = null;
  if (input.packageId) {
    const pkg = db.prepare("SELECT * FROM recharge_packages WHERE id=? AND enabled=1").get(Number(input.packageId));
    if (!pkg) throw Object.assign(Error("INVALID_RECHARGE"), { status: 400 });
    packageId = pkg.id;
    leavesRequested = Number(pkg.leaves) + Number(pkg.bonus_leaves || 0);
  } else if (input.leavesRequested !== undefined && input.leavesRequested !== null && input.leavesRequested !== "") {
    const n = Number(input.leavesRequested);
    if (!Number.isFinite(n) || n < 1 || n > 1000000) throw Object.assign(Error("INVALID_RECHARGE"), { status: 400 });
    leavesRequested = Math.floor(n);
  }

  // Validate image by magic bytes BEFORE touching DB or filesystem
  const saved = await saveImageToDir(join(dataDir, "vouchers"), input.voucherImage, "voucher-");
  const now = Date.now();
  let id;

  db.exec("BEGIN IMMEDIATE");
  try {
    id = Number(db.prepare(`INSERT INTO recharge_requests
      (user_id,game_name,character_name,package_id,leaves_requested,amount_paid,reference_code,voucher_path,status,admin_note,delivery_status,created_at)
      VALUES(?,?,?,?,?,?,?,?,'pending','','pending',?)`)
      .run(user.id, gameName, characterName, packageId, leavesRequested, amountPaid, referenceCode, saved.filename, now).lastInsertRowid);
    enqueueDriveEvent(db, "recharge_submitted", {
      rechargeId: id, username: user.username, gameName, characterName, amountPaid, referenceCode,
      leavesRequested, status: "pending"
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const settings = readRechargeSettings(db);
  const adminRow = db.prepare("SELECT email FROM users WHERE role='admin' LIMIT 1").get();
  const recipient = adminNotifyEmail || settings.notifyEmail || adminRow?.email || "";
  const deadlineIso = new Date(now + Number(settings.slaHours || 1) * 3600000).toISOString();
  const subject = `[Voucher #${id}] Recarga QR de ${user.username} (${amountPaid}) · Ref: ${referenceCode}`;
  const text = [
    `Nueva solicitud de recarga QR #${id}`,
    `Usuario portal: ${user.username} (${user.email})`,
    `Cuenta de juego: ${gameName}`,
    `Personaje: ${characterName}`,
    `Monto pagado: ${amountPaid}`,
    `Referencia / Operación: ${referenceCode}`,
    `Hojas solicitadas: ${leavesRequested ?? "Personalizado"}`,
    `Plazo máximo de atención (${settings.slaHours || 1}h): ${deadlineIso}`,
    `Revisa y aprueba en tu Panel de Administración -> Recargas QR y Vouchers.`
  ].join("\n");

  if (transport && recipient) {
    await transport.sendMail({
      from: smtpFrom,
      to: recipient,
      subject,
      text,
      attachments: [{ filename: saved.filename, content: saved.buffer, contentType: saved.mime }]
    }).catch(() => {});
  } else if (mailDir) {
    await writeFile(join(mailDir, `voucher-${id}-${now}.json`), JSON.stringify({
      email: recipient || "admin@local", subject, link: "#admin", kind: "voucher", text, created_at: now
    })).catch(() => {});
  }

  triggerDriveSync?.();
  return { id, status: "pending", createdAt: now };
}

export async function reviewRechargeRequest(db, { id, adminUser, input, deliverLeaves, inFlightDeliveries = new Set(), transport, smtpFrom, mailDir, triggerDriveSync }) {
  const action = String(input.action || "").trim().toLowerCase();
  if (!["approve", "reject"].includes(action)) throw Object.assign(Error("INVALID_RECHARGE"), { status: 400 });
  const adminNote = String(input.adminNote || "").trim().slice(0, 400);

  const row = db.prepare("SELECT r.*, u.username, u.email FROM recharge_requests r JOIN users u ON u.id=r.user_id WHERE r.id=?").get(Number(id));
  if (!row) throw Object.assign(Error("NOT_FOUND"), { status: 404 });
  if (row.status !== "pending") throw Object.assign(Error("ALREADY_REVIEWED"), { status: 409 });

  let leavesApproved = 0;
  let finalGameName = row.game_name;
  let deliveryStatus = "rejected";
  let deliveredAt = null;

  if (action === "approve") {
    const n = Number(input.leavesApproved ?? row.leaves_requested ?? 0);
    if (!Number.isFinite(n) || n < 1 || n > 1000000) throw Object.assign(Error("INVALID_RECHARGE"), { status: 400 });
    leavesApproved = Math.floor(n);
    if (typeof input.gameName === "string" && input.gameName.trim()) {
      finalGameName = input.gameName.trim().slice(0, 30);
    }
    deliveryStatus = "queued_for_realm";
  }

  const now = Date.now();
  // Lock & atomically transition pending -> approved/rejected FIRST to prevent double-review races
  db.exec("BEGIN IMMEDIATE");
  try {
    const check = db.prepare("SELECT status FROM recharge_requests WHERE id=?").get(row.id);
    if (!check || check.status !== "pending") {
      db.exec("ROLLBACK");
      throw Object.assign(Error("ALREADY_REVIEWED"), { status: 409 });
    }
    db.prepare(`UPDATE recharge_requests
      SET status=?, leaves_approved=?, game_name=?, admin_note=?, delivery_status=?, reviewed_at=?, reviewed_by=?
      WHERE id=? AND status='pending'`)
      .run(action === "approve" ? "approved" : "rejected", leavesApproved, finalGameName, adminNote, deliveryStatus, now, adminUser.id, row.id);
    if (action === "approve") {
      db.prepare("UPDATE users SET leaves_pending=leaves_pending+? WHERE id=?").run(leavesApproved, row.user_id);
    }
    enqueueDriveEvent(db, "recharge_reviewed", {
      rechargeId: row.id, username: row.username, gameName: finalGameName, characterName: row.character_name,
      amountPaid: row.amount_paid, referenceCode: row.reference_code, leavesRequested: row.leaves_requested,
      leavesApproved, status: action === "approve" ? "approved" : "rejected", adminNote
    });
    db.exec("COMMIT");
  } catch (err) {
    try { db.exec("ROLLBACK"); } catch {}
    throw err;
  }

  // Attempt immediate realm delivery if approved and deliverLeaves is live (locked against syncQueuedRewards)
  const lockKey = `recharge:${row.id}`;
  if (action === "approve" && deliverLeaves && !inFlightDeliveries.has(lockKey)) {
    inFlightDeliveries.add(lockKey);
    try {
      const game = db.prepare("SELECT game_id FROM game_profiles WHERE user_id=?").get(row.user_id);
      const out = await deliverLeaves({
        gameId: game?.game_id || null, gameName: finalGameName, leaves: leavesApproved,
        reason: "recharge_qr", ref: `recharge-${row.id}`
      }).catch(() => ({ delivered: false }));
      if (out?.delivered) {
        deliveredAt = Date.now();
        deliveryStatus = "delivered";
        db.exec("BEGIN IMMEDIATE");
        try {
          const res = db.prepare("UPDATE recharge_requests SET delivery_status='delivered', delivered_at=? WHERE id=? AND delivery_status='queued_for_realm'")
            .run(deliveredAt, row.id);
          if (res.changes > 0) {
            db.prepare("UPDATE users SET leaves_pending=MAX(0, leaves_pending-?), leaves_delivered_total=leaves_delivered_total+? WHERE id=?")
              .run(leavesApproved, leavesApproved, row.user_id);
          }
          db.exec("COMMIT");
        } catch {
          try { db.exec("ROLLBACK"); } catch {}
        }
      }
    } finally {
      inFlightDeliveries.delete(lockKey);
    }
  }

  // Notify player by email
  const subject = action === "approve"
    ? `Recarga #${row.id} aprobada (+${leavesApproved} Hojas de Alma) · Forsaken Híbrido`
    : `Recarga #${row.id} rechazada · Forsaken Híbrido`;
  const text = action === "approve"
    ? `Tu recarga #${row.id} (Ref: ${row.reference_code}) fue aprobada por el administrador.\nCuenta destino: ${finalGameName}\nHojas de Alma asignadas: ${leavesApproved}\nEstado de entrega: ${deliveryStatus === "delivered" ? "Acreditadas en el juego" : "En saldo del portal (pendiente de sincronización con el reino)"}\n${adminNote ? "Nota: " + adminNote : ""}`
    : `Tu recarga #${row.id} (Ref: ${row.reference_code}) no pudo ser aprobada.\n${adminNote ? "Motivo: " + adminNote : "Contacta al administrador en Discord o vuelve a enviar un comprobante legible."}`;

  if (transport && row.email) {
    await transport.sendMail({ from: smtpFrom, to: row.email, subject, text }).catch(() => {});
  } else if (mailDir) {
    await writeFile(join(mailDir, `recharge-reply-${row.id}-${now}.json`), JSON.stringify({
      email: row.email, subject, link: "#recharge", kind: "recharge-reply", text, created_at: now
    })).catch(() => {});
  }

  triggerDriveSync?.();
  return { ok: true, id: row.id, status: action === "approve" ? "approved" : "rejected", leavesApproved, deliveryStatus };
}
