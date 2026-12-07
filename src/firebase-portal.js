const FB_API_KEY = "AIzaSyBCoNT4blGEHEH04TFGk0JZ9XBEHLa2LiA";
const FB_PROJECT_ID = "forsaken-hibrido";
const AUTH_BASE = "https://identitytoolkit.googleapis.com/v1";
const TOKEN_URL = `https://securetoken.googleapis.com/v1/token?key=${FB_API_KEY}`;
const FS_BASE = `https://firestore.googleapis.com/v1/projects/${FB_PROJECT_ID}/databases/(default)/documents`;
const STORAGE_KEY = "fw-fb-session";

function readSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSession(sess) {
  try {
    if (sess) localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function toFsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === "object") {
    const fields = {};
    for (const [k, val] of Object.entries(v)) fields[k] = toFsValue(val);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function fromFsValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromFsValue);
  if ("mapValue" in v) return fromFsFields(v.mapValue.fields || {});
  return null;
}

function fromFsFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromFsValue(v);
  return out;
}

function toFsDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = toFsValue(v);
  return { fields };
}

async function authPost(op, payload, lang) {
  const headers = { "Content-Type": "application/json" };
  if (lang) headers["X-Firebase-Locale"] = lang === "en" ? "en" : "es";
  const r = await fetch(`${AUTH_BASE}/accounts:${op}?key=${FB_API_KEY}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || "SERVER_ERROR";
    const err = Error(msg);
    err.fbCode = msg;
    throw err;
  }
  return j;
}

async function ensureSession() {
  const sess = readSession();
  if (!sess?.idToken || !sess?.refreshToken) return null;
  if (Date.now() < (sess.expiresAt || 0) - 60000) return sess;
  try {
    const r = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: sess.refreshToken })
    });
    const j = await r.json();
    if (!r.ok || !j.id_token) {
      writeSession(null);
      return null;
    }
    const updated = {
      ...sess,
      idToken: j.id_token,
      refreshToken: j.refresh_token || sess.refreshToken,
      uid: j.user_id || sess.uid,
      expiresAt: Date.now() + Number(j.expires_in || 3600) * 1000
    };
    writeSession(updated);
    return updated;
  } catch {
    return sess;
  }
}

async function fsGet(docPath, idToken) {
  const headers = idToken ? { Authorization: `Bearer ${idToken}` } : {};
  const r = await fetch(`${FS_BASE}/${docPath}`, { headers });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j?.error?.status || "SERVER_ERROR");
  return fromFsFields(j.fields || {});
}

async function fsSet(docPath, data, idToken, createOnly = false) {
  const qs = createOnly ? "?currentDocument.exists=false" : "";
  const r = await fetch(`${FS_BASE}/${docPath}${qs}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(toFsDoc(data))
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const status = j?.error?.status || "";
    if (status === "ALREADY_EXISTS" || status === "FAILED_PRECONDITION" || status === "PERMISSION_DENIED") {
      throw Error("ALREADY_EXISTS");
    }
    throw Error("SERVER_ERROR");
  }
  return fromFsFields(j.fields || {});
}

async function fsAdd(collPath, data, idToken) {
  const r = await fetch(`${FS_BASE}/${collPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(toFsDoc(data))
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error("SERVER_ERROR");
  return String(j.name || "").split("/").pop();
}

async function fsList(collPath, idToken) {
  const r = await fetch(`${FS_BASE}/${collPath}?pageSize=100`, {
    headers: { Authorization: `Bearer ${idToken}` }
  });
  if (r.status === 404) return [];
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error("SERVER_ERROR");
  return (j.documents || []).map(d => ({
    id: String(d.name || "").split("/").pop(),
    ...fromFsFields(d.fields || {})
  }));
}

async function fsDelete(docPath, idToken) {
  const r = await fetch(`${FS_BASE}/${docPath}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${idToken}` }
  });
  if (!r.ok && r.status !== 404) throw Error("SERVER_ERROR");
}

function buildUserObject(uid, email, displayName, profile = {}) {
  return {
    id: uid,
    username: profile.username || displayName || email?.split("@")[0] || "Jugador",
    email: profile.email || email || "",
    role: profile.role === "admin" ? "admin" : "player",
    verified: true,
    voteRef: null,
    leavesPending: Number(profile.leavesPending || 0),
    leavesDeliveredTotal: Number(profile.leavesDeliveredTotal || 0),
    pendingEmail: null,
    gameName: profile.gameName || null,
    pendingApproval: false
  };
}

export function isFirebasePortalHost() {
  return typeof location !== "undefined" && location.hostname.endsWith(".github.io");
}

export function handlesFirebaseRoute(path) {
  return isFirebasePortalHost() && (
    path === "/me" ||
    path === "/auth/register" ||
    path === "/auth/login" ||
    path === "/auth/logout" ||
    path === "/auth/request-reset" ||
    path === "/builds"
  );
}

export async function firebaseApi(path, data, method = data ? "POST" : "GET") {
  if (path === "/me" && method === "GET") {
    const sess = await ensureSession();
    if (!sess) return { user: null };
    const profile = await fsGet(`users/${sess.uid}`, sess.idToken).catch(() => ({}));
    return { user: buildUserObject(sess.uid, sess.email, sess.displayName, profile || {}) };
  }

  if (path === "/auth/register" && method === "POST") {
    const username = String(data?.username || "").trim();
    const email = String(data?.email || "").trim().toLowerCase();
    const password = String(data?.password || "");
    if (!/^[a-zA-Z0-9_]{4,20}$/.test(username) || ["admin", "administrator", "administrador"].includes(username.toLowerCase())) {
      throw Error("INVALID_USERNAME");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw Error("INVALID_EMAIL");
    }
    if (password.length < 10 || password.length > 128) {
      throw Error("PASSWORD_LENGTH");
    }

    const unameKey = username.toLowerCase();
    const existingUname = await fsGet(`usernames/${unameKey}`).catch(() => null);
    if (existingUname) throw Error("ACCOUNT_EXISTS");

    let signUp;
    try {
      signUp = await authPost("signUp", { email, password, returnSecureToken: true });
    } catch (err) {
      const c = err.fbCode || "";
      if (c.includes("EMAIL_EXISTS")) throw Error("ACCOUNT_EXISTS");
      if (c.includes("INVALID_EMAIL")) throw Error("INVALID_EMAIL");
      if (c.includes("WEAK_PASSWORD")) throw Error("PASSWORD_LENGTH");
      if (c.includes("TOO_MANY_ATTEMPTS")) throw Error("TOO_MANY_ATTEMPTS");
      throw Error("SERVER_ERROR");
    }

    const nowIso = new Date().toISOString();
    try {
      await fsSet(`usernames/${unameKey}`, { uid: signUp.localId, username, email, createdAt: nowIso }, signUp.idToken, true);
      await fsSet(`users/${signUp.localId}`, {
        username,
        email,
        role: "player",
        verified: true,
        leavesPending: 0,
        leavesDeliveredTotal: 0,
        createdAt: nowIso
      }, signUp.idToken);
      await authPost("update", { idToken: signUp.idToken, displayName: username, returnSecureToken: false }).catch(() => {});
    } catch (err) {
      await authPost("delete", { idToken: signUp.idToken }).catch(() => {});
      if (err.message === "ALREADY_EXISTS") throw Error("ACCOUNT_EXISTS");
      throw Error("SERVER_ERROR");
    }

    writeSession({
      idToken: signUp.idToken,
      refreshToken: signUp.refreshToken,
      uid: signUp.localId,
      email,
      displayName: username,
      expiresAt: Date.now() + Number(signUp.expiresIn || 3600) * 1000
    });

    return {
      ok: true,
      autoVerified: true,
      mailMode: "firebase",
      user: buildUserObject(signUp.localId, email, username, { username, email, role: "player" })
    };
  }

  if (path === "/auth/login" && method === "POST") {
    const loginRaw = String(data?.login || "").trim();
    const password = String(data?.password || "");
    if (!loginRaw || !password || password.length > 128) throw Error("LOGIN_FAILED");

    let email = loginRaw;
    if (!loginRaw.includes("@")) {
      const rec = await fsGet(`usernames/${loginRaw.toLowerCase()}`).catch(() => null);
      if (!rec?.email) throw Error("LOGIN_FAILED");
      email = rec.email;
    }

    let signIn;
    try {
      signIn = await authPost("signInWithPassword", { email, password, returnSecureToken: true });
    } catch (err) {
      const c = err.fbCode || "";
      if (c.includes("TOO_MANY_ATTEMPTS")) throw Error("TOO_MANY_ATTEMPTS");
      throw Error("LOGIN_FAILED");
    }

    writeSession({
      idToken: signIn.idToken,
      refreshToken: signIn.refreshToken,
      uid: signIn.localId,
      email: signIn.email || email,
      displayName: signIn.displayName || "",
      expiresAt: Date.now() + Number(signIn.expiresIn || 3600) * 1000
    });

    const profile = await fsGet(`users/${signIn.localId}`, signIn.idToken).catch(() => ({}));
    return { user: buildUserObject(signIn.localId, signIn.email || email, signIn.displayName, profile || {}) };
  }

  if (path === "/auth/logout" && method === "POST") {
    writeSession(null);
    return { ok: true };
  }

  if (path === "/auth/request-reset" && method === "POST") {
    const email = String(data?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error("INVALID_EMAIL");
    try {
      await authPost("sendOobCode", { requestType: "PASSWORD_RESET", email }, data?.language);
    } catch (err) {
      const c = err.fbCode || "";
      if (c.includes("INVALID_EMAIL")) throw Error("INVALID_EMAIL");
      if (c.includes("TOO_MANY_ATTEMPTS")) throw Error("TOO_MANY_ATTEMPTS");
      if (!c.includes("EMAIL_NOT_FOUND")) throw Error("MAIL_FAILED");
    }
    return { ok: true };
  }

  if (path === "/builds" && method === "GET") {
    const sess = await ensureSession();
    if (!sess) throw Error("LOGIN_REQUIRED");
    const docs = await fsList(`users/${sess.uid}/builds`, sess.idToken);
    docs.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return {
      builds: docs.map(d => ({
        id: d.id,
        name: d.name || "Build",
        profile: d.profile || "",
        ranks: typeof d.ranks === "string" ? d.ranks : JSON.stringify(d.ranks || {})
      }))
    };
  }

  if (path === "/builds" && method === "POST") {
    const sess = await ensureSession();
    if (!sess) throw Error("LOGIN_REQUIRED");
    const name = String(data?.name || "Build").trim().slice(0, 80) || "Build";
    const profile = String(data?.profile || "");
    const ranks = JSON.stringify(data?.ranks || {});
    const id = await fsAdd(`users/${sess.uid}/builds`, {
      name,
      profile,
      ranks,
      createdAt: new Date().toISOString()
    }, sess.idToken);
    return { ok: true, id };
  }

  if (path === "/builds" && method === "DELETE") {
    const sess = await ensureSession();
    if (!sess) throw Error("LOGIN_REQUIRED");
    const id = String(data?.id || "");
    if (!id) throw Error("INVALID_BUILD");
    await fsDelete(`users/${sess.uid}/builds/${id}`, sess.idToken);
    return { ok: true };
  }

  throw Error("STATIC_MODE");
}
