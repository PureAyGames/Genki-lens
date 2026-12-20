const KANA = /^[぀-ヿー・〜～\s]+$/;
const HAS_JP = /[぀-ヿ一-鿿々]/;
const HAS_KANJI = /[一-鿿々]/;

const KEYS = {
  kanji: ["kanji", "word", "japanese", "jp", "expression", "term", "front"],
  kana: ["kana", "hiragana", "reading", "furigana", "yomi", "pronunciation"],
  meaning: ["meaning", "english", "en", "definition", "gloss", "translation", "back", "meanings"],
  lesson: ["lesson", "chapter", "lessonnumber", "lesson_no", "unit"],
};

const stripHtml = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\[sound:[^\]]*\]/g, "").replace(/\s+/g, " ").trim();

function pick(obj, names) {
  for (const [k, v] of Object.entries(obj)) {
    if (names.includes(k.toLowerCase().replace(/[\s-]/g, ""))) return Array.isArray(v) ? v.join("; ") : v;
  }
  return undefined;
}

function normalize(raw, inheritedLesson) {
  let kanji = stripHtml(pick(raw, KEYS.kanji));
  let kana = stripHtml(pick(raw, KEYS.kana));
  const meaning = stripHtml(pick(raw, KEYS.meaning));
  const lessonRaw = String(pick(raw, KEYS.lesson) ?? inheritedLesson ?? "");
  const lesson = parseInt((/L?(\d+)/.exec(lessonRaw) || [])[1], 10);
  if (!kana && kanji && KANA.test(kanji)) [kana, kanji] = [kanji, ""];
  if (kanji && !HAS_KANJI.test(kanji) && !kana) [kana, kanji] = [kanji, ""];
  if (!(kana || kanji) || !meaning || !HAS_JP.test(kana + kanji)) return null;
  return { k: kanji, r: kana || kanji, m: meaning, l: Number.isFinite(lesson) ? lesson : 0 };
}

function walkJson(node, lesson, out) {
  if (Array.isArray(node)) return node.forEach((n) => walkJson(n, lesson, out));
  if (!node || typeof node !== "object") return;
  const l = pick(node, KEYS.lesson) ?? lesson;
  const w = normalize(node, l);
  if (w) out.push(w);
  for (const [key, v] of Object.entries(node)) {
    if (v && typeof v === "object") {
      const m = /lesson[\s_-]*(\d+)|^l?(\d+)$/i.exec(key);
      walkJson(v, m ? m[1] || m[2] : l, out);
    }
  }
}

function parseDelimited(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) return [];
  const delim = lines[0].includes("\t") ? "\t" : lines[0].includes("|") ? "|" : ",";
  const split = (line) => {
    if (delim !== ",") return line.split(delim);
    const cells = []; let cur = "", q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { cells.push(cur); cur = ""; }
      else cur += ch;
    }
    cells.push(cur);
    return cells;
  };
  const rows = lines.map((l) => split(l).map(stripHtml));
  const header = rows[0].map((h) => h.toLowerCase().replace(/[\s-]/g, ""));
  const hasHeader = header.some((h) => Object.values(KEYS).flat().includes(h));
  if (hasHeader) {
    return rows.slice(1).map((r) => normalize(Object.fromEntries(header.map((h, i) => [h, r[i]])))).filter(Boolean);
  }
  return rows.map((cells) => {
    const o = {};
    for (const c of cells) {
      if (!c) continue;
      if (/^\d{1,2}$/.test(c) && !o.lesson) o.lesson = c;
      else if (KANA.test(c) && !o.kana) o.kana = c;
      else if (HAS_KANJI.test(c) && !o.kanji) o.kanji = c;
      else if (!HAS_JP.test(c) && !o.meaning) o.meaning = c;
    }
    return normalize(o);
  }).filter(Boolean);
}

export function parseLibrary(text) {
  let words = [];
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) walkJson(JSON.parse(t), undefined, words);
  else words = parseDelimited(t);
  const seen = new Map();
  for (const w of words) {
    const key = `${w.k}|${w.r}`;
    const prev = seen.get(key);
    if (!prev || w.l < prev.l) seen.set(key, w);
  }
  return [...seen.values()].sort((a, b) => a.l - b.l);
}

export function effectiveLesson(w, s) {
  if (w.lc == null && w.lr == null && w.le == null) return w.l ?? 0;
  const c = [w.lc, s.vocabReading ? w.lr : null, s.vocabExtras ? w.le : null].filter((x) => x != null);
  return c.length ? Math.min(...c) : Infinity;
}

async function bundled(path) {
  try {
    const r = await fetch(chrome.runtime.getURL(path));
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export async function loadKanji() {
  const { kanjiMap } = await chrome.storage.local.get("kanjiMap");
  if (kanjiMap && Object.keys(kanjiMap).length) return kanjiMap;
  if (loadKanji.map === undefined) loadKanji.map = (await bundled("data/genki-kanji.json")) || {};
  return loadKanji.map;
}

export async function loadLibrary() {
  const { library } = await chrome.storage.local.get("library");
  if (library?.length) return { words: library, source: "imported" };
  if (loadLibrary.bundled === undefined) loadLibrary.bundled = (await bundled("data/genki-vocab.json")) || [];
  return { words: loadLibrary.bundled, source: loadLibrary.bundled.length ? "built-in" : "none" };
}

export function activeWords(words, s) {
  return words.map((w) => ({ ...w, l: effectiveLesson(w, s) })).filter((w) => w.l <= s.maxLesson);
}

export function libraryHash(words) {
  let h = 2166136261;
  const s = words.map((w) => `${w.k}${w.r}${w.l}`).join(",");
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + "-" + words.length;
}
