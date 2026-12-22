export const SUPPORTED_LANGS = ["es", "en", "pt", "ru"];
export const TARGET_LANGS = ["en", "pt", "ru"];

const PLACEHOLDERS = new Set(["", "new pack", "nuevo paquete", "pacote novo", "новый пакет"]);
const cache = new Map();
const MAX_CACHE = 2000;

export function clearTranslationCache() {
  cache.clear();
}

function setCache(key, value) {
  if (cache.size >= MAX_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, value);
}

function isPlaceholder(val) {
  return PLACEHOLDERS.has(String(val || "").trim().toLowerCase());
}

async function translateLine(line, targetLang, { fetchImpl = fetch, sourceLang = "es", timeoutMs = 4000 } = {}) {
  const trimmed = line.trim();
  if (!trimmed || targetLang === sourceLang) return line;
  const cacheKey = `${sourceLang}:${targetLang}:${line}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  // Protect special game tokens and placeholders like {ref}, {user}, /emblema si
  const tokens = [];
  const protectedText = line.replace(/(\{[a-zA-Z0-9_]+\}|\/emblema\s+(?:si|no))/gi, match => {
    const idx = tokens.push(match) - 1;
    return `__FWTOK${idx}__`;
  });

  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(protectedText)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal });
    if (!res || !res.ok) return line;
    const data = await res.json();
    const segments = Array.isArray(data?.[0]) ? data[0] : null;
    if (!segments) return line;
    let joined = segments.map(seg => (Array.isArray(seg) ? String(seg[0] ?? "") : "")).join("");
    if (!joined.trim()) return line;
    joined = joined.replace(/__FWTOK(\d+)__/gi, (_, i) => tokens[Number(i)] ?? "");
    setCache(cacheKey, joined);
    return joined;
  } catch {
    return line;
  } finally {
    clearTimeout(timer);
  }
}

export async function translateText(text, targetLang, options = {}) {
  const raw = String(text ?? "");
  if (!raw.trim() || !TARGET_LANGS.includes(targetLang)) return raw;
  const lines = raw.split(/\r?\n/);
  const translated = [];
  for (const line of lines) {
    translated.push(await translateLine(line, targetLang, options));
  }
  return translated.join("\n");
}

export async function fillLocalizedMap(incoming, previous = null, options = {}) {
  const srcObj = incoming && typeof incoming === "object" ? incoming : { es: String(incoming ?? "") };
  const prevObj = previous && typeof previous === "object" ? previous : null;
  const esText = String(srcObj.es ?? prevObj?.es ?? "").trim();
  const esChanged = prevObj !== null && String(prevObj.es ?? "").trim() !== esText;
  const result = { es: esText };

  for (const lang of TARGET_LANGS) {
    const rawVal = String(srcObj[lang] ?? "").trim();
    const prevVal = String(prevObj?.[lang] ?? "").trim();
    const untouchedFromPrev = prevObj !== null && (rawVal === prevVal || rawVal === "");
    const sameAsOldEs = prevObj !== null && rawVal === String(prevObj.es ?? "").trim();
    const needsAuto =
      !esText
        ? false
        : isPlaceholder(rawVal) ||
          (esChanged && (untouchedFromPrev || sameAsOldEs)) ||
          (rawVal === esText && !prevObj);

    if (needsAuto) {
      result[lang] = await translateText(esText, lang, options);
    } else if (rawVal) {
      result[lang] = rawVal;
    } else if (prevVal && !esChanged) {
      result[lang] = prevVal;
    } else if (esText) {
      result[lang] = await translateText(esText, lang, options);
    } else {
      result[lang] = "";
    }
  }
  return result;
}
