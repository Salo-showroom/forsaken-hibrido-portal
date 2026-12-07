import net from "node:net";
import { timingSafeEqual } from "node:crypto";

const VALID_ADAPTERS = new Set(["gtop100", "topg", "xtremetop100", "arena100", "mmotop_poll", "generic_postback"]);

function safeSecretEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function cleanIp(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return net.isIP(trimmed) ? trimmed : null;
}

export function isCallerIpAllowed(allowedIpsCsv, callerIp) {
  const list = String(allowedIpsCsv || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!list.length) return true;
  return list.includes(String(callerIp || "").trim());
}

export function parsePostback(site, queryParams, bodyParams = {}, headers = {}) {
  const params = { ...bodyParams, ...queryParams };
  const secret = String(params.secret || headers["x-vote-secret"] || "");
  const adapter = site.adapter_type || "generic_postback";

  let userRef = "";
  let voterIp = null;
  let externalRef = null;
  let successful = true;

  if (adapter === "topg") {
    userRef = String(params.p_resp || params[site.user_param] || "").trim();
    voterIp = cleanIp(params.ip || params[site.ip_param]);
    externalRef = params.vote_id ? String(params.vote_id) : null;
  } else if (adapter === "gtop100") {
    userRef = String(params.pingUsername || params.pingusername || params[site.user_param] || "").trim();
    voterIp = cleanIp(params.VoterIP || params.voterip || params[site.ip_param]);
    const okFlag = params.Successful ?? params.successful;
    if (okFlag !== undefined && !["0", "true", "1", "yes"].includes(String(okFlag).toLowerCase())) {
      successful = false;
    }
    // GTop100 uses Successful=0 for success and 1 for failed in some configs, or 1/true in others;
    // reject explicit failure flags like "false" or "failed" or when Reason is set.
    if (params.Reason || String(okFlag).toLowerCase() === "false" || String(okFlag).toLowerCase() === "failed") {
      successful = false;
    }
    externalRef = params.pingID ? String(params.pingID) : null;
  } else if (adapter === "xtremetop100") {
    userRef = String(params[site.user_param] || params.custom || params.postback || "").trim();
    voterIp = cleanIp(params[site.ip_param] || params.votingip || params.ip);
  } else if (adapter === "arena100") {
    userRef = String(params[site.user_param] || params.userid || params.id || "").trim();
    voterIp = cleanIp(params[site.ip_param] || params.userip || params.ip);
  } else {
    userRef = String(params[site.user_param] || params.user || params.ref || "").trim();
    voterIp = cleanIp(params[site.ip_param] || params.ip);
    externalRef = params.ref_id ? String(params.ref_id) : null;
  }

  return { successful, secret, userRef, voterIp, externalRef };
}

export function parseMmotopLog(text) {
  const entries = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split("\t").map(s => s.trim());
    if (parts.length < 4) continue;
    const [voteId, , ip, userRef] = parts;
    if (voteId && userRef) entries.push({ externalRef: voteId, voterIp: cleanIp(ip), userRef });
  }
  return entries;
}

export async function processVoteReward(db, { site, callerIp, queryParams, bodyParams, headers, deliverLeaves, inFlightDeliveries = new Set(), skipAuth = false }) {
  if (!site || !site.enabled) return { status: 404, body: { error: "VOTE_SITE_NOT_FOUND" } };

  const parsed = parsePostback(site, queryParams, bodyParams, headers);
  if (!skipAuth) {
    if (!safeSecretEqual(parsed.secret, site.postback_secret)) {
      return { status: 403, body: { error: "INVALID_POSTBACK_SECRET" } };
    }
    if (!isCallerIpAllowed(site.allowed_ips, callerIp)) {
      return { status: 403, body: { error: "POSTBACK_IP_FORBIDDEN" } };
    }
  }
  if (!parsed.successful || !parsed.userRef) {
    return { status: 200, body: { ok: true, credited: false, reason: "INVALID_VOTE_PAYLOAD" } };
  }

  const user = db.prepare("SELECT * FROM users WHERE (vote_ref=? OR username=?) AND verified=1")
    .get(parsed.userRef, parsed.userRef);
  if (!user) {
    return { status: 200, body: { ok: true, credited: false, reason: "USER_NOT_FOUND" } };
  }

  const now = Date.now();
  const windowStart = now - (Number(site.cooldown_hours || 24) * 3600000);
  const leaves = Number(site.reward_leaves || 0);
  let logId = null;

  // Atomic check + reserve inside BEGIN IMMEDIATE BEFORE any async deliverLeaves call
  db.exec("BEGIN IMMEDIATE");
  try {
    if (parsed.externalRef) {
      const dupRef = db.prepare("SELECT id FROM vote_logs WHERE site_id=? AND external_ref=?").get(site.id, parsed.externalRef);
      if (dupRef) {
        db.exec("ROLLBACK");
        return { status: 200, body: { ok: true, credited: false, reason: "DUPLICATE_REF" } };
      }
    }
    const recentUser = db.prepare("SELECT id FROM vote_logs WHERE user_id=? AND site_id=? AND created_at>? LIMIT 1")
      .get(user.id, site.id, windowStart);
    if (recentUser) {
      db.exec("ROLLBACK");
      return { status: 200, body: { ok: true, credited: false, reason: "COOLDOWN_ACCOUNT" } };
    }
    // Strictly use payload voterIp (never callerIp / CF-Connecting-IP!)
    if (parsed.voterIp) {
      const recentIp = db.prepare("SELECT id FROM vote_logs WHERE voter_ip=? AND site_id=? AND created_at>? LIMIT 1")
        .get(parsed.voterIp, site.id, windowStart);
      if (recentIp) {
        db.exec("ROLLBACK");
        return { status: 200, body: { ok: true, credited: false, reason: "COOLDOWN_IP" } };
      }
    }

    logId = Number(db.prepare(`INSERT INTO vote_logs(user_id,site_id,voter_ip,leaves_awarded,delivery_status,external_ref,created_at,delivered_at)
      VALUES(?,?,?,?,'queued_for_realm',?,?,NULL)`)
      .run(user.id, site.id, parsed.voterIp, leaves, parsed.externalRef, now).lastInsertRowid);
    db.prepare("UPDATE users SET leaves_pending=leaves_pending+? WHERE id=?").run(leaves, user.id);
    db.exec("COMMIT");
  } catch (err) {
    try { db.exec("ROLLBACK"); } catch {}
    if (String(err?.message || "").includes("UNIQUE")) {
      return { status: 200, body: { ok: true, credited: false, reason: "DUPLICATE_REF" } };
    }
    throw err;
  }

  // Attempt immediate delivery with concurrency guard so syncQueuedRewards cannot double-deliver
  let deliveryStatus = "queued_for_realm";
  const game = db.prepare("SELECT game_id, game_name FROM game_profiles WHERE user_id=?").get(user.id);
  const lockKey = `vote:${logId}`;
  if (deliverLeaves && game?.game_id && !inFlightDeliveries.has(lockKey)) {
    inFlightDeliveries.add(lockKey);
    try {
      const outcome = await deliverLeaves({
        gameId: game.game_id,
        gameName: game.game_name,
        leaves,
        reason: `vote:${site.id}`,
        ref: parsed.externalRef || `vote-log-${logId}`
      });
      if (outcome?.delivered) {
        db.exec("BEGIN IMMEDIATE");
        try {
          const upd = db.prepare("UPDATE vote_logs SET delivery_status='delivered', delivered_at=? WHERE id=? AND delivery_status='queued_for_realm'")
            .run(Date.now(), logId);
          if (upd.changes > 0) {
            db.prepare("UPDATE users SET leaves_pending=MAX(0, leaves_pending-?), leaves_delivered_total=leaves_delivered_total+? WHERE id=?")
              .run(leaves, leaves, user.id);
          }
          db.exec("COMMIT");
          deliveryStatus = "delivered";
        } catch {
          try { db.exec("ROLLBACK"); } catch {}
        }
      }
    } catch {
      deliveryStatus = "queued_for_realm";
    } finally {
      inFlightDeliveries.delete(lockKey);
    }
  }

  return { status: 200, body: { ok: true, credited: true, leaves, deliveryStatus } };
}

export async function pollMmotopSites(db, { deliverLeaves, inFlightDeliveries = new Set(), fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const sites = db.prepare("SELECT * FROM vote_sites WHERE enabled=1 AND adapter_type='mmotop_poll' AND poll_url<>''").all();
  let polled = 0, credited = 0;
  for (const site of sites) {
    polled++;
    try {
      const res = await fetchImpl(site.poll_url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) continue;
      const entries = parseMmotopLog(await res.text());
      for (const entry of entries) {
        const out = await processVoteReward(db, {
          site,
          callerIp: "127.0.0.1",
          queryParams: { user: entry.userRef, ip: entry.voterIp || "", ref_id: entry.externalRef },
          bodyParams: {},
          headers: {},
          deliverLeaves,
          inFlightDeliveries,
          skipAuth: true
        });
        if (out?.body?.credited) credited++;
      }
    } catch {
      // Transient MMOTop poll failure ignored until next interval
    }
  }
  return { polled, credited };
}

export function getPlayerVoteSites(db, user) {
  const sites = db.prepare("SELECT * FROM vote_sites WHERE enabled=1 ORDER BY sort_order ASC, id ASC").all();
  const ref = user?.vote_ref || user?.username || "";
  const now = Date.now();
  return sites.map(s => {
    const last = user
      ? db.prepare("SELECT created_at FROM vote_logs WHERE user_id=? AND site_id=? ORDER BY created_at DESC LIMIT 1").get(user.id, s.id)
      : null;
    const cooldownMs = Number(s.cooldown_hours || 24) * 3600000;
    const nextVoteAt = last && (last.created_at + cooldownMs > now) ? last.created_at + cooldownMs : 0;
    const voteUrl = ref
      ? s.vote_url_template.replaceAll("{ref}", encodeURIComponent(ref)).replaceAll("{user}", encodeURIComponent(user.username))
      : s.vote_url_template;
    return {
      id: s.id,
      name: s.name,
      adapterType: s.adapter_type,
      rewardLeaves: s.reward_leaves,
      cooldownHours: s.cooldown_hours,
      voteUrl,
      nextVoteAt
    };
  });
}

export function updateVoteSites(db, sitesInput) {
  if (!Array.isArray(sitesInput) || sitesInput.length === 0 || sitesInput.length > 20) {
    throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
  }
  const stmt = db.prepare(`INSERT INTO vote_sites
    (id,name,enabled,adapter_type,vote_url_template,user_param,ip_param,poll_url,reward_leaves,cooldown_hours,postback_secret,allowed_ips,sort_order)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name, enabled=excluded.enabled, adapter_type=excluded.adapter_type,
      vote_url_template=excluded.vote_url_template, user_param=excluded.user_param,
      ip_param=excluded.ip_param, poll_url=excluded.poll_url, reward_leaves=excluded.reward_leaves,
      cooldown_hours=excluded.cooldown_hours, postback_secret=excluded.postback_secret,
      allowed_ips=excluded.allowed_ips, sort_order=excluded.sort_order`);

  db.exec("BEGIN IMMEDIATE");
  try {
    sitesInput.forEach((s, i) => {
      const id = String(s.id || "").trim().toLowerCase();
      if (!/^[a-z0-9_-]{2,30}$/.test(id)) throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
      const name = String(s.name || "").trim();
      const adapter = VALID_ADAPTERS.has(s.adapter_type) ? s.adapter_type : "generic_postback";
      const tpl = String(s.vote_url_template || "").trim();
      if (!name || name.length > 60 || !/^https?:\/\//.test(tpl)) throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
      const pollUrl = String(s.poll_url || "").trim();
      if (pollUrl && !/^https?:\/\//.test(pollUrl)) throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
      const reward = Math.max(1, Math.min(100000, Number(s.reward_leaves || 50) | 0));
      const cooldown = Math.max(1, Math.min(168, Number(s.cooldown_hours || 24) | 0));
      const secret = String(s.postback_secret || "").trim();
      if (secret.length < 8 || secret.length > 128) throw Object.assign(Error("INVALID_CONTENT"), { status: 400 });
      stmt.run(
        id, name, s.enabled ? 1 : 0, adapter, tpl,
        String(s.user_param || "user").trim().slice(0, 40),
        String(s.ip_param || "ip").trim().slice(0, 40),
        pollUrl, reward, cooldown, secret,
        String(s.allowed_ips || "").trim().slice(0, 500),
        Number.isFinite(Number(s.sort_order)) ? Number(s.sort_order) : i + 1
      );
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export async function syncQueuedRewards(db, deliverLeaves, inFlightDeliveries = new Set()) {
  if (!deliverLeaves) return { deliveredCount: 0, remainingVotes: 0, remainingRecharges: 0 };
  let deliveredCount = 0;

  // 1) Sync queued votes ONLY to users with verified game_profiles.game_id
  const queuedVotes = db.prepare(`
    SELECT v.id, v.user_id, v.site_id, v.leaves_awarded, g.game_id, g.game_name
    FROM vote_logs v
    JOIN game_profiles g ON g.user_id = v.user_id
    WHERE v.delivery_status = 'queued_for_realm' AND g.game_id IS NOT NULL
    ORDER BY v.id ASC LIMIT 100
  `).all();

  for (const row of queuedVotes) {
    const lockKey = `vote:${row.id}`;
    if (inFlightDeliveries.has(lockKey)) continue;
    inFlightDeliveries.add(lockKey);
    try {
      const out = await deliverLeaves({
        gameId: row.game_id, gameName: row.game_name, leaves: row.leaves_awarded,
        reason: `vote:${row.site_id}`, ref: `vote-log-${row.id}`
      }).catch(() => ({ delivered: false }));
      if (out?.delivered) {
        db.exec("BEGIN IMMEDIATE");
        try {
          const res = db.prepare("UPDATE vote_logs SET delivery_status='delivered', delivered_at=? WHERE id=? AND delivery_status='queued_for_realm'")
            .run(Date.now(), row.id);
          if (res.changes > 0) {
            db.prepare("UPDATE users SET leaves_pending=MAX(0, leaves_pending-?), leaves_delivered_total=leaves_delivered_total+? WHERE id=?")
              .run(row.leaves_awarded, row.leaves_awarded, row.user_id);
            deliveredCount++;
          }
          db.exec("COMMIT");
        } catch (err) { db.exec("ROLLBACK"); throw err; }
      }
    } finally {
      inFlightDeliveries.delete(lockKey);
    }
  }

  // 2) Sync queued approved recharges using the admin-verified game_name (and game_id if linked)
  const queuedRecharges = db.prepare(`
    SELECT r.id, r.user_id, r.game_name, r.leaves_approved, g.game_id
    FROM recharge_requests r
    LEFT JOIN game_profiles g ON g.user_id = r.user_id
    WHERE r.status = 'approved' AND r.delivery_status = 'queued_for_realm' AND r.leaves_approved > 0
    ORDER BY r.id ASC LIMIT 100
  `).all();

  for (const row of queuedRecharges) {
    const lockKey = `recharge:${row.id}`;
    if (inFlightDeliveries.has(lockKey)) continue;
    inFlightDeliveries.add(lockKey);
    try {
      const out = await deliverLeaves({
        gameId: row.game_id || null, gameName: row.game_name, leaves: row.leaves_approved,
        reason: "recharge_qr", ref: `recharge-${row.id}`
      }).catch(() => ({ delivered: false }));
      if (out?.delivered) {
        db.exec("BEGIN IMMEDIATE");
        try {
          const res = db.prepare("UPDATE recharge_requests SET delivery_status='delivered', delivered_at=? WHERE id=? AND delivery_status='queued_for_realm'")
            .run(Date.now(), row.id);
          if (res.changes > 0) {
            db.prepare("UPDATE users SET leaves_pending=MAX(0, leaves_pending-?), leaves_delivered_total=leaves_delivered_total+? WHERE id=?")
              .run(row.leaves_approved, row.leaves_approved, row.user_id);
            deliveredCount++;
          }
          db.exec("COMMIT");
        } catch (err) { db.exec("ROLLBACK"); throw err; }
      }
    } finally {
      inFlightDeliveries.delete(lockKey);
    }
  }

  const remainingVotes = db.prepare("SELECT count(*) AS n FROM vote_logs WHERE delivery_status='queued_for_realm'").get().n;
  const remainingRecharges = db.prepare("SELECT count(*) AS n FROM recharge_requests WHERE status='approved' AND delivery_status='queued_for_realm'").get().n;
  return { deliveredCount, remainingVotes, remainingRecharges };
}
