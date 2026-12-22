import { randomBytes } from "node:crypto";

export const generateVoteRef = () => randomBytes(12).toString("hex");

const DEFAULT_VOTE_SITES = [
  {
    id: "gtop100",
    name: "GTop100",
    adapter_type: "gtop100",
    vote_url_template: "https://gtop100.com/topsites/Forsaken-World/sitedetails/TU-SERVER-ID?vote=1&pingUsername={ref}",
    user_param: "pingUsername",
    ip_param: "VoterIP",
    poll_url: "",
    reward_leaves: 50,
    cooldown_hours: 24,
    allowed_ips: "",
    sort_order: 1
  },
  {
    id: "topg",
    name: "TopG",
    adapter_type: "topg",
    vote_url_template: "https://topg.org/forsaken-world/in-TU-SERVER-ID-{ref}",
    user_param: "p_resp",
    ip_param: "ip",
    poll_url: "",
    reward_leaves: 50,
    cooldown_hours: 24,
    allowed_ips: "",
    sort_order: 2
  },
  {
    id: "xtremetop100",
    name: "XtremeTop100",
    adapter_type: "xtremetop100",
    vote_url_template: "https://www.xtremetop100.com/in.php?site=TU-SERVER-ID&postback={ref}",
    user_param: "custom",
    ip_param: "votingip",
    poll_url: "",
    reward_leaves: 50,
    cooldown_hours: 24,
    allowed_ips: "",
    sort_order: 3
  },
  {
    id: "arena100",
    name: "Arena-Top100",
    adapter_type: "arena100",
    vote_url_template: "https://www.arena-top100.com/index.php?a=in&u=TU-SERVER-ID&id={ref}",
    user_param: "userid",
    ip_param: "userip",
    poll_url: "",
    reward_leaves: 50,
    cooldown_hours: 24,
    allowed_ips: "",
    sort_order: 4
  },
  {
    id: "mmotop",
    name: "MMOTop",
    enabled: 0,
    adapter_type: "mmotop_poll",
    vote_url_template: "https://mmotop.ru/servers/TU-SERVER-ID/votes/new",
    user_param: "user",
    ip_param: "ip",
    poll_url: "",
    reward_leaves: 50,
    cooldown_hours: 24,
    allowed_ips: "",
    sort_order: 5
  }
];

const DEFAULT_RECHARGE_PACKAGES = [
  { label_es: "Paquete Explorador", label_en: "Explorer Pack", label_pt: "Pacote Explorador", label_ru: "Набор Исследователя", price_label: "$5 USD", leaves: 500, bonus_leaves: 50, sort_order: 1 },
  { label_es: "Paquete Guardián", label_en: "Guardian Pack", label_pt: "Pacote Guardião", label_ru: "Набор Стража", price_label: "$10 USD", leaves: 1000, bonus_leaves: 150, sort_order: 2 },
  { label_es: "Paquete Leyenda de Eyrda", label_en: "Eyrda Legend Pack", label_pt: "Pacote Lenda de Eyrda", label_ru: "Набор Легенды Эйрды", price_label: "$25 USD", leaves: 2500, bonus_leaves: 500, sort_order: 3 }
];

export const DEFAULT_RECHARGE_SETTINGS = {
  instructions: {
    es: "Escanea el código QR oficial, realiza tu transferencia y sube la captura del comprobante junto con el número de operación. El administrador verificará y acreditará tus Hojas de Alma manualmente en un plazo máximo de 1 hora.",
    en: "Scan the official QR code, complete your transfer and upload your receipt screenshot with the reference number. The administrator will manually verify and credit your Soul Leaves within a maximum of 1 hour.",
    pt: "Escaneie o código QR oficial, faça sua transferência e envie a captura do comprovante com o número da operação. O administrador verificará e creditará suas Folhas de Alma manualmente em até 1 hora.",
    ru: "Отсканируйте официальный QR-код, выполните перевод и загрузите скриншот квитанции с номером операции. Администратор проверит платёж и начислит Листья Души вручную в течение 1 часа."
  },
  customRateHint: {
    es: "Referencia orientativa: 100 Hojas de Alma por cada $1 USD (el administrador validará el monto final del comprobante).",
    en: "Reference rate: 100 Soul Leaves per $1 USD (the administrator will validate the final amount from the receipt).",
    pt: "Taxa de referência: 100 Folhas de Alma por cada $1 USD (o administrador validará o valor final do comprovante).",
    ru: "Ориентировочный курс: 100 Листьев Души за $1 USD (администратор проверит итоговую сумму по квитанции)."
  },
  slaHours: 1,
  notifyEmail: ""
};

export function initExtendedSchema(db) {
  const userCols = new Set(db.prepare("PRAGMA table_info(users)").all().map(c => c.name));
  if (!userCols.has("vote_ref")) db.exec("ALTER TABLE users ADD COLUMN vote_ref TEXT");
  if (!userCols.has("leaves_pending")) db.exec("ALTER TABLE users ADD COLUMN leaves_pending INTEGER NOT NULL DEFAULT 0");
  if (!userCols.has("leaves_delivered_total")) db.exec("ALTER TABLE users ADD COLUMN leaves_delivered_total INTEGER NOT NULL DEFAULT 0");
  if (!userCols.has("pending_email")) db.exec("ALTER TABLE users ADD COLUMN pending_email TEXT");

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_vote_ref ON users(vote_ref);

    CREATE TABLE IF NOT EXISTS vote_sites(
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      adapter_type TEXT NOT NULL DEFAULT 'generic_postback',
      vote_url_template TEXT NOT NULL,
      user_param TEXT NOT NULL DEFAULT 'user',
      ip_param TEXT NOT NULL DEFAULT 'ip',
      poll_url TEXT NOT NULL DEFAULT '',
      reward_leaves INTEGER NOT NULL DEFAULT 50,
      cooldown_hours INTEGER NOT NULL DEFAULT 24,
      postback_secret TEXT NOT NULL,
      allowed_ips TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS vote_logs(
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      site_id TEXT NOT NULL REFERENCES vote_sites(id) ON DELETE CASCADE,
      voter_ip TEXT,
      leaves_awarded INTEGER NOT NULL,
      delivery_status TEXT NOT NULL DEFAULT 'queued_for_realm',
      external_ref TEXT,
      created_at INTEGER NOT NULL,
      delivered_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_vote_logs_user_site ON vote_logs(user_id, site_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_vote_logs_ip_site ON vote_logs(voter_ip, site_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_vote_logs_ext_ref ON vote_logs(site_id, external_ref) WHERE external_ref IS NOT NULL;

    CREATE TABLE IF NOT EXISTS recharge_packages(
      id INTEGER PRIMARY KEY,
      label_es TEXT NOT NULL,
      label_en TEXT NOT NULL,
      label_pt TEXT NOT NULL DEFAULT '',
      label_ru TEXT NOT NULL DEFAULT '',
      label_es_src TEXT NOT NULL DEFAULT '',
      price_label TEXT NOT NULL,
      leaves INTEGER NOT NULL,
      bonus_leaves INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS recharge_requests(
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_name TEXT NOT NULL,
      character_name TEXT NOT NULL,
      package_id INTEGER REFERENCES recharge_packages(id) ON DELETE SET NULL,
      leaves_requested INTEGER,
      leaves_approved INTEGER,
      amount_paid TEXT NOT NULL,
      reference_code TEXT NOT NULL,
      voucher_path TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      reviewed_at INTEGER,
      reviewed_by INTEGER,
      delivered_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS drive_sync_queue(
      id INTEGER PRIMARY KEY,
      event_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      synced_at INTEGER
    );
  `);

  // Backfill vote_ref for any pre-existing users
  const missingRef = db.prepare("SELECT id FROM users WHERE vote_ref IS NULL OR vote_ref=''").all();
  const updateRef = db.prepare("UPDATE users SET vote_ref=? WHERE id=?");
  for (const row of missingRef) updateRef.run(generateVoteRef(), row.id);

  // Seed default vote sites if empty
  const siteCount = db.prepare("SELECT count(*) AS n FROM vote_sites").get().n;
  if (siteCount === 0) {
    const ins = db.prepare(`INSERT INTO vote_sites
      (id,name,enabled,adapter_type,vote_url_template,user_param,ip_param,poll_url,reward_leaves,cooldown_hours,postback_secret,allowed_ips,sort_order)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const s of DEFAULT_VOTE_SITES) {
      ins.run(s.id, s.name, s.enabled ?? 1, s.adapter_type, s.vote_url_template, s.user_param, s.ip_param, s.poll_url,
        s.reward_leaves, s.cooldown_hours, randomBytes(16).toString("hex"), s.allowed_ips, s.sort_order);
    }
  }

  // Migrate pre-existing recharge_packages tables to include pt/ru/es_src columns
  const pkgCols = new Set(db.prepare("PRAGMA table_info(recharge_packages)").all().map(c => c.name));
  if (!pkgCols.has("label_pt")) db.exec("ALTER TABLE recharge_packages ADD COLUMN label_pt TEXT NOT NULL DEFAULT ''");
  if (!pkgCols.has("label_ru")) db.exec("ALTER TABLE recharge_packages ADD COLUMN label_ru TEXT NOT NULL DEFAULT ''");
  if (!pkgCols.has("label_es_src")) {
    db.exec("ALTER TABLE recharge_packages ADD COLUMN label_es_src TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE recharge_packages SET label_es_src = label_es WHERE label_es_src = ''");
  }

  // Seed default recharge packages if empty
  const pkgCount = db.prepare("SELECT count(*) AS n FROM recharge_packages").get().n;
  if (pkgCount === 0) {
    const insPkg = db.prepare(`INSERT INTO recharge_packages(label_es,label_en,label_pt,label_ru,label_es_src,price_label,leaves,bonus_leaves,enabled,sort_order)
      VALUES(?,?,?,?,?,?,?,?,1,?)`);
    for (const p of DEFAULT_RECHARGE_PACKAGES) {
      insPkg.run(p.label_es, p.label_en, p.label_pt, p.label_ru, p.label_es, p.price_label, p.leaves, p.bonus_leaves, p.sort_order);
    }
  }

  // Seed default recharge settings in content table
  db.prepare("INSERT OR IGNORE INTO content VALUES('recharge_settings',?)").run(JSON.stringify(DEFAULT_RECHARGE_SETTINGS));
}

function sanitizePayload(value) {
  if (!value || typeof value !== "object") return value;
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (/pass|secret|token|cookie/i.test(k)) continue;
    clean[k] = v;
  }
  return clean;
}

export function enqueueDriveEvent(db, eventType, payload) {
  const safe = sanitizePayload(payload);
  return db.prepare("INSERT INTO drive_sync_queue(event_type,payload,status,attempts,last_error,created_at) VALUES(?,?,'pending',0,'',?)")
    .run(eventType, JSON.stringify(safe), Date.now()).lastInsertRowid;
}

const activeFlushes = new WeakMap();

export async function flushDriveQueue(db, { webhookUrl, webhookSecret, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  if (!webhookUrl) return { processed: 0, synced: 0, skipped: true };
  if (activeFlushes.has(db)) return activeFlushes.get(db);

  const run = (async () => {
    const pending = db.prepare("SELECT * FROM drive_sync_queue WHERE status='pending' ORDER BY id ASC LIMIT 25").all();
    let synced = 0;
    for (const row of pending) {
      try {
        const response = await fetchImpl(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            secret: webhookSecret || "",
            event_type: row.event_type,
            created_at: row.created_at,
            payload: JSON.parse(row.payload)
          })
        });
        const bodyText = (await response.text().catch(() => "")).trim();
        let appOk = response.ok;
        let appError = "";
        if (response.ok && bodyText) {
          try {
            const parsed = JSON.parse(bodyText);
            if (parsed && typeof parsed === "object" && "ok" in parsed && parsed.ok !== true) {
              appOk = false;
              appError = String(parsed.error || "APP_SCRIPT_REJECTED");
            }
          } catch {
            // Non-JSON plain "ok" response allowed only on 2xx
          }
        }
        if (appOk) {
          db.prepare("UPDATE drive_sync_queue SET status='synced', attempts=attempts+1, last_error='', synced_at=? WHERE id=?")
            .run(Date.now(), row.id);
          synced++;
        } else {
          const errDetail = appError || `HTTP ${response.status} ${bodyText}`.trim();
          db.prepare("UPDATE drive_sync_queue SET attempts=attempts+1, last_error=? WHERE id=?")
            .run(errDetail.slice(0, 200), row.id);
        }
      } catch (err) {
        db.prepare("UPDATE drive_sync_queue SET attempts=attempts+1, last_error=? WHERE id=?")
          .run(String(err?.message || "NETWORK_ERROR").slice(0, 200), row.id);
      }
    }
    return { processed: pending.length, synced };
  })();

  activeFlushes.set(db, run);
  try { return await run; }
  finally { activeFlushes.delete(db); }
}
