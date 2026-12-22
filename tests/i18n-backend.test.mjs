import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createPortal } from "../server.mjs";
import { clearTranslationCache } from "../translator.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../data/test-runs");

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

async function start(t, options = {}) {
  clearTranslationCache();
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, "i18n-"));
  const app = await createPortal({ dataDir: dir, translateFetch: mockTranslateFetch(), ...options });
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
  return { app, dir, base, call };
}

test("Admin recharge packages and site content auto-translate to en, pt, ru on save", async t => {
  const { app, call } = await start(t);

  // Verify migrated columns on recharge_packages
  const cols = app.db.prepare("PRAGMA table_info(recharge_packages)").all().map(c => c.name);
  assert(cols.includes("label_pt"), "label_pt column missing");
  assert(cols.includes("label_ru"), "label_ru column missing");
  assert(cols.includes("label_es_src"), "label_es_src column missing");

  // Setup + login admin
  assert.equal((await call("/admin/setup", { username: "NaomySalazar", email: "admin@example.test", password: "AdminStrongPassword1#" })).status, 201);
  const login = await call("/auth/login", { login: "NaomySalazar", password: "AdminStrongPassword1#" });
  assert.equal(login.status, 200);
  const adminHeaders = { Cookie: login.cookie.split(";")[0] };

  // Unauthorized /admin/translate -> 403
  assert.equal((await call("/admin/translate", { text: "Hola" })).status, 403);
  // Authorized /admin/translate -> 200 with en, pt, ru
  const tr = await call("/admin/translate", { text: "Paquete de Hojas" }, adminHeaders);
  assert.equal(tr.status, 200);
  assert.equal(tr.data.translations.en, "[EN] Paquete de Hojas");
  assert.equal(tr.data.translations.pt, "[PT] Paquete de Hojas");
  assert.equal(tr.data.translations.ru, "[RU] Paquete de Hojas");

  // Save new recharge package with only Spanish label (EN has placeholder "New pack")
  const putPkg = await call("/admin/recharge-config", {
    instructions: { es: "Escanea el QR y sube tu comprobante.", en: "" },
    packages: [
      { label_es: "Paquete de Hojas 500", label_en: "New pack", price_label: "$5 USD", leaves: 500, bonus_leaves: 50, enabled: 1 }
    ]
  }, adminHeaders, "PUT");
  assert.equal(putPkg.status, 200);

  const cfg1 = await call("/recharges/config");
  assert.equal(cfg1.status, 200);
  assert.equal(cfg1.data.instructions.en, "[EN] Escanea el QR y sube tu comprobante.");
  assert.equal(cfg1.data.instructions.pt, "[PT] Escanea el QR y sube tu comprobante.");
  assert.equal(cfg1.data.instructions.ru, "[RU] Escanea el QR y sube tu comprobante.");
  const pkg1 = cfg1.data.packages[0];
  assert.equal(pkg1.label_es, "Paquete de Hojas 500");
  assert.equal(pkg1.label_en, "[EN] Paquete de Hojas 500");
  assert.equal(pkg1.label_pt, "[PT] Paquete de Hojas 500");
  assert.equal(pkg1.label_ru, "[RU] Paquete de Hojas 500");

  // Rename ES of existing package without touching EN/PT/RU -> must re-translate all 3
  const putPkg2 = await call("/admin/recharge-config", {
    instructions: cfg1.data.instructions,
    packages: [
      { ...pkg1, label_es: "Paquete Dorado 1000" }
    ]
  }, adminHeaders, "PUT");
  assert.equal(putPkg2.status, 200);
  const cfg2 = await call("/recharges/config");
  assert.equal(cfg2.data.packages[0].label_en, "[EN] Paquete Dorado 1000");
  assert.equal(cfg2.data.packages[0].label_pt, "[PT] Paquete Dorado 1000");
  assert.equal(cfg2.data.packages[0].label_ru, "[RU] Paquete Dorado 1000");

  // Save site content with a brand new Spanish-only news item & video
  const pubBefore = (await call("/public")).data.content;
  const putContent = await call("/admin/content", {
    ...pubBefore,
    news: [
      { id: "n1", date: "2026-12-22", category: { es: "EVENTO", en: "" }, title: { es: "Torneo de Invierno", en: "" }, text: { es: "Participa por grandes premios.", en: "" }, image: "realm", imageUrl: "", videoUrl: "" }
    ],
    videos: [
      { id: "v1", date: "2026-12-22", category: { es: "GUIA", en: "" }, title: { es: "Guía de Warden", en: "" }, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }
    ]
  }, adminHeaders, "PUT");
  assert.equal(putContent.status, 200);

  const pubAfter = (await call("/public")).data.content;
  assert.equal(pubAfter.news[0].title.en, "[EN] Torneo de Invierno");
  assert.equal(pubAfter.news[0].title.pt, "[PT] Torneo de Invierno");
  assert.equal(pubAfter.news[0].title.ru, "[RU] Torneo de Invierno");
  assert.equal(pubAfter.news[0].text.ru, "[RU] Participa por grandes premios.");
  assert.equal(pubAfter.videos[0].title.pt, "[PT] Guía de Warden");
  assert.equal(pubAfter.videos[0].title.ru, "[RU] Guía de Warden");
});
