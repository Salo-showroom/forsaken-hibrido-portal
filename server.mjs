import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, mkdir, writeFile, stat } from "node:fs/promises";
import { resolve, dirname, extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";
import nodemailer from "nodemailer";
import { createRealmConnector, createLeavesDeliverer, gameName, gamePassword } from "./game-accounts.mjs";
import { initExtendedSchema, generateVoteRef, enqueueDriveEvent, flushDriveQueue } from "./portal-store.mjs";
import { processVoteReward, getPlayerVoteSites, updateVoteSites, syncQueuedRewards, pollMmotopSites } from "./vote-service.mjs";
import { saveQrImage, readQrImage, saveImageToDir } from "./media-utils.mjs";
import { getRechargeConfig, updateRechargeConfig, createRechargeRequest, reviewRechargeRequest } from "./recharge-service.mjs";
import { createGuildEmblemManager } from "./guild-emblems-service.mjs";
import { SUPPORTED_LANGS, TARGET_LANGS, translateText, fillLocalizedMap } from "./translator.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const hash = value => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("hex");
const passwordHash = password => {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
};
const passwordMatches = (password, stored) => {
  const [salt, expected] = stored.split(":");
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(expected, "hex"));
};
const initialContent = {
  title: "Forsaken Híbrido",
  headline: {
    es: "Dos mundos.\nUn nuevo destino.",
    en: "Two worlds.\nOne new destiny.",
    pt: "Dois mundos.\nUm novo destino.",
    ru: "Два мира.\nНовая судьба."
  },
  description: {
    es: "La magia de Eyrda y el legado de Lineage II se encuentran. Elige tu raza, reúne a tus aliados y escribe una historia que sea tuya.",
    en: "The magic of Eyrda meets the legacy of Lineage II. Choose your race, gather your allies and write a story of your own.",
    pt: "A magia de Eyrda encontra o legado de Lineage II. Escolha sua raça, reúna seus aliados e escreva sua própria história.",
    ru: "Магия Эйрды встречается с наследием Lineage II. Выберите расу, соберите союзников и напишите свою историю."
  },
  downloads: [
    {
      id: "client-gdrive",
      label: {
        es: "Cliente Completo (Google Drive — 4 partes)",
        en: "Full Client (Google Drive — 4 parts)",
        pt: "Cliente Completo (Google Drive — 4 partes)",
        ru: "Полный клиент (Google Drive — 4 части)"
      },
      url: "https://drive.google.com/drive/folders/1grTrw6YBLv-UoPB6w37kdmCwRbs6WdOF?usp=sharing"
    }
  ],
  discord: "",
  videos: [],
  news: [
    {
      id: "welcome",
      category: { es: "EL REINO", en: "THE REALM", pt: "O REINO", ru: "МИР" },
      title: {
        es: "Un nuevo hogar para tu próxima aventura",
        en: "A new home for your next adventure",
        pt: "Um novo lar para sua próxima aventura",
        ru: "Новый дом для вашего следующего приключения"
      },
      text: {
        es: "Descubre las razas de Lineage II en el mundo de Forsaken. Planifica tus talentos y prepara tu llegada a Eyrda.",
        en: "Discover Lineage II races in the world of Forsaken. Plan your talents and prepare for your arrival in Eyrda.",
        pt: "Descubra as raças de Lineage II no mundo de Forsaken. Planeje seus talentos e prepare sua chegada a Eyrda.",
        ru: "Откройте расы Lineage II в мире Forsaken. Планируйте таланты и готовьтесь к прибытию в Эйрду."
      },
      date: "2026-11-14",
      image: "realm"
    },
    {
      id: "talents",
      category: { es: "GUÍAS", en: "GUIDES", pt: "GUIAS", ru: "ГАЙДЫ" },
      title: {
        es: "Tu personaje, tu manera de jugar",
        en: "Your character, your way to play",
        pt: "Seu personagem, seu jeito de jogar",
        ru: "Ваш персонаж, ваш стиль игры"
      },
      text: {
        es: "Prueba combinaciones en la calculadora y comparte tu build con tus compañeros antes de asignar tus puntos.",
        en: "Try combinations in the calculator and share your build with your party before assigning your points.",
        pt: "Teste combinações na calculadora e compartilhe sua build com seus aliados antes de distribuir seus pontos.",
        ru: "Проверяйте комбинации в калькуляторе и делитесь билдом с союзниками до распределения очков."
      },
      date: "2026-11-14",
      image: "talents"
    }
  ]
};

export async function createPortal(options = {}) {
  const dataDir = resolve(options.dataDir || process.env.DATA_DIR || join(ROOT, "data"));
  const updatesDir = resolve(options.updatesDir || process.env.UPDATES_DIR || join(ROOT, "updates"));
  await mkdir(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, "portal.sqlite"));
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  db.exec(`CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL,
    email TEXT UNIQUE COLLATE NOCASE NOT NULL, password TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL DEFAULT 'player',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tokens(
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions(
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS game_profiles(
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    web_ref TEXT UNIQUE NOT NULL, legacy INTEGER NOT NULL DEFAULT 0,
    approved_id INTEGER UNIQUE, approved_name TEXT UNIQUE COLLATE NOCASE,
    game_id INTEGER UNIQUE, game_name TEXT UNIQUE COLLATE NOCASE
  );
  CREATE TABLE IF NOT EXISTS content(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS builds(
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, profile TEXT NOT NULL, ranks TEXT NOT NULL, created_at INTEGER NOT NULL
  );`);
  db.prepare("INSERT OR IGNORE INTO content VALUES('site',?)").run(JSON.stringify(initialContent));
  initExtendedSchema(db);
  const origin = options.origin || process.env.PUBLIC_URL || "http://127.0.0.1:4177";
  const mailMode = options.mailMode || process.env.MAIL_MODE || "local";
  const secure = new URL(origin).protocol === "https:";
  const production = options.production ?? (process.env.NODE_ENV === "production");
  const trustLoopbackProxy = options.trustLoopbackProxy ?? (process.env.TRUST_LOOPBACK_PROXY === "true");
  const allowPortalOnlyReg = options.allowPortalOnlyReg ?? (process.env.ALLOW_PORTAL_ONLY_REG === "true");
  const requireEmailVerification = options.requireEmailVerification ?? (process.env.REQUIRE_EMAIL_VERIFICATION !== "false");
  const corsOrigins = new Set(String(options.corsOrigins ?? process.env.CORS_ORIGINS ?? "").split(",").map(s => s.trim()).filter(Boolean));
  const driveConfig = {
    webhookUrl: options.driveWebhookUrl ?? process.env.DRIVE_WEBHOOK_URL ?? "",
    webhookSecret: options.driveWebhookSecret ?? process.env.DRIVE_WEBHOOK_SECRET ?? "",
    fetchImpl: options.driveFetch || fetch
  };
  const triggerDriveSync = () => flushDriveQueue(db, driveConfig).catch(() => {});
  const driveTimer = driveConfig.webhookUrl ? setInterval(triggerDriveSync, 60000) : null;
  driveTimer?.unref?.();
  const realm = options.realm !== undefined ? options.realm : createRealmConnector(ROOT);
  const deliverLeaves = options.deliverLeaves !== undefined ? options.deliverLeaves : createLeavesDeliverer(ROOT);
  const guildEmblems = options.guildEmblems !== undefined ? options.guildEmblems : createGuildEmblemManager(ROOT, dataDir, {
    bridge: options.guildBridge,
    clientIconSetDir: options.clientIconSetDir,
  });
  const inFlightDeliveries = new Set();
  const mmotopFetch = options.mmotopFetch || fetch;
  const runMmotopPoll = () => pollMmotopSites(db, { deliverLeaves, inFlightDeliveries, fetchImpl: mmotopFetch }).catch(() => ({ polled: 0, credited: 0 }));
  const mmotopTimer = setInterval(runMmotopPoll, 300000);
  mmotopTimer.unref?.();
  if (production && (!secure || !db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get())) {
    throw Error("Initialize the administrator locally, then configure the public HTTPS origin");
  }
  const allowRegistration = req => local(req) || (!requireEmailVerification && (!!realm || allowPortalOnlyReg)) || (mailMode === "smtp" && secure && (!!realm || allowPortalOnlyReg));
  const gameProfile = id => db.prepare("SELECT * FROM game_profiles WHERE user_id=?").get(id);
  const activeGameClaims = new Set();
  if (!["smtp", "local"].includes(mailMode)) throw Error("MAIL_MODE must be smtp or local");
  const smtp = options.smtp || {
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true", requireTLS: true,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined
  };
  const transport = mailMode === "smtp" ? nodemailer.createTransport(smtp) : null;
  if (transport && !smtp.host) throw Error("SMTP_HOST is required");
  const translateOpts = { fetchImpl: options.translateFetch || fetch };
  const mailDir = join(dataDir, "mail");
  await mkdir(mailDir, { recursive: true });
  const sendMail = async (email, kind, value, language = "es") => {
    const lang = SUPPORTED_LANGS.includes(language) ? language : "es";
    const route = kind === "reset-password" ? "reset" : "verify";
    const link = origin + `/#${route}?token=` + value + "&kind=" + kind + "&lang=" + lang;
    const subjectsByLang = {
      es: { realm: "Define tu contraseña del juego · Forsaken Híbrido", "change-email": "Confirma tu nuevo correo · Forsaken Híbrido", "reset-password": "Restablece tu contraseña · Forsaken Híbrido", verify: "Verifica tu correo · Forsaken Híbrido" },
      en: { realm: "Set your game password · Forsaken Híbrido", "change-email": "Confirm your new email · Forsaken Híbrido", "reset-password": "Reset your password · Forsaken Híbrido", verify: "Verify your email · Forsaken Híbrido" },
      pt: { realm: "Defina sua senha do jogo · Forsaken Híbrido", "change-email": "Confirme seu novo e-mail · Forsaken Híbrido", "reset-password": "Redefina sua senha · Forsaken Híbrido", verify: "Verifique seu e-mail · Forsaken Híbrido" },
      ru: { realm: "Задайте пароль от игры · Forsaken Híbrido", "change-email": "Подтвердите новый e-mail · Forsaken Híbrido", "reset-password": "Сброс пароля · Forsaken Híbrido", verify: "Подтвердите ваш e-mail · Forsaken Híbrido" }
    };
    const expiryByLang = {
      es: kind === "reset-password" ? "Este enlace se puede usar una vez y caduca en 1 hora. Ignóralo si no lo solicitaste." : "Este enlace se puede usar una vez y caduca en 24 horas. Ignóralo si no lo solicitaste.",
      en: kind === "reset-password" ? "This link can be used once and expires in 1 hour. Ignore it if you did not request it." : "This link can be used once and expires in 24 hours. Ignore it if you did not request it.",
      pt: kind === "reset-password" ? "Este link pode ser usado uma vez e expira em 1 hora. Ignore se você não solicitou." : "Este link pode ser usado uma vez e expira em 24 horas. Ignore se você não solicitou.",
      ru: kind === "reset-password" ? "Эта ссылка одноразовая и действует 1 час. Игнорируйте письмо, если не запрашивали сброс." : "Эта ссылка одноразовая и действует 24 часа. Игнорируйте письмо, если не запрашивали подтверждение."
    };
    const subject = subjectsByLang[lang][kind] || subjectsByLang[lang].verify;
    const expiryText = expiryByLang[lang];
    const text = [subject, link, expiryText].join("\n\n");
    if (transport) await transport.sendMail({ from: process.env.SMTP_FROM || smtp.auth?.user, to: email, subject, text });
    else await writeFile(join(mailDir, value + ".json"), JSON.stringify({ email, subject, link, kind, created_at: Date.now() }));
  };
  const json = (res, status, value) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(value));
  };
  const fail = (code, status = 400) => { throw Object.assign(Error(code), { status }); };
  const adminNotifyEmail = options.adminNotifyEmail ?? process.env.ADMIN_NOTIFY_EMAIL ?? "";
  const smtpFrom = process.env.SMTP_FROM || smtp.auth?.user || "no-reply@forsakenhibrido.local";
  const body = async (req, maxBytes = 65536) => {
    if (!req.headers["content-type"]?.startsWith("application/json")) fail("JSON_REQUIRED", 415);
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBytes) fail("BODY_TOO_LARGE", 413);
      chunks.push(chunk);
    }
    try { const value=JSON.parse(Buffer.concat(chunks).toString()); if(!value || typeof value!=="object" || Array.isArray(value)) fail("INVALID_JSON"); return value; } catch { fail("INVALID_JSON"); }
  };
  const publicUser = user => {
    const game = gameProfile(user.id);
    return {
      id: user.id, username: user.username, email: user.email, role: user.role, verified: !!user.verified,
      voteRef: user.vote_ref || null,
      leavesPending: Number(user.leaves_pending || 0),
      leavesDeliveredTotal: Number(user.leaves_delivered_total || 0),
      pendingEmail: user.pending_email || null,
      gameName: game?.game_name ?? null, pendingApproval: !!(game?.legacy && !game?.approved_id)
    };
  };
  const getSessionToken = req => {
    const cookieTok = req.headers.cookie?.match(/(?:^|;\s*)fw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (cookieTok) return cookieTok;
    const auth = req.headers.authorization;
    return typeof auth === "string" ? auth.match(/^Bearer\s+([a-f0-9]{64})$/i)?.[1] || null : null;
  };
  const getUser = req => {
    const session = getSessionToken(req);
    if (!session) return null;
    return db.prepare("SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.hash=? AND s.expires>?").get(hash(session), Date.now());
  };
  const sessionCookie = (res, value, maxAge = 604800, req = null) => {
    const reqOrigin = req?.headers?.origin;
    const isCrossOriginHttps = !!(reqOrigin && corsOrigins.has(reqOrigin) && reqOrigin.startsWith("https://"));
    const isHttps = secure || isCrossOriginHttps || (trustLoopbackProxy && req && loopback(req) && String(req.headers["x-forwarded-proto"] || "").startsWith("https"));
    const sameSite = isCrossOriginHttps ? "SameSite=None; Partitioned" : "SameSite=Lax";
    res.setHeader("Set-Cookie", `fw_session=${value}; Path=/; HttpOnly; ${sameSite}; Max-Age=${maxAge}${isHttps ? "; Secure" : ""}`);
  };
  const requirePassword = value => {
    if (typeof value !== "string" || value.length < 10 || value.length > 128) fail("PASSWORD_LENGTH");
  };
  const loopback = req => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
  const proxied = req => Boolean(req.headers["cf-connecting-ip"] || req.headers["cf-ray"] || req.headers["x-forwarded-for"]);
  const local = req => !production && ["localhost","127.0.0.1","[::1]"].includes(new URL(origin).hostname) && loopback(req) && !proxied(req);
  const getClientIp = req => {
    if (trustLoopbackProxy && loopback(req)) {
      const cf = req.headers["cf-connecting-ip"];
      if (typeof cf === "string" && net.isIP(cf.trim())) return cf.trim();
      const xff = req.headers["x-forwarded-for"];
      if (typeof xff === "string") {
        const first = xff.split(",")[0].trim();
        if (net.isIP(first)) return first;
      }
    }
    return req.socket.remoteAddress;
  };
  const rates = new Map();
  const limit = (req, category, maximum = 12) => {
    const address = getClientIp(req);
    const key = address + ":" + category;
    const now = Date.now();
    if (rates.size > 5000) for (const [k, v] of rates) if (v.until < now) rates.delete(k);
    let entry = rates.get(key);
    if (!entry || entry.until < now) { entry = { count: 0, until: now + 600000 }; rates.set(key, entry); }
    if (++entry.count > maximum) fail("TOO_MANY_ATTEMPTS", 429);
  };
  async function sendToken(owner, kind, language, targetEmail = owner.email, ttlMs = 86400000) {
    const value = token();
    db.prepare("INSERT INTO tokens VALUES(?,?,?,?)").run(hash(value), owner.id, kind, Date.now() + ttlMs);
    try { await sendMail(targetEmail, kind, value, SUPPORTED_LANGS.includes(language) ? language : "es"); }
    catch {
      db.prepare("DELETE FROM tokens WHERE hash=?").run(hash(value));
      fail("MAIL_FAILED", 503);
    }
  }
  async function realmAction(data) {
    try { return await realm(data); }
    catch (error) { fail(error.message, error.message === "REALM_UNAVAILABLE" ? 503 : 409); }
  }
  let cachedStatus = { checked: 0, online: false };
  const realmStatus = async () => {
    if (Date.now() - cachedStatus.checked < 15000) return cachedStatus.online;
    const online = await new Promise(done => {
      const socket = net.createConnection({ host: process.env.GAME_STATUS_HOST || "127.0.0.1", port: Number(process.env.GAME_STATUS_PORT || 29001) });
      const finish = result => { socket.destroy(); done(result); };
      socket.setTimeout(1200, () => finish(false));
      socket.once("connect", () => finish(true)); socket.once("error", () => finish(false));
    });
    cachedStatus = { checked: Date.now(), online }; return online;
  };
  const mime = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css", ".json":"application/json", ".png":"image/png", ".jpg":"image/jpeg", ".webp":"image/webp", ".svg":"image/svg+xml", ".woff2":"font/woff2" };
  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://fwomega.com; frame-src https://www.youtube-nocookie.com https://player.twitch.tv; media-src 'self' https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    const reqOriginHeader = req.headers.origin;
    const isAllowedCors = !!(reqOriginHeader && corsOrigins.has(reqOriginHeader));
    if (isAllowedCors) {
      res.setHeader("Access-Control-Allow-Origin", reqOriginHeader);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      res.setHeader("Vary", "Origin");
      if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
    }
    try {
      const url = new URL(req.url, origin), path = url.pathname;
      const method = req.method;
      const isVotePostback = path.startsWith("/api/vote/postback/");
      if (path.startsWith("/api/") && !isVotePostback && !["GET", "HEAD"].includes(method)) {
        const requestOrigin = req.headers.origin;
        const parsedOrigin = new URL(origin);
        const allowedLocalOrigins = new Set([parsedOrigin.origin]);
        if (!production && ["127.0.0.1", "localhost", "[::1]"].includes(parsedOrigin.hostname)) {
          const portPart = parsedOrigin.port ? `:${parsedOrigin.port}` : "";
          allowedLocalOrigins.add(`${parsedOrigin.protocol}//127.0.0.1${portPart}`);
          allowedLocalOrigins.add(`${parsedOrigin.protocol}//localhost${portPart}`);
          allowedLocalOrigins.add(`${parsedOrigin.protocol}//[::1]${portPart}`);
        }
        if (trustLoopbackProxy && loopback(req) && req.headers.host) {
          const xfProto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim().toLowerCase();
          if (xfProto === "https" || xfProto === "http") {
            allowedLocalOrigins.add(`${xfProto}://${req.headers.host}`);
          }
        }
        if (!isAllowedCors && ((requestOrigin && !allowedLocalOrigins.has(requestOrigin)) || req.headers["sec-fetch-site"] === "cross-site")) fail("ORIGIN_REJECTED", 403);
      }
      if (isVotePostback && ["GET", "POST"].includes(method)) {
        const siteId = decodeURIComponent(path.slice("/api/vote/postback/".length)).trim().toLowerCase();
        const site = db.prepare("SELECT * FROM vote_sites WHERE id=?").get(siteId);
        const queryParams = Object.fromEntries(url.searchParams.entries());
        let bodyParams = {};
        if (method === "POST") {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 65536) fail("BODY_TOO_LARGE", 413);
            chunks.push(chunk);
          }
          const raw = Buffer.concat(chunks).toString("utf8");
          if (req.headers["content-type"]?.includes("application/json")) {
            try { bodyParams = JSON.parse(raw || "{}"); } catch { bodyParams = {}; }
          } else {
            bodyParams = Object.fromEntries(new URLSearchParams(raw).entries());
          }
        }
        const out = await processVoteReward(db, {
          site, callerIp: getClientIp(req), queryParams, bodyParams, headers: req.headers, deliverLeaves, inFlightDeliveries
        });
        return json(res, out.status, out.body);
      }
      const user = getUser(req);
      if (path === "/api/public" && method === "GET") return json(res, 200, {
        content: JSON.parse(db.prepare("SELECT value FROM content WHERE key='site'").get().value),
        online: await realmStatus(), mailMode, registration: allowRegistration(req), realmAccounts: !!realm,
        requireEmailVerification,
        adminSetup: !db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get() && local(req)
      });
      if (path === "/api/me" && method === "GET") return json(res, 200, { user: user ? publicUser(user) : null });
      if (path === "/api/admin/setup" && method === "POST") {
        if (!local(req) || db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get()) fail("SETUP_DISABLED", 403);
        const input = await body(req);
        requirePassword(input.password);
        const username = String(input.username || "administrador").trim();
        if (!/^[a-zA-Z0-9_]{4,20}$/.test(username)) fail("INVALID_USERNAME");
        const email = String(input.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail("INVALID_EMAIL");
        db.prepare("INSERT INTO users(username,email,password,verified,role,created_at,vote_ref) VALUES(?,?,?,1,'admin',?,?)")
          .run(username, email, passwordHash(input.password), Date.now(), generateVoteRef());
        return json(res, 201, { ok: true, username });
      }
      if (path === "/api/auth/register" && method === "POST") {
        limit(req, "register", 5);
        if (!allowRegistration(req)) fail("REGISTRATION_UNAVAILABLE", 503);
        const input = await body(req);
        const username = String(input.username || "").trim(), email = String(input.email || "").trim().toLowerCase();
        if (!/^[a-zA-Z0-9_]{4,20}$/.test(username) || ["admin","administrator","administrador"].includes(username.toLowerCase())) fail("INVALID_USERNAME");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail("INVALID_EMAIL");
        requirePassword(input.password);
        if (db.prepare("SELECT id FROM users WHERE username=? OR email=?").get(username, email)) fail("ACCOUNT_EXISTS", 409);
        if (!requireEmailVerification) {
          const legacy = !!realm && input.existingGameAccount === true;
          let linked = null;
          let webRef = null;
          if (realm && !legacy) {
            const gName = String(input.gameName || "").trim().toLowerCase();
            const gPass = String(input.gamePassword || "");
            if (!gameName.test(gName)) fail("GAME_USERNAME");
            if (!gamePassword.test(gPass)) fail("GAME_PASSWORD");
            webRef = token();
            linked = await realmAction({ action: "activate", ref: webRef, request: token(), name: gName, password: gPass, email, legacyId: 0 });
          }
          let id;
          db.exec("BEGIN IMMEDIATE");
          try {
            id = db.prepare("INSERT INTO users(username,email,password,verified,created_at,vote_ref) VALUES(?,?,?,1,?,?)")
              .run(username, email, passwordHash(input.password), Date.now(), generateVoteRef()).lastInsertRowid;
            if (realm) {
              db.prepare("INSERT INTO game_profiles(user_id,web_ref,legacy,game_id,game_name) VALUES(?,?,?,?,?)")
                .run(id, webRef || token(), +legacy, linked?.id ?? null, linked?.name ?? null);
            }
            enqueueDriveEvent(db, "account_created", { userId: Number(id), username, gameName: linked?.name || "", email, status: "active" });
            db.exec("COMMIT");
          } catch (error) { db.exec("ROLLBACK"); throw error; }
          triggerDriveSync();
          const created = db.prepare("SELECT * FROM users WHERE id=?").get(id);
          const sessVal = token();
          db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
          db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hash(sessVal), created.id, Date.now() + 604800000);
          sessionCookie(res, sessVal, 604800, req);
          return json(res, 201, { ok: true, autoVerified: true, mailMode, gameName: linked?.name || null, user: publicUser(created), ...(isAllowedCors ? { sessionToken: sessVal } : {}) });
        }
        const id = db.prepare("INSERT INTO users(username,email,password,created_at,vote_ref) VALUES(?,?,?,?,?)")
          .run(username, email, passwordHash(input.password), Date.now(), generateVoteRef()).lastInsertRowid;
        const legacy = !!realm && input.existingGameAccount === true;
        if (realm) db.prepare("INSERT INTO game_profiles(user_id,web_ref,legacy) VALUES(?,?,?)").run(id, token(), +legacy);
        try { await sendToken({id, email}, legacy ? "verify-legacy" : "verify", input.language); }
        catch (error) { db.prepare("DELETE FROM users WHERE id=? AND verified=0").run(id); throw error; }
        return json(res, 201, { ok: true, mailMode });
      }
      if (path === "/api/auth/login" && method === "POST") {
        limit(req, "login");
        const input = await body(req);
        if (typeof input.password !== "string" || input.password.length > 128) fail("LOGIN_FAILED", 401);
        const loginRaw = String(input.login || "").trim();
        const found = db.prepare("SELECT * FROM users WHERE LOWER(email)=LOWER(?) OR LOWER(username)=LOWER(?)").get(loginRaw, loginRaw);
        if (!found || !passwordMatches(input.password, found.password)) fail("LOGIN_FAILED", 401);
        if (!found.verified) fail("EMAIL_UNVERIFIED", 403);
        const value = token();
        db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
        db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hash(value), found.id, Date.now() + 604800000);
        sessionCookie(res, value, 604800, req); return json(res, 200, { user: publicUser(found), ...(isAllowedCors ? { sessionToken: value } : {}) });
      }
      if (path === "/api/auth/logout" && method === "POST") {
        const value = getSessionToken(req);
        if (value) db.prepare("DELETE FROM sessions WHERE hash=?").run(hash(value));
        sessionCookie(res, "", 0, req); return json(res, 200, { ok: true });
      }
      if (path === "/api/auth/verify" && method === "POST") {
        limit(req, "verify", 30);
        const input = await body(req);
        if (typeof input.token !== "string" || !/^[a-f0-9]{64}$/.test(input.token)) fail("INVALID_TOKEN");
        const found = db.prepare("SELECT * FROM tokens WHERE hash=? AND expires>?").get(hash(input.token), Date.now());
        if (!found || !["verify", "verify-legacy", "realm", "change-email"].includes(found.kind)) fail("INVALID_TOKEN");
        const owner = db.prepare("SELECT * FROM users WHERE id=?").get(found.user_id);
        if (!owner) fail("INVALID_TOKEN");
        if (found.kind === "change-email") {
          if (!owner.verified || !owner.pending_email) fail("INVALID_TOKEN");
          if (db.prepare("SELECT id FROM users WHERE email=? AND id<>?").get(owner.pending_email, owner.id)) fail("ACCOUNT_EXISTS", 409);
          const previousEmail = owner.email;
          const newEmail = owner.pending_email;
          db.exec("BEGIN IMMEDIATE");
          try {
            db.prepare("UPDATE users SET email=?, pending_email=NULL WHERE id=?").run(newEmail, owner.id);
            db.prepare("DELETE FROM tokens WHERE user_id=? AND kind='change-email'").run(owner.id);
            enqueueDriveEvent(db, "email_changed", { userId: owner.id, username: owner.username, gameName: gameProfile(owner.id)?.game_name || "", email: newEmail, previousEmail, status: "verified" });
            db.exec("COMMIT");
          } catch (error) { db.exec("ROLLBACK"); throw error; }
          triggerDriveSync();
          return json(res, 200, { ok: true, emailChanged: true, email: newEmail });
        }
        if (found.kind === "realm" ? !owner.verified || owner.role !== "player" : owner.verified) fail("INVALID_TOKEN");
        if (found.kind === "realm" && !realm) fail("REGISTRATION_UNAVAILABLE", 503);
        if (activeGameClaims.has(owner.id)) fail("REALM_IN_PROGRESS", 409);
        activeGameClaims.add(owner.id);
        try {
          let linked;
          if (realm && found.kind !== "verify-legacy") {
            db.prepare("INSERT OR IGNORE INTO game_profiles(user_id,web_ref) VALUES(?,?)").run(owner.id, token());
            const game = gameProfile(owner.id);
            if (game.legacy && !game.approved_id) fail("REALM_APPROVAL_REQUIRED", 409);
            const name = game.game_name || game.approved_name || input.gameName;
            if (typeof name !== "string" || !gameName.test(name)) fail("GAME_USERNAME");
            if (typeof input.gamePassword !== "string" || !gamePassword.test(input.gamePassword)) fail("GAME_PASSWORD");
            if (passwordMatches(input.gamePassword, owner.password)) fail("GAME_PASSWORD_REUSED");
            linked = await realmAction({action:"activate", ref:game.web_ref, request:found.hash, name,
              password:input.gamePassword, email:owner.email, legacyId:game.approved_id || 0});
          }
          db.exec("BEGIN IMMEDIATE");
          try {
            if (linked) db.prepare("UPDATE game_profiles SET game_id=?,game_name=? WHERE user_id=?").run(linked.id, linked.name, owner.id);
            db.prepare("UPDATE users SET verified=1 WHERE id=?").run(owner.id);
            db.prepare("DELETE FROM tokens WHERE user_id=? AND kind IN ('verify','verify-legacy','realm')").run(owner.id);
            if (found.kind !== "realm") {
              enqueueDriveEvent(db, "account_created", { userId: owner.id, username: owner.username, gameName: linked?.name || "", email: owner.email, status: "verified" });
            }
            db.exec("COMMIT");
          } catch (error) { db.exec("ROLLBACK"); throw error; }
          triggerDriveSync();
          return json(res, 200, {ok:true, gameName:linked?.name ?? null, pendingApproval:found.kind === "verify-legacy"});
        } finally {
          activeGameClaims.delete(owner.id);
        }
      }
      if (path === "/api/auth/change-email" && method === "POST") {
        limit(req, "change-email", 5);
        if (!user || !user.verified) fail("LOGIN_REQUIRED", 401);
        const input = await body(req);
        if (typeof input.password !== "string" || !passwordMatches(input.password, user.password)) fail("LOGIN_FAILED", 401);
        const newEmail = String(input.newEmail || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || newEmail.length > 254) fail("INVALID_EMAIL");
        if (newEmail === user.email || db.prepare("SELECT id FROM users WHERE email=?").get(newEmail)) fail("ACCOUNT_EXISTS", 409);
        db.exec("BEGIN IMMEDIATE");
        try {
          db.prepare("DELETE FROM tokens WHERE user_id=? AND kind='change-email'").run(user.id);
          db.prepare("UPDATE users SET pending_email=? WHERE id=?").run(newEmail, user.id);
          db.exec("COMMIT");
        } catch (error) { db.exec("ROLLBACK"); throw error; }
        await sendToken(user, "change-email", input.language, newEmail, 86400000);
        return json(res, 200, { ok: true, mailMode });
      }
      if (path === "/api/auth/request-reset" && method === "POST") {
        limit(req, "reset", 5);
        const input = await body(req);
        const email = String(input.email || "").trim().toLowerCase();
        const found = db.prepare("SELECT * FROM users WHERE email=? AND verified=1").get(email);
        if (found) await sendToken(found, "reset-password", input.language, found.email, 3600000);
        return json(res, 200, { ok: true, mailMode });
      }
      if (path === "/api/auth/reset-password" && method === "POST") {
        limit(req, "reset-confirm", 10);
        const input = await body(req);
        if (typeof input.token !== "string" || !/^[a-f0-9]{64}$/.test(input.token)) fail("INVALID_TOKEN");
        requirePassword(input.password);
        const found = db.prepare("SELECT * FROM tokens WHERE hash=? AND kind='reset-password' AND expires>?").get(hash(input.token), Date.now());
        if (!found) fail("INVALID_TOKEN");
        db.exec("BEGIN IMMEDIATE");
        try {
          db.prepare("UPDATE users SET password=? WHERE id=?").run(passwordHash(input.password), found.user_id);
          db.prepare("DELETE FROM tokens WHERE user_id=? AND kind='reset-password'").run(found.user_id);
          db.prepare("DELETE FROM sessions WHERE user_id=?").run(found.user_id);
          db.exec("COMMIT");
        } catch (error) { db.exec("ROLLBACK"); throw error; }
        return json(res, 200, { ok: true });
      }
      if (path === "/api/auth/resend" && method === "POST") {
        limit(req, "mail", 5);
        if (!allowRegistration(req)) fail("REGISTRATION_UNAVAILABLE", 503);
        const input = await body(req);
        const found = db.prepare("SELECT * FROM users WHERE email=? AND verified=0").get(String(input.email || "").trim().toLowerCase());
        if (found) await sendToken(found, gameProfile(found.id)?.legacy ? "verify-legacy" : "verify", input.language);
        return json(res, 200, { ok: true, mailMode });
      }
      if (path === "/api/account/game" && method === "POST") {
        limit(req, "realm-direct", 10);
        if (!realm) fail("REGISTRATION_UNAVAILABLE", 503);
        if (!user || user.role !== "player" || !user.verified) fail("LOGIN_REQUIRED", 401);
        const input = await body(req);
        if (activeGameClaims.has(user.id)) fail("REALM_IN_PROGRESS", 409);
        activeGameClaims.add(user.id);
        try {
          db.prepare("INSERT OR IGNORE INTO game_profiles(user_id,web_ref) VALUES(?,?)").run(user.id, token());
          const game = gameProfile(user.id);
          if (game.legacy && !game.approved_id) fail("REALM_APPROVAL_REQUIRED", 409);
          const name = game.game_name || game.approved_name || String(input.gameName || "").trim().toLowerCase();
          const gPass = String(input.gamePassword || "");
          if (!gameName.test(name)) fail("GAME_USERNAME");
          if (!gamePassword.test(gPass)) fail("GAME_PASSWORD");
          const linked = await realmAction({ action: "activate", ref: game.web_ref, request: token(), name, password: gPass, email: user.email, legacyId: game.approved_id || 0 });
          db.prepare("UPDATE game_profiles SET game_id=?,game_name=? WHERE user_id=?").run(linked.id, linked.name, user.id);
          const updated = db.prepare("SELECT * FROM users WHERE id=?").get(user.id);
          return json(res, 200, { ok: true, gameName: linked.name, user: publicUser(updated) });
        } finally {
          activeGameClaims.delete(user.id);
        }
      }
      if (path === "/api/auth/realm-invite" && method === "POST") {
        limit(req, "realm-mail", 5);
        if (!realm || !allowRegistration(req)) fail("REGISTRATION_UNAVAILABLE", 503);
        if (!user || user.role !== "player" || !user.verified) fail("LOGIN_REQUIRED", 401);
        const game = gameProfile(user.id);
        if (game?.legacy && !game.approved_id) fail("REALM_APPROVAL_REQUIRED", 409);
        const input = await body(req);
        await sendToken(user, "realm", input.language);
        return json(res, 200, {ok:true});
      }
      if (path.startsWith("/api/media/") && method === "GET") {
        const fname = path.slice("/api/media/".length);
        if (!/^media-[a-f0-9-]+\.(png|jpg|webp)$/.test(fname)) fail("NOT_FOUND", 404);
        const bytes = await readFile(join(dataDir, "uploads", fname)).catch(() => null);
        if (!bytes) fail("NOT_FOUND", 404);
        res.writeHead(200, { "Content-Type": mime[extname(fname)] || "application/octet-stream", "Cache-Control": "public, max-age=86400" });
        return res.end(bytes);
      }
      if (path === "/api/public/qr" && method === "GET") {
        const qr = await readQrImage(dataDir);
        if (!qr) return json(res, 404, { error: "QR_NOT_CONFIGURED" });
        res.writeHead(200, { "Content-Type": qr.mime, "Cache-Control": "no-cache" });
        return res.end(qr.bytes);
      }
      if (path === "/api/recharges/config" && method === "GET") {
        return json(res, 200, await getRechargeConfig(db, dataDir, false));
      }
      if (path === "/api/recharges/mine" && method === "GET") {
        if (!user) fail("LOGIN_REQUIRED", 401);
        const items = db.prepare(`SELECT id,game_name,character_name,package_id,leaves_requested,leaves_approved,amount_paid,reference_code,status,admin_note,delivery_status,created_at,reviewed_at
          FROM recharge_requests WHERE user_id=? ORDER BY id DESC LIMIT 50`).all(user.id);
        return json(res, 200, { items });
      }
      if (path === "/api/recharges" && method === "POST") {
        limit(req, "recharge", 10);
        if (!user || !user.verified) fail("LOGIN_REQUIRED", 401);
        const input = await body(req, 7500000);
        const created = await createRechargeRequest(db, {
          user, input, dataDir, mailDir, transport, smtpFrom, adminNotifyEmail, triggerDriveSync
        });
        return json(res, 201, created);
      }
      if (path === "/api/vote/sites" && method === "GET") {
        return json(res, 200, {
          sites: getPlayerVoteSites(db, user),
          leavesPending: Number(user?.leaves_pending || 0),
          leavesDeliveredTotal: Number(user?.leaves_delivered_total || 0),
          recentLogs: user ? db.prepare("SELECT id,site_id,leaves_awarded,delivery_status,created_at FROM vote_logs WHERE user_id=? ORDER BY id DESC LIMIT 20").all(user.id) : []
        });
      }
      if (path.startsWith("/api/admin/")) {
        if (!user || user.role !== "admin") fail("FORBIDDEN", 403);
        if (path === "/api/admin/realm-link" && method === "POST") {
          limit(req, "realm-link", 20);
          if (!realm) fail("REGISTRATION_UNAVAILABLE", 503);
          const input = await body(req);
          if (typeof input.gameName !== "string" || !gameName.test(input.gameName)) fail("GAME_USERNAME");
          const web = db.prepare("SELECT id FROM users WHERE email=? AND verified=1 AND role='player'")
            .get(String(input.email || "").trim().toLowerCase());
          if (!web) fail("VERIFIED_EMAIL_REQUIRED", 409);
          if (activeGameClaims.has(web.id)) fail("REALM_IN_PROGRESS", 409);
          activeGameClaims.add(web.id);
          try {
            const entry = gameProfile(web.id);
            if (entry && (!entry.legacy || entry.game_id || (entry.approved_name && entry.approved_name !== input.gameName))) {
              fail("REALM_ACCOUNT_LINKED", 409);
            }
            const linked = await realmAction({action:"lookup", name:input.gameName});
            const earlier = db.prepare("SELECT user_id FROM game_profiles WHERE (approved_id=? OR game_id=?) AND user_id<>?")
              .get(linked.id, linked.id, web.id);
            if (earlier) fail("REALM_ACCOUNT_LINKED", 409);
            db.prepare("INSERT OR IGNORE INTO game_profiles(user_id,web_ref,legacy) VALUES(?,?,1)").run(web.id, token());
            db.prepare("UPDATE game_profiles SET approved_id=?,approved_name=? WHERE user_id=?").run(linked.id, linked.name, web.id);
            return json(res, 200, {id:linked.id, name:linked.name});
          } finally {
            activeGameClaims.delete(web.id);
          }
        }
        if (path === "/api/admin/password" && method === "POST") {
          const input = await body(req);
          if (typeof input.currentPassword !== "string" || !passwordMatches(input.currentPassword, user.password)) fail("LOGIN_FAILED", 401);
          requirePassword(input.newPassword);
          db.prepare("UPDATE users SET password=? WHERE id=?").run(passwordHash(input.newPassword), user.id);
          return json(res, 200, { ok: true });
        }
        if (path === "/api/admin/qr" && method === "POST") {
          const input = await body(req, 7500000);
          const saved = await saveQrImage(dataDir, input.image);
          return json(res, 200, { ok: true, filename: saved.filename, mime: saved.mime });
        }
        if (path === "/api/admin/translate" && method === "POST") {
          limit(req, "admin-translate", 60);
          const input = await body(req);
          const src = String(input.text ?? "").trim();
          if (!src || src.length > 10000) fail("INVALID_CONTENT");
          const targets = Array.isArray(input.targets)
            ? input.targets.filter(l => TARGET_LANGS.includes(l))
            : TARGET_LANGS;
          const translations = {};
          for (const lang of targets) {
            translations[lang] = await translateText(src, lang, translateOpts);
          }
          return json(res, 200, { ok: true, translations });
        }
        if (path === "/api/admin/recharge-config" && method === "GET") {
          return json(res, 200, await getRechargeConfig(db, dataDir, true));
        }
        if (path === "/api/admin/recharge-config" && method === "PUT") {
          const input = await body(req);
          await updateRechargeConfig(db, input, translateOpts);
          return json(res, 200, { ok: true });
        }
        if (path === "/api/admin/recharges" && method === "GET") {
          const items = db.prepare(`SELECT r.id,r.user_id,u.username,u.email,r.game_name,r.character_name,r.package_id,r.leaves_requested,r.leaves_approved,r.amount_paid,r.reference_code,r.status,r.admin_note,r.delivery_status,r.created_at,r.reviewed_at
            FROM recharge_requests r JOIN users u ON u.id=r.user_id ORDER BY CASE WHEN r.status='pending' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 100`).all();
          return json(res, 200, { items });
        }
        if (path.startsWith("/api/admin/vouchers/") && method === "GET") {
          const rid = Number(path.slice("/api/admin/vouchers/".length));
          if (!Number.isSafeInteger(rid) || rid < 1) fail("NOT_FOUND", 404);
          const row = db.prepare("SELECT voucher_path FROM recharge_requests WHERE id=?").get(rid);
          if (!row || !/^[a-zA-Z0-9._-]+$/.test(row.voucher_path)) fail("NOT_FOUND", 404);
          const bytes = await readFile(join(dataDir, "vouchers", row.voucher_path)).catch(() => null);
          if (!bytes) fail("NOT_FOUND", 404);
          const ext = extname(row.voucher_path).toLowerCase();
          res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream", "Cache-Control": "no-store", "Content-Disposition": "inline" });
          return res.end(bytes);
        }
        const reviewMatch = path.match(/^\/api\/admin\/recharges\/(\d+)\/review$/);
        if (reviewMatch && method === "POST") {
          const input = await body(req);
          const out = await reviewRechargeRequest(db, {
            id: Number(reviewMatch[1]), adminUser: user, input, deliverLeaves, inFlightDeliveries, transport, smtpFrom, mailDir, triggerDriveSync
          });
          return json(res, 200, out);
        }
        if (path === "/api/admin/vote-sites" && method === "GET") {
          const sites = db.prepare("SELECT * FROM vote_sites ORDER BY sort_order ASC, id ASC").all();
          const logs = db.prepare(`SELECT v.id, u.username, v.site_id, v.voter_ip, v.leaves_awarded, v.delivery_status, v.created_at
            FROM vote_logs v JOIN users u ON u.id=v.user_id ORDER BY v.id DESC LIMIT 50`).all();
          return json(res, 200, { sites, logs, origin });
        }
        if (path === "/api/admin/vote-sites" && method === "PUT") {
          const input = await body(req);
          updateVoteSites(db, input.sites);
          return json(res, 200, { ok: true });
        }
        if (path === "/api/admin/vote-sites/poll" && method === "POST") {
          const result = await runMmotopPoll();
          return json(res, 200, { ok: true, ...result });
        }
        if (path === "/api/admin/rewards/sync" && method === "POST") {
          const result = await syncQueuedRewards(db, deliverLeaves, inFlightDeliveries);
          return json(res, 200, { ok: true, ...result });
        }
        if (path === "/api/admin/drive" && method === "GET") {
          const items = db.prepare("SELECT id,event_type,payload,status,attempts,last_error,created_at,synced_at FROM drive_sync_queue ORDER BY id DESC LIMIT 100").all();
          return json(res, 200, { configured: !!driveConfig.webhookUrl, items });
        }
        if (path === "/api/admin/drive/retry" && method === "POST") {
          const result = await flushDriveQueue(db, driveConfig);
          return json(res, 200, { ok: true, ...result });
        }
        if (path === "/api/admin/users" && method === "GET") return json(res, 200, { users: db.prepare("SELECT id,username,email,verified,role,leaves_pending,leaves_delivered_total,created_at FROM users ORDER BY id DESC LIMIT 500").all() });
        if (path === "/api/admin/mail" && method === "GET") {
          if (mailMode !== "local") return json(res, 200, { messages: [] });
          const { readdir } = await import("node:fs/promises");
          const files = (await readdir(mailDir)).filter(x => /^[a-f0-9]{64}\.json$/.test(x));
          const messages = await Promise.all(files.map(async f => JSON.parse(await readFile(join(mailDir, f), "utf8"))));
          return json(res, 200, { messages: messages.sort((a,b) => b.created_at-a.created_at).slice(0,50) });
        }
        if (path === "/api/admin/media" && method === "POST") {
          const input = await body(req, 7500000);
          const saved = await saveImageToDir(join(dataDir, "uploads"), input.image, "media-");
          return json(res, 201, { ok: true, url: "/api/media/" + saved.filename, mime: saved.mime });
        }
        if (path === "/api/admin/content" && method === "PUT") {
          const input = await body(req);
          const isValidVideoUrl = raw => {
            if (typeof raw !== "string" || !raw.trim() || raw.length > 500) return false;
            try {
              const u = new URL(raw.trim());
              if (u.protocol !== "https:" || u.username || u.password) return false;
              const h = u.hostname.toLowerCase();
              if (["www.youtube.com", "youtube.com", "youtu.be", "m.youtube.com", "www.youtube-nocookie.com"].includes(h)) return true;
              if (["www.twitch.tv", "twitch.tv", "player.twitch.tv"].includes(h)) return true;
              if (/\.mp4($|\?)/i.test(u.pathname + u.search)) return true;
              return false;
            } catch { return false; }
          };
          const isValidNewsImageUrl = raw => {
            if (!raw) return true;
            if (typeof raw !== "string" || raw.length > 300) return false;
            return /^\/api\/media\/media-[a-f0-9-]+\.(png|jpg|webp)$/.test(raw) || /^\/images\/[a-zA-Z0-9._-]+$/.test(raw);
          };
          const videos = Array.isArray(input?.videos) ? input.videos : [];
          if (!input || typeof input.title !== "string" || input.title.length < 2 || input.title.length > 80 ||
              !Array.isArray(input.downloads) || input.downloads.length > 20 || !Array.isArray(input.news) || input.news.length > 20 || videos.length > 20) fail("INVALID_CONTENT");
          if (typeof input.headline?.es !== "string" || input.headline.es.length > 150 ||
              typeof input.description?.es !== "string" || input.description.es.length > 1000) fail("INVALID_CONTENT");
          for (const language of TARGET_LANGS) {
            if (input.headline?.[language] !== undefined && (typeof input.headline[language] !== "string" || input.headline[language].length > 150)) fail("INVALID_CONTENT");
            if (input.description?.[language] !== undefined && (typeof input.description[language] !== "string" || input.description[language].length > 1000)) fail("INVALID_CONTENT");
          }
          for (const item of input.downloads) {
            if (!item || typeof item.url !== "string") fail("INVALID_CONTENT");
            if (typeof item.label === "string") {
              if (!item.label.trim() || item.label.length > 120) fail("INVALID_CONTENT");
            } else if (item.label && typeof item.label === "object") {
              if (typeof item.label.es !== "string" || !item.label.es.trim() || item.label.es.length > 120) fail("INVALID_CONTENT");
              for (const language of TARGET_LANGS) {
                if (item.label[language] !== undefined && (typeof item.label[language] !== "string" || item.label[language].length > 120)) fail("INVALID_CONTENT");
              }
            } else {
              fail("INVALID_CONTENT");
            }
            let target;
            try { target = new URL(item.url.trim()); } catch { fail("INVALID_CONTENT"); }
            if (!["https:","http:"].includes(target.protocol) || target.username || target.password) fail("INVALID_CONTENT");
          }
          if (input.discord && !/^https:\/\/(discord\.gg|discord\.com)\//.test(input.discord)) fail("INVALID_CONTENT");
          for (const item of input.news) {
            if (!isValidNewsImageUrl(item.imageUrl)) fail("INVALID_CONTENT");
            if (item.videoUrl && !isValidVideoUrl(item.videoUrl)) fail("INVALID_CONTENT");
            if (typeof item.title?.es !== "string" || item.title.es.length > 200 ||
                typeof item.text?.es !== "string" || item.text.es.length > 10000 ||
                typeof item.category?.es !== "string" || item.category.es.length > 80 ||
                typeof item.date !== "string" || (!/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !Number.isFinite(Date.parse(item.date+"T12:00:00Z")))) fail("INVALID_CONTENT");
            for (const language of TARGET_LANGS) {
              if (item.title?.[language] !== undefined && (typeof item.title[language] !== "string" || item.title[language].length > 200)) fail("INVALID_CONTENT");
              if (item.text?.[language] !== undefined && (typeof item.text[language] !== "string" || item.text[language].length > 10000)) fail("INVALID_CONTENT");
              if (item.category?.[language] !== undefined && (typeof item.category[language] !== "string" || item.category[language].length > 80)) fail("INVALID_CONTENT");
            }
          }
          for (const v of videos) {
            if (!isValidVideoUrl(v.url)) fail("INVALID_CONTENT");
            if (typeof v.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.date) || !Number.isFinite(Date.parse(v.date+"T12:00:00Z"))) fail("INVALID_CONTENT");
            if (typeof v.title?.es !== "string" || !v.title.es.trim() || v.title.es.length > 200 ||
                typeof v.category?.es !== "string" || v.category.es.length > 80) fail("INVALID_CONTENT");
            for (const language of TARGET_LANGS) {
              if (v.title?.[language] !== undefined && (typeof v.title[language] !== "string" || v.title[language].length > 200)) fail("INVALID_CONTENT");
              if (v.category?.[language] !== undefined && (typeof v.category[language] !== "string" || v.category[language].length > 80)) fail("INVALID_CONTENT");
            }
          }
          const prevSite = JSON.parse(db.prepare("SELECT value FROM content WHERE key='site'").get().value);
          const prevDownloadsByKey = new Map((prevSite.downloads || []).map(d => [d.id || d.url, d]));
          const prevNewsById = new Map((prevSite.news || []).map(n => [n.id, n]));
          const prevVideosById = new Map((prevSite.videos || []).map(v => [v.id, v]));
          const nextHeadline = await fillLocalizedMap(input.headline, prevSite.headline, translateOpts);
          const nextDescription = await fillLocalizedMap(input.description, prevSite.description, translateOpts);
          const nextDownloads = [];
          for (const item of input.downloads) {
            const prevItem = prevDownloadsByKey.get(item.id || item.url) || null;
            const prevLabelMap = prevItem ? (typeof prevItem.label === "string" ? { es: prevItem.label } : prevItem.label) : null;
            const rawLabelMap = typeof item.label === "string" ? { es: item.label.trim() } : item.label;
            nextDownloads.push({
              id: typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 64) : randomUUID(),
              label: await fillLocalizedMap(rawLabelMap, prevLabelMap, translateOpts),
              url: item.url.trim()
            });
          }
          const nextNews = [];
          for (const item of input.news) {
            const prevItem = item.id ? prevNewsById.get(item.id) : null;
            nextNews.push({
              ...item,
              title: await fillLocalizedMap(item.title, prevItem?.title || null, translateOpts),
              category: await fillLocalizedMap(item.category, prevItem?.category || null, translateOpts),
              text: await fillLocalizedMap(item.text, prevItem?.text || null, translateOpts)
            });
          }
          const nextVideos = [];
          for (const v of videos) {
            const prevV = v.id ? prevVideosById.get(v.id) : null;
            nextVideos.push({
              ...v,
              title: await fillLocalizedMap(v.title, prevV?.title || null, translateOpts),
              category: await fillLocalizedMap(v.category, prevV?.category || null, translateOpts)
            });
          }
          const savedContent = { ...input, headline: nextHeadline, description: nextDescription, downloads: nextDownloads, news: nextNews, videos: nextVideos };
          db.prepare("UPDATE content SET value=? WHERE key='site'").run(JSON.stringify(savedContent));
          if (dataDir === resolve(join(ROOT, "data"))) {
            const snapPath = join(ROOT, "public", "public-snapshot.json");
            const existingSnap = await readFile(snapPath, "utf8").then(JSON.parse).catch(() => null);
            if (existingSnap && typeof existingSnap === "object") {
              await writeFile(snapPath, JSON.stringify({ ...existingSnap, content: savedContent }, null, 2), "utf8").catch(() => {});
            }
          }
          return json(res, 200, { ok: true, content: savedContent });
        }
        if (path === "/api/admin/guilds/emblems/decide" && method === "POST") {
          const input = await body(req);
          const result = await guildEmblems.decideRequest(input, true);
          return json(res, 200, result);
        }
        if (path === "/api/admin/guilds/atlas/rebuild" && method === "POST") {
          const result = await guildEmblems.forceRebuildAtlas();
          return json(res, 200, result);
        }
        fail("NOT_FOUND", 404);
      }
      if (path === "/api/guilds/presets" && method === "GET") {
        const presets = await guildEmblems.listPresets();
        return json(res, 200, { presets });
      }
      if (path === "/api/guilds" && method === "GET") {
        limit(req, "guilds-list", 60);
        const data = await guildEmblems.listGuilds();
        return json(res, 200, data);
      }
      if (path === "/api/guilds/emblems/request" && method === "POST") {
        if (!user) fail("LOGIN_REQUIRED", 401);
        if (!user.verified) fail("EMAIL_UNVERIFIED", 403);
        limit(req, "guild-emblem", 20);
        const input = await body(req, 7500000);
        const result = await guildEmblems.submitRequest(input, user.username, user.role === "admin");
        return json(res, 201, result);
      }
      if (path.startsWith("/api/guilds/atlas/") && method === "GET") {
        const fname = path.slice("/api/guilds/atlas/".length);
        if (!/^IconList_Guild(1|2|10)\.(dds|txt)$/.test(fname)) fail("NOT_FOUND", 404);
        const raw = await readFile(join(guildEmblems.atlasCacheDir, fname)).catch(() => null);
        if (!raw) fail("NOT_FOUND", 404);
        res.writeHead(200, { "Content-Type": fname.endsWith(".txt") ? "text/plain; charset=ascii" : "application/octet-stream", "Cache-Control": "no-store" });
        return res.end(raw);
      }
      if (path === "/api/builds") {
        if (!user) fail("LOGIN_REQUIRED", 401);
        if (method === "GET") return json(res, 200, { builds: db.prepare("SELECT id,name,profile,ranks,created_at FROM builds WHERE user_id=? ORDER BY id DESC LIMIT 100").all(user.id) });
        if (method === "POST") {
          const input = await body(req);
          const { validateBuild, resolveBuildProfile } = await import("./src/talent-rules.mjs");
          const catalog = JSON.parse(await readFile(join(ROOT, "public/talents.json"), "utf8"));
          const profile = resolveBuildProfile(catalog, input.profile, input.ranks);
          if (!profile || typeof input.name !== "string" || !input.name.trim() || input.name.length > 80 ||
              !validateBuild(profile, input.ranks, catalog.budget, catalog.level)) fail("INVALID_BUILD");
          if (db.prepare("SELECT count(*) AS n FROM builds WHERE user_id=?").get(user.id).n >= 100) fail("BUILD_LIMIT");
          const id = db.prepare("INSERT INTO builds(user_id,name,profile,ranks,created_at) VALUES(?,?,?,?,?)")
            .run(user.id,input.name.trim(),profile.key,JSON.stringify(input.ranks),Date.now()).lastInsertRowid;
          return json(res, 201, { id: Number(id) });
        }
        if (method === "DELETE") {
          const input = await body(req);
          db.prepare("DELETE FROM builds WHERE id=? AND user_id=?").run(Number(input.id),user.id);
          return json(res, 200, { ok: true });
        }
      }
      if (path === "/updates/manifest.json" && ["GET", "HEAD"].includes(method)) {
        const manifestFile = join(updatesDir, "manifest.json");
        const bytes = await readFile(manifestFile).catch(() => null);
        if (!bytes) return json(res, 404, { error: "UPDATES_NOT_PUBLISHED" });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Length": bytes.length, "Cache-Control": "no-store" });
        return res.end(method === "HEAD" ? undefined : bytes);
      }
      if (path.startsWith("/updates/files/") && ["GET", "HEAD"].includes(method)) {
        let rel;
        try { rel = decodeURIComponent(path.slice("/updates/files/".length)); } catch { fail("NOT_FOUND", 404); }
        if (!rel || rel.includes("\0") || rel.includes("\\")) fail("NOT_FOUND", 404);
        const filesRoot = resolve(updatesDir, "files");
        const target = resolve(filesRoot, rel);
        if (!target.startsWith(filesRoot + sep)) fail("NOT_FOUND", 404);
        const st = await stat(target).catch(() => null);
        if (!st || !st.isFile()) return json(res, 404, { error: "NOT_FOUND" });
        res.writeHead(200, {
          "Content-Type": mime[extname(target).toLowerCase()] || "application/octet-stream",
          "Content-Length": st.size,
          "Cache-Control": "no-cache"
        });
        if (method === "HEAD") return res.end();
        const stream = createReadStream(target);
        stream.on("error", () => { if (!res.destroyed) res.destroy(); });
        stream.pipe(res);
        return;
      }
      if (path.startsWith("/api/")) fail("NOT_FOUND", 404);
      if (!["GET","HEAD"].includes(method)) fail("METHOD_NOT_ALLOWED", 405);
      const dist = join(ROOT, "dist");
      let decoded;
      try { decoded = decodeURIComponent(path); } catch { fail("NOT_FOUND", 404); }
      if (decoded.includes("\0") || decoded.includes("\\") || decoded.split("/").some(seg => seg.startsWith("."))) fail("NOT_FOUND", 404);
      const requested = resolve(dist, "." + decoded);
      if (requested !== dist && !requested.startsWith(dist + "/") && !requested.startsWith(dist + "\\")) fail("NOT_FOUND",404);
      let file = requested;
      if (!extname(file)) file = join(dist,"index.html");
      const bytes = await readFile(file).catch(() => null);
      if (!bytes) return json(res,404,{ error:"NOT_FOUND" });
      res.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream", "Cache-Control": [".html",".json"].includes(extname(file)) ? "no-cache" : "public, max-age=3600" });
      res.end(method === "HEAD" ? undefined : bytes);
    } catch (error) {
      if (res.headersSent) { res.end(); return; }
      json(res, error.status || 500, { error: error.status ? error.message : "SERVER_ERROR" });
    }
  });
  return { server, db, guildEmblems, close: () => { if (driveTimer) clearInterval(driveTimer); if (mmotopTimer) clearInterval(mmotopTimer); server.closeAllConnections(); return new Promise(done => server.close(() => {db.close();done();})); } };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const portal = await createPortal();
  const guildAtlasTimer = portal.guildEmblems.startAutoSync(5000);
  portal.server.on("close", () => clearInterval(guildAtlasTimer));
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 4177);
  portal.server.listen(port,host,() => console.log("Portal " + (process.env.PUBLIC_URL || `http://${host}:${port}`)));
}
