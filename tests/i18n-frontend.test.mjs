import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { copy, errors } from "../src/copy.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

test("copy exposes es, en, pt, ru with identical non-empty keys", () => {
  for (const lang of ["es", "en", "pt", "ru"]) {
    assert.ok(copy[lang], `copy.${lang} must exist`);
  }
  const baseKeys = Object.keys(copy.es).sort();
  for (const lang of ["en", "pt", "ru"]) {
    assert.deepEqual(
      Object.keys(copy[lang]).sort(),
      baseKeys,
      `copy.${lang} keys must match copy.es`
    );
    for (const k of baseKeys) {
      assert.equal(typeof copy[lang][k], "string", `copy.${lang}.${k} must be string`);
      assert.ok(copy[lang][k].trim().length > 0, `copy.${lang}.${k} must be non-empty`);
    }
  }
});

test("errors table has 4 non-empty translations [es, en, pt, ru] for every code", () => {
  for (const [code, tuple] of Object.entries(errors)) {
    assert.ok(Array.isArray(tuple), `errors.${code} must be array`);
    assert.equal(tuple.length, 4, `errors.${code} must have 4 entries [es, en, pt, ru]`);
    for (let i = 0; i < 4; i++) {
      assert.equal(typeof tuple[i], "string", `errors.${code}[${i}] must be string`);
      assert.ok(tuple[i].trim().length > 0, `errors.${code}[${i}] must be non-empty`);
    }
  }
});

test("src/guilds.jsx contains no FW Free or extraction origin references", async () => {
  const src = await readFile(resolve(rootDir, "src/guilds.jsx"), "utf8");
  const forbidden = /fw\s*free|forsaken\s+world\s+free|extra[ií]d|extracted/i;
  const match = src.match(forbidden);
  assert.equal(match, null, `Found forbidden wording in src/guilds.jsx: ${match?.[0]}`);
});

test("public/public-snapshot.json has es, en, pt, ru on headline, description and news", async () => {
  const raw = await readFile(resolve(rootDir, "public/public-snapshot.json"), "utf8");
  const snap = JSON.parse(raw);
  const content = snap.content || snap;
  for (const field of ["headline", "description"]) {
    for (const lang of ["es", "en", "pt", "ru"]) {
      assert.ok(
        content[field]?.[lang] && content[field][lang].trim().length > 0,
        `snapshot.${field}.${lang} must be non-empty`
      );
    }
  }
  assert.ok(Array.isArray(content.news) && content.news.length > 0, "snapshot.news must be non-empty");
  for (const item of content.news) {
    for (const lang of ["es", "en", "pt", "ru"]) {
      assert.ok(item.title?.[lang], `news.${item.id}.title.${lang} missing`);
      assert.ok((item.text?.[lang] || item.body?.[lang]), `news.${item.id}.text.${lang} missing`);
      assert.ok(item.category?.[lang], `news.${item.id}.category.${lang} missing`);
    }
  }
});
