import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createPortal } from "../server.mjs";
import { clearTranslationCache } from "../translator.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../data/test-runs");
const DRIVE_URL = "https://drive.google.com/drive/folders/1grTrw6YBLv-UoPB6w37kdmCwRbs6WdOF?usp=sharing";

function mockTranslateFetch() {
  return async (url) => {
    const u = new URL(url);
    const tl = u.searchParams.get("tl");
    const q = u.searchParams.get("q");
    return {
      ok: true,
      status: 200,
      json: async () => [[[`[${tl.toUpperCase()}] ${q}`, q]]]
    };
  };
}

async function start(t) {
  clearTranslationCache();
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, "downloads-"));
  const app = await createPortal({ dataDir: dir, translateFetch: mockTranslateFetch() });
  await new Promise(done => app.server.listen(0, "127.0.0.1", done));
  const base = "http://127.0.0.1:" + app.server.address().port;
  t.after(async () => {
    await app.close();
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
    return { status: response.status, data: parsed, cookie: response.headers.get("set-cookie") };
  };
  return { app, call };
}

test("Default downloads contains Google Drive link and admin can manage up to 20 localized links", async t => {
  const { call } = await start(t);

  // 1) Default public content includes the Google Drive folder link in es/en/pt/ru
  const pub0 = await call("/public");
  assert.equal(pub0.status, 200);
  const initialDownloads = pub0.data.content.downloads;
  assert.equal(initialDownloads.length, 1);
  assert.equal(initialDownloads[0].url, DRIVE_URL);
  assert.equal(initialDownloads[0].label.es, "Cliente Completo (Google Drive — 4 partes)");
  assert.equal(initialDownloads[0].label.en, "Full Client (Google Drive — 4 parts)");
  assert.equal(initialDownloads[0].label.pt, "Cliente Completo (Google Drive — 4 partes)");
  assert.equal(initialDownloads[0].label.ru, "Полный клиент (Google Drive — 4 части)");

  // Setup + login admin
  assert.equal((await call("/admin/setup", { username: "NaomySalazar", email: "admin@example.test", password: "AdminStrongPassword1#" })).status, 201);
  const login = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  assert.equal(login.status, 200);
  const adminHeaders = { Cookie: login.cookie.split(";")[0] };

  // 2) Accept 20 download links (mix of legacy string label and localized object) and auto-translate
  const twenty = [
    { id: "dl-drive", label: { es: "Cliente Google Drive", en: "" }, url: DRIVE_URL },
    { id: "dl-mega", label: "Espejo Mega", url: "https://mega.nz/folder/example123" },
    ...Array.from({ length: 18 }, (_, i) => ({
      id: `dl-${i + 3}`,
      label: { es: `Parte ${i + 1}`, en: "" },
      url: `https://downloads.example.test/part${i + 1}.rar`
    }))
  ];
  const put20 = await call("/admin/content", { ...pub0.data.content, downloads: twenty }, adminHeaders, "PUT");
  assert.equal(put20.status, 200);
  assert.equal(put20.data.content.downloads.length, 20);
  assert.equal(put20.data.content.downloads[0].label.en, "[EN] Cliente Google Drive");
  assert.equal(put20.data.content.downloads[0].label.pt, "[PT] Cliente Google Drive");
  assert.equal(put20.data.content.downloads[0].label.ru, "[RU] Cliente Google Drive");
  assert.equal(put20.data.content.downloads[1].label.es, "Espejo Mega");
  assert.equal(put20.data.content.downloads[1].label.en, "[EN] Espejo Mega");
  assert.equal(put20.data.content.downloads[19].url, "https://downloads.example.test/part18.rar");

  // 3) Reject 21 download links
  const twentyOne = [...twenty, { id: "dl-21", label: { es: "Extra" }, url: "https://downloads.example.test/extra.rar" }];
  const put21 = await call("/admin/content", { ...pub0.data.content, downloads: twentyOne }, adminHeaders, "PUT");
  assert.equal(put21.status, 400);
  assert.equal(put21.data.error, "INVALID_CONTENT");

  // 4) Reject dangerous / malformed / invalid URLs and invalid labels
  for (const badItem of [
    { label: "XSS", url: "javascript:alert(1)" },
    { label: "FTP", url: "ftp://example.com/client.rar" },
    { label: "Creds", url: "https://user:pass@example.com/client.rar" },
    { label: "EmptyURL", url: "" },
    { label: "MalformedURL", url: "not-a-url" },
    { label: "   ", url: DRIVE_URL },
    { label: { es: "" }, url: DRIVE_URL },
    { label: { es: "A".repeat(121) }, url: DRIVE_URL }
  ]) {
    const res = await call("/admin/content", { ...pub0.data.content, downloads: [badItem] }, adminHeaders, "PUT");
    assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(badItem)}`);
    assert.equal(res.data.error, "INVALID_CONTENT");
  }
});
