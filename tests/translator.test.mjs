import test from "node:test";
import assert from "node:assert/strict";
import { SUPPORTED_LANGS, translateText, fillLocalizedMap, clearTranslationCache } from "../translator.mjs";

function makeMockFetch(fail = false) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (fail) return { ok: false, status: 503, json: async () => ({}) };
    const u = new URL(url);
    const tl = u.searchParams.get("tl");
    const q = u.searchParams.get("q");
    const translated = `[${tl.toUpperCase()}] ${q}`;
    return {
      ok: true,
      status: 200,
      json: async () => [[[translated, q]]]
    };
  };
  return { fetchImpl, calls };
}

test("SUPPORTED_LANGS includes es, en, pt, ru", () => {
  assert.deepEqual(SUPPORTED_LANGS, ["es", "en", "pt", "ru"]);
});

test("translateText translates via Google Translate payload and preserves newlines and tokens", async () => {
  clearTranslationCache();
  const { fetchImpl, calls } = makeMockFetch();
  const out = await translateText("Usa /emblema si\nCon código {ref} por $5 USD", "en", { fetchImpl });
  assert.equal(out, "[EN] Usa /emblema si\n[EN] Con código {ref} por $5 USD");
  assert.equal(calls.length, 2);

  // Cached hit should not re-fetch
  const cached = await translateText("Usa /emblema si\nCon código {ref} por $5 USD", "en", { fetchImpl });
  assert.equal(cached, out);
  assert.equal(calls.length, 2);
});

test("translateText falls back to source text without throwing when network fails", async () => {
  clearTranslationCache();
  const { fetchImpl } = makeMockFetch(true);
  const out = await translateText("Paquete Especial", "ru", { fetchImpl });
  assert.equal(out, "Paquete Especial");
});

test("fillLocalizedMap auto-translates new placeholders, re-translates on ES change, and respects manual overrides", async () => {
  clearTranslationCache();
  const { fetchImpl } = makeMockFetch();

  // 1) New pack with placeholder "New pack"
  const created = await fillLocalizedMap(
    { es: "Paquete Navideño", en: "New pack" },
    null,
    { fetchImpl }
  );
  assert.equal(created.es, "Paquete Navideño");
  assert.equal(created.en, "[EN] Paquete Navideño");
  assert.equal(created.pt, "[PT] Paquete Navideño");
  assert.equal(created.ru, "[RU] Paquete Navideño");

  // 2) ES changed while EN/PT/RU stayed unchanged from previous -> re-translate all targets
  const updated = await fillLocalizedMap(
    { es: "Paquete Dorado", en: created.en, pt: created.pt, ru: created.ru },
    created,
    { fetchImpl }
  );
  assert.equal(updated.en, "[EN] Paquete Dorado");
  assert.equal(updated.pt, "[PT] Paquete Dorado");
  assert.equal(updated.ru, "[RU] Paquete Dorado");

  // 3) Admin manually overrides EN -> preserve custom EN, auto-translate PT/RU
  const manual = await fillLocalizedMap(
    { es: "Paquete Especial", en: "Custom VIP Pack", pt: updated.pt, ru: updated.ru },
    updated,
    { fetchImpl }
  );
  assert.equal(manual.en, "Custom VIP Pack");
  assert.equal(manual.pt, "[PT] Paquete Especial");
  assert.equal(manual.ru, "[RU] Paquete Especial");
});
