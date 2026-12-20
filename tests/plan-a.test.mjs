import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import net from "node:net";
import { createPortal } from "../server.mjs";

const root = resolve("data/test-runs");

async function start(t, options = {}) {
  const dir = await mkdtemp(join(root, "plan-a-"));
  const app = await createPortal({ dataDir: dir, ...options });
  await new Promise(done => app.server.listen(0, "127.0.0.1", done));
  const base = "http://127.0.0.1:" + app.server.address().port;
  t.after(async () => {
    await app.close();
    assert(dir.startsWith(root));
    await rm(dir, { recursive: true, force: true });
  });
  const call = async (path, data, headers = {}, method = data !== undefined && data !== null ? "POST" : "GET") => {
    const response = await fetch(base + "/api" + path, {
      method,
      headers: { ...(data !== undefined && data !== null ? { "Content-Type": "application/json" } : {}), ...headers },
      body: data !== undefined && data !== null ? JSON.stringify(data) : undefined
    });
    const text = await response.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: response.status, data: parsed, headers: response.headers, cookie: response.headers.get("set-cookie") };
  };
  return { app, dir, base, call };
}

async function latestMail(dir) {
  const files = (await readdir(join(dir, "mail"))).filter(f => f.endsWith(".json"));
  const msgs = await Promise.all(files.map(async f => JSON.parse(await readFile(join(dir, "mail", f), "utf8"))));
  msgs.sort((a, b) => b.created_at - a.created_at);
  return msgs[0];
}

function tokenFromLink(link) {
  return new URLSearchParams(link.split("?")[1]).get("token");
}

test("Task 1: custom admin NaomySalazar, admin password change, portal-only reg, email change, password reset and resilient Drive queue", async t => {
  const driveCalls = [];
  let failDrive = true;
  const driveFetch = async (url, init) => {
    driveCalls.push({ url, body: JSON.parse(init.body) });
    if (failDrive) return { ok: false, status: 500, text: async () => "boom" };
    return { ok: true, status: 200, text: async () => "ok" };
  };
  const { call, app, dir } = await start(t, {
    driveWebhookUrl: "https://script.google.test/exec",
    driveWebhookSecret: "drive-secret-1",
    driveFetch,
    allowPortalOnlyReg: true
  });

  // 1) Custom admin username NaomySalazar
  const setup = await call("/admin/setup", { username: "NaomySalazar", email: "naomy@example.test", password: "AdminStrongPassword1#" });
  assert.equal(setup.status, 201);
  const adminLogin = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.username, "NaomySalazar");
  assert.equal(adminLogin.data.user.role, "admin");
  const adminHeaders = { Cookie: adminLogin.cookie.split(";")[0] };

  // Admin password change
  assert.equal((await call("/admin/password", { currentPassword: "wrong", newPassword: "AdminStrongPassword2#" }, adminHeaders)).status, 401);
  assert.equal((await call("/admin/password", { currentPassword: "AdminStrongPassword1#", newPassword: "AdminStrongPassword2#" }, adminHeaders)).status, 200);
  assert.equal((await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword2#" })).status, 200);

  // 2) Player registers & verifies even while Drive returns 500 -> does NOT block verification
  assert.equal((await call("/auth/register", { username: "jugador1", email: "j1@example.test", password: "PlayerPassword123!" })).status, 201);
  const mail1 = await latestMail(dir);
  assert.equal((await call("/auth/verify", { token: tokenFromLink(mail1.link) })).status, 200);

  const userRow = app.db.prepare("SELECT vote_ref, leaves_pending, leaves_delivered_total FROM users WHERE username='jugador1'").get();
  assert.match(userRow.vote_ref, /^[a-f0-9]{16,}$/);
  assert.equal(userRow.leaves_pending, 0);
  assert.equal(userRow.leaves_delivered_total, 0);

  // Drive queue has account_created pending and leaks NO password
  const q1 = await call("/admin/drive", null, adminHeaders);
  assert.equal(q1.status, 200);
  assert.equal(q1.data.items.length, 1);
  assert.equal(q1.data.items[0].event_type, "account_created");
  assert.equal(q1.data.items[0].status, "pending");
  assert(!JSON.stringify(q1.data.items[0]).includes("PlayerPassword123"));

  // Retry succeeds when Drive recovers
  failDrive = false;
  const retryRes = await call("/admin/drive/retry", {}, adminHeaders);
  assert.equal(retryRes.status, 200);
  const q2 = await call("/admin/drive", null, adminHeaders);
  assert.equal(q2.data.items[0].status, "synced");
  assert.equal(driveCalls.at(-1).body.secret, "drive-secret-1");

  // 3) Email change flow
  const pLogin = await call("/auth/login", { login: "jugador1", password: "PlayerPassword123!" });
  const pHeaders = { Cookie: pLogin.cookie.split(";")[0] };
  assert.equal((await call("/auth/change-email", { newEmail: "nuevo@example.test", password: "PlayerPassword123!" }, pHeaders)).status, 200);
  const mail2 = await latestMail(dir);
  assert.equal(mail2.email, "nuevo@example.test");
  assert.equal((await call("/auth/verify", { token: tokenFromLink(mail2.link) })).status, 200);
  assert.equal(app.db.prepare("SELECT email FROM users WHERE username='jugador1'").get().email, "nuevo@example.test");

  // 4) Password reset flow
  assert.equal((await call("/auth/request-reset", { email: "nuevo@example.test" })).status, 200);
  const mail3 = await latestMail(dir);
  assert.equal((await call("/auth/reset-password", { token: tokenFromLink(mail3.link), password: "NewPlayerPassword456!" })).status, 200);
  assert.equal((await call("/auth/login", { login: "jugador1", password: "NewPlayerPassword456!" })).status, 200);
});

test("Task 2: vote postbacks enforce secret + allowed_ips, separate callerIp from voterIp, enforce 24h cooldown and queue/sync leaves", async t => {
  const delivered = [];
  let realmRewardsEnabled = false;
  const deliverLeaves = async payload => {
    if (!realmRewardsEnabled) return { delivered: false, queued: true };
    delivered.push(payload);
    return { delivered: true };
  };
  const { call, app, dir, base } = await start(t, { deliverLeaves, trustLoopbackProxy: true });

  await call("/admin/setup", { username: "NaomySalazar", email: "naomy@example.test", password: "AdminStrongPassword1#" });
  const aLogin = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  const aHeaders = { Cookie: aLogin.cookie.split(";")[0] };

  // Register & verify 2 players
  for (const [u, e] of [["votante1", "v1@example.test"], ["votante2", "v2@example.test"]]) {
    await call("/auth/register", { username: u, email: e, password: "PlayerPassword123!" });
    const mail = await latestMail(dir);
    await call("/auth/verify", { token: tokenFromLink(mail.link) });
  }
  const p1 = app.db.prepare("SELECT id, vote_ref FROM users WHERE username='votante1'").get();
  const p2 = app.db.prepare("SELECT id, vote_ref FROM users WHERE username='votante2'").get();

  // Admin updates topg site with allowed_ips and known secret
  const sitesRes = await call("/admin/vote-sites", null, aHeaders);
  assert.equal(sitesRes.status, 200);
  assert.equal(sitesRes.data.sites.length, 5);
  const sites = sitesRes.data.sites.map(s => s.id === "topg"
    ? { ...s, postback_secret: "sec-topg-999", allowed_ips: "198.51.100.10", reward_leaves: 60 }
    : s);
  assert.equal((await call("/admin/vote-sites", { sites }, aHeaders, "PUT")).status, 200);

  // 1) Wrong secret -> 403
  const badSec = await fetch(`${base}/api/vote/postback/topg?secret=wrong&p_resp=${p1.vote_ref}&ip=203.0.113.5`, {
    headers: { "CF-Connecting-IP": "198.51.100.10" }
  });
  assert.equal(badSec.status, 403);

  // 2) Wrong toplist caller IP -> 403
  const badIp = await fetch(`${base}/api/vote/postback/topg?secret=sec-topg-999&p_resp=${p1.vote_ref}&ip=203.0.113.5`, {
    headers: { "CF-Connecting-IP": "198.51.100.99" }
  });
  assert.equal(badIp.status, 403);

  // 3) Valid TopG postback for votante1 -> 200 credited (queued_for_realm)
  const ok1 = await fetch(`${base}/api/vote/postback/topg?secret=sec-topg-999&p_resp=${p1.vote_ref}&ip=203.0.113.5`, {
    headers: { "CF-Connecting-IP": "198.51.100.10" }
  });
  assert.equal(ok1.status, 200);
  const ok1Json = await ok1.json();
  assert.equal(ok1Json.credited, true);
  assert.equal(ok1Json.deliveryStatus, "queued_for_realm");
  assert.equal(app.db.prepare("SELECT leaves_pending FROM users WHERE id=?").get(p1.id).leaves_pending, 60);

  // 4) Duplicate vote for votante1 within 24h -> not credited
  const dup1 = await (await fetch(`${base}/api/vote/postback/topg?secret=sec-topg-999&p_resp=${p1.vote_ref}&ip=203.0.113.6`, {
    headers: { "CF-Connecting-IP": "198.51.100.10" }
  })).json();
  assert.equal(dup1.credited, false);
  assert.equal(dup1.reason, "COOLDOWN_ACCOUNT");

  // 5) votante2 with SAME voter_ip 203.0.113.5 -> blocked by COOLDOWN_IP
  const sameIp = await (await fetch(`${base}/api/vote/postback/topg?secret=sec-topg-999&p_resp=${p2.vote_ref}&ip=203.0.113.5`, {
    headers: { "CF-Connecting-IP": "198.51.100.10" }
  })).json();
  assert.equal(sameIp.credited, false);
  assert.equal(sameIp.reason, "COOLDOWN_IP");

  // 6) votante2 WITHOUT voter_ip (same CF-Connecting-IP 198.51.100.10!) -> MUST succeed (proves callerIp != voterIp)
  const noVoterIp = await (await fetch(`${base}/api/vote/postback/topg?secret=sec-topg-999&p_resp=${p2.vote_ref}`, {
    headers: { "CF-Connecting-IP": "198.51.100.10" }
  })).json();
  assert.equal(noVoterIp.credited, true);
  assert.equal(app.db.prepare("SELECT leaves_pending FROM users WHERE id=?").get(p2.id).leaves_pending, 60);

  // 7) Player views /api/vote/sites -> sees personalized URL & cooldown
  const p1Login = await call("/auth/login", { login: "votante1", password: "PlayerPassword123!" });
  const p1Headers = { Cookie: p1Login.cookie.split(";")[0] };
  const playerSites = await call("/vote/sites", null, p1Headers);
  assert.equal(playerSites.status, 200);
  const topgPlayer = playerSites.data.sites.find(s => s.id === "topg");
  assert(topgPlayer.voteUrl.includes(p1.vote_ref));
  assert(topgPlayer.nextVoteAt > Date.now());
  assert.equal(playerSites.data.leavesPending, 60);

  // 8) Phase 2 sync: link game_id for votante1, enable realmRewardsEnabled, run /api/admin/rewards/sync
  app.db.prepare("INSERT INTO game_profiles(user_id,web_ref,legacy,game_id,game_name) VALUES(?,?,0,1024,'votante1g')")
    .run(p1.id, "a".repeat(64));
  realmRewardsEnabled = true;
  const syncRes = await call("/admin/rewards/sync", {}, aHeaders);
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.data.deliveredCount, 1);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].gameId, 1024);
  assert.equal(delivered[0].leaves, 60);
  const p1After = app.db.prepare("SELECT leaves_pending, leaves_delivered_total FROM users WHERE id=?").get(p1.id);
  assert.equal(p1After.leaves_pending, 0);
  assert.equal(p1After.leaves_delivered_total, 60);
  // votante2 has no linked game_id -> stays safely in leaves_pending
  assert.equal(app.db.prepare("SELECT leaves_pending FROM users WHERE id=?").get(p2.id).leaves_pending, 60);
});

// 1x1 valid PNG pixel
const VALID_PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const FAKE_HTML_AS_PNG = "data:image/png;base64," + Buffer.from("<script>alert(1)</script>").toString("base64");

test("Task 3: QR upload, magic-byte voucher validation, SMTP attachment email, editable approval and double-review guard", async t => {
  const emails = [];
  const smtp = net.createServer(socket => {
    socket.write("220 localhost test SMTP\r\n");
    let buffer = "", dataMode = false, message = "";
    socket.on("data", chunk => {
      buffer += chunk.toString();
      while (buffer.includes("\r\n")) {
        const end = buffer.indexOf("\r\n"), line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
        if (dataMode) {
          if (line === ".") { dataMode = false; emails.push(message); socket.write("250 accepted\r\n"); }
          else message += line + "\n";
          continue;
        }
        if (/^EHLO|^HELO/.test(line)) socket.write("250 localhost\r\n");
        else if (line === "DATA") { dataMode = true; message = ""; socket.write("354 End data\r\n"); }
        else if (line === "QUIT") socket.end("221 bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise(done => smtp.listen(0, "127.0.0.1", done));
  t.after(() => new Promise(done => smtp.close(done)));

  const { call, app, dir, base } = await start(t, {
    mailMode: "smtp",
    smtp: { host: "127.0.0.1", port: smtp.address().port, secure: false },
    adminNotifyEmail: "naomy@example.test"
  });

  await call("/admin/setup", { username: "NaomySalazar", email: "naomy@example.test", password: "AdminStrongPassword1#" });
  const aLogin = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  const aHeaders = { Cookie: aLogin.cookie.split(";")[0] };

  // 1) Admin uploads QR PNG
  assert.equal((await call("/admin/qr", { image: VALID_PNG_DATA_URL }, aHeaders)).status, 200);
  const qrRes = await fetch(base + "/api/public/qr");
  assert.equal(qrRes.status, 200);
  assert.equal(qrRes.headers.get("content-type"), "image/png");

  // Create verified player directly in DB for fast isolated setup
  await call("/auth/register", { username: "donador1", email: "d1@example.test", password: "PlayerPassword123!" });
  app.db.prepare("UPDATE users SET verified=1 WHERE username='donador1'").run();
  const pLogin = await call("/auth/login", { login: "donador1", password: "PlayerPassword123!" });
  const pHeaders = { Cookie: pLogin.cookie.split(";")[0] };
  emails.length = 0;

  // 2) Fake HTML disguised as PNG -> rejected 400 INVALID_IMAGE and 0 files in data/vouchers
  const badVoucher = await call("/recharges", {
    gameName: "donador1g", characterName: "EyrdaHero", amountPaid: "$10", referenceCode: "OP-BAD",
    leavesRequested: 1000, voucherImage: FAKE_HTML_AS_PNG
  }, pHeaders);
  assert.equal(badVoucher.status, 400);
  assert.equal(badVoucher.data.error, "INVALID_IMAGE");
  const voucherFilesBefore = await readdir(join(dir, "vouchers")).catch(() => []);
  assert.equal(voucherFilesBefore.length, 0);

  // 3) Valid PNG voucher -> 201, SMTP email sent with attachment to admin, voucher private to admin
  const okVoucher = await call("/recharges", {
    gameName: "donador1g", characterName: "EyrdaHero", amountPaid: "$12 USD", referenceCode: "OP-778899",
    leavesRequested: 1000, voucherImage: VALID_PNG_DATA_URL
  }, pHeaders);
  assert.equal(okVoucher.status, 201);
  const rid = okVoucher.data.id;
  assert.equal(emails.length, 1);
  assert.match(emails[0], /OP-778899/);
  assert.match(emails[0], /Content-Type: image\/png/i);

  // Non-admin cannot view voucher
  assert.equal((await fetch(`${base}/api/admin/vouchers/${rid}`, { headers: pHeaders })).status, 403);
  const adminVoucherImg = await fetch(`${base}/api/admin/vouchers/${rid}`, { headers: aHeaders });
  assert.equal(adminVoucherImg.status, 200);
  assert.equal(adminVoucherImg.headers.get("content-type"), "image/png");

  // 4) Admin approves adjusting leavesApproved from 1000 -> 1250 and confirming gameName
  const review1 = await call(`/admin/recharges/${rid}/review`, {
    action: "approve", leavesApproved: 1250, gameName: "donador1g", adminNote: "Verificado por QR"
  }, aHeaders);
  assert.equal(review1.status, 200);
  assert.equal(app.db.prepare("SELECT leaves_pending FROM users WHERE username='donador1'").get().leaves_pending, 1250);
  assert.equal(emails.length, 2); // player notification sent

  // 5) Double-review guard -> 409 ALREADY_REVIEWED, balance unchanged
  const review2 = await call(`/admin/recharges/${rid}/review`, {
    action: "approve", leavesApproved: 1250, gameName: "donador1g", adminNote: "Duplicado"
  }, aHeaders);
  assert.equal(review2.status, 409);
  assert.equal(review2.data.error, "ALREADY_REVIEWED");
  assert.equal(app.db.prepare("SELECT leaves_pending FROM users WHERE username='donador1'").get().leaves_pending, 1250);
});

test("Task 4: admin publishes YouTube/Twitch/MP4 videos, rejects untrusted video URLs, uploads news images and sets safe CSP", async t => {
  const { call, base } = await start(t);
  await call("/admin/setup", { username: "NaomySalazar", email: "naomy@example.test", password: "AdminStrongPassword1#" });
  const aLogin = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  const aHeaders = { Cookie: aLogin.cookie.split(";")[0] };

  // 1) Upload news cover image
  const mediaRes = await call("/admin/media", { image: VALID_PNG_DATA_URL }, aHeaders);
  assert.equal(mediaRes.status, 201);
  assert.match(mediaRes.data.url, /^\/api\/media\/media-[a-f0-9-]+\.png$/);
  const served = await fetch(base + mediaRes.data.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");

  // 2) Publish valid videos + news with imageUrl & videoUrl
  const pub = await call("/public");
  const content = pub.data.content;
  content.videos = [
    { id: "v1", date: "2026-11-20", category: { es: "TRAILER", en: "TRAILER" }, title: { es: "Presentación", en: "Trailer" }, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    { id: "v2", date: "2026-11-20", category: { es: "STREAM", en: "STREAM" }, title: { es: "Directo", en: "Stream" }, url: "https://www.twitch.tv/forsakenhibrido" }
  ];
  content.news[0].imageUrl = mediaRes.data.url;
  content.news[0].videoUrl = "https://youtu.be/dQw4w9WgXcQ";
  assert.equal((await call("/admin/content", content, aHeaders, "PUT")).status, 200);
  const after = (await call("/public")).data.content;
  assert.equal(after.videos.length, 2);
  assert.equal(after.news[0].imageUrl, mediaRes.data.url);

  // 3) Untrusted video URL rejected
  const badContent = structuredClone(content);
  badContent.videos = [{ id: "bad", date: "2026-11-20", category: { es: "X", en: "X" }, title: { es: "Bad", en: "Bad" }, url: "https://evil.test/embed.html" }];
  assert.equal((await call("/admin/content", badContent, aHeaders, "PUT")).status, 400);

  // 4) CSP includes safe frame-src and media-src
  const homeRes = await fetch(base + "/");
  const csp = homeRes.headers.get("content-security-policy") || "";
  assert.match(csp, /frame-src https:\/\/www\.youtube-nocookie\.com https:\/\/player\.twitch\.tv/);
  assert.match(csp, /media-src 'self' https:/);
});

test("Fix Pass: Drive rejects HTTP 200 {ok:false}, concurrent vote postbacks credit once, MMOTop polling works, stale change-email token rejected", async t => {
  // 1) Apps Script returns HTTP 200 with { ok: false, error: "UNAUTHORIZED" } -> MUST remain pending!
  let driveMode = "app_script_error";
  const driveFetch = async () => {
    if (driveMode === "app_script_error") {
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: false, error: "UNAUTHORIZED" }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
  };

  let deliverDelayMs = 40;
  const delivered = [];
  const deliverLeaves = async payload => {
    await new Promise(r => setTimeout(r, deliverDelayMs));
    delivered.push(payload);
    return { delivered: true };
  };

  const mmotopBody = "99001\t2026-11-20 12:00:00\t203.0.113.77\traceuser\n";
  const mmotopFetch = async () => ({ ok: true, status: 200, text: async () => mmotopBody });

  const { call, app, dir, base } = await start(t, {
    driveWebhookUrl: "https://script.google.test/exec",
    driveWebhookSecret: "bad-secret",
    driveFetch,
    deliverLeaves,
    mmotopFetch,
    trustLoopbackProxy: true
  });

  await call("/admin/setup", { username: "NaomySalazar", email: "naomy@example.test", password: "AdminStrongPassword1#" });
  const aLogin = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  const aHeaders = { Cookie: aLogin.cookie.split(";")[0] };

  // Register & verify raceuser
  await call("/auth/register", { username: "raceuser", email: "race@example.test", password: "PlayerPassword123!" });
  const m0 = await latestMail(dir);
  await call("/auth/verify", { token: tokenFromLink(m0.link) });
  // Force retry so we observe result deterministically
  await call("/admin/drive/retry", {}, aHeaders);
  const driveAfterErr = await call("/admin/drive", null, aHeaders);
  assert.equal(driveAfterErr.data.items[0].status, "pending", "HTTP 200 {ok:false} must NOT be marked synced");
  assert.match(driveAfterErr.data.items[0].last_error, /UNAUTHORIZED/);

  driveMode = "ok";
  await call("/admin/drive/retry", {}, aHeaders);
  assert.equal((await call("/admin/drive", null, aHeaders)).data.items[0].status, "synced");

  // 2) Stale change-email token from Email A must NOT confirm newer Email B
  const pLogin = await call("/auth/login", { login: "raceuser", password: "PlayerPassword123!" });
  const pHeaders = { Cookie: pLogin.cookie.split(";")[0] };
  await call("/auth/change-email", { newEmail: "emailA@example.test", password: "PlayerPassword123!" }, pHeaders);
  const tokenA = tokenFromLink((await latestMail(dir)).link);
  await call("/auth/change-email", { newEmail: "emailB@example.test", password: "PlayerPassword123!" }, pHeaders);
  const tokenB = tokenFromLink((await latestMail(dir)).link);
  assert.equal((await call("/auth/verify", { token: tokenA })).status, 400, "Stale tokenA must be invalidated");
  assert.equal((await call("/auth/verify", { token: tokenB })).status, 200);
  assert.equal(app.db.prepare("SELECT email FROM users WHERE username='raceuser'").get().email, "emailb@example.test");

  // 3) Concurrent vote postbacks with async deliverLeaves -> credit EXACTLY ONCE, zero 500s
  const uRow = app.db.prepare("SELECT id, vote_ref FROM users WHERE username='raceuser'").get();
  app.db.prepare("INSERT INTO game_profiles(user_id,web_ref,legacy,game_id,game_name) VALUES(?,?,0,2048,'raceuserg')")
    .run(uRow.id, "b".repeat(64));
  const sitesRes = await call("/admin/vote-sites", null, aHeaders);
  const sites = sitesRes.data.sites.map(s =>
    s.id === "topg" ? { ...s, postback_secret: "sec-race-1", reward_leaves: 75 }
      : s.id === "mmotop" ? { ...s, enabled: 1, poll_url: "https://mmotop.test/votes.txt", reward_leaves: 40 }
        : s
  );
  await call("/admin/vote-sites", { sites }, aHeaders, "PUT");

  const [r1, r2] = await Promise.all([
    fetch(`${base}/api/vote/postback/topg?secret=sec-race-1&p_resp=${uRow.vote_ref}&ip=203.0.113.88&vote_id=V-999`),
    fetch(`${base}/api/vote/postback/topg?secret=sec-race-1&p_resp=${uRow.vote_ref}&ip=203.0.113.88&vote_id=V-999`)
  ]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const j1 = await r1.json(), j2 = await r2.json();
  assert.equal([j1.credited, j2.credited].filter(Boolean).length, 1, "Only ONE concurrent postback may credit");
  assert.equal(delivered.length, 1);
  assert.equal(app.db.prepare("SELECT leaves_delivered_total FROM users WHERE id=?").get(uRow.id).leaves_delivered_total, 75);

  // 4) MMOTop polling endpoint processes mmotop log and deduplicates on second run
  const poll1 = await call("/admin/vote-sites/poll", {}, aHeaders);
  assert.equal(poll1.status, 200);
  assert.equal(poll1.data.credited, 1);
  const poll2 = await call("/admin/vote-sites/poll", {}, aHeaders);
  assert.equal(poll2.data.credited, 0);
  assert.equal(app.db.prepare("SELECT leaves_delivered_total FROM users WHERE id=?").get(uRow.id).leaves_delivered_total, 115);
});

test("Direct registration without email verification passes real email to realm and issues CORS sessionToken", async t => {
  const realmCalls = [];
  const realm = async payload => {
    realmCalls.push(payload);
    return { id: 4096, name: payload.name };
  };
  const { call, app } = await start(t, {
    realm,
    requireEmailVerification: false,
    allowPortalOnlyReg: true,
    corsOrigins: ["https://salo-showroom.github.io"]
  });
  const pub = await call("/public");
  assert.equal(pub.status, 200);
  assert.equal(pub.data.registration, true);
  assert.equal(pub.data.requireEmailVerification, false);

  const reg = await call("/auth/register", {
    username: "DirectUser",
    email: "RealPlayer@Example.Com",
    password: "PortalPassword123!",
    gameName: "direct01",
    gamePassword: "GamePass123456"
  }, {
    Origin: "https://salo-showroom.github.io",
    "Sec-Fetch-Site": "cross-site"
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.autoVerified, true);
  assert.equal(reg.data.gameName, "direct01");
  assert.match(reg.data.sessionToken, /^[a-f0-9]{64}$/);
  assert.equal(reg.headers.get("access-control-allow-origin"), "https://salo-showroom.github.io");
  assert.equal(realmCalls.length, 1);
  assert.equal(realmCalls[0].action, "activate");
  assert.equal(realmCalls[0].name, "direct01");
  assert.equal(realmCalls[0].email, "realplayer@example.com");

  const me = await call("/me", null, {
    Origin: "https://salo-showroom.github.io",
    Authorization: "Bearer " + reg.data.sessionToken
  }, "GET");
  assert.equal(me.status, 200);
  assert.equal(me.data.user.gameName, "direct01");
  assert.equal(app.db.prepare("SELECT email, verified FROM users WHERE username='DirectUser'").get().verified, 1);
});
