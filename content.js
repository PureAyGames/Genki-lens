(() => {
  if (window.__genkiLens) return;
  window.__genkiLens = true;

  const DEFAULTS = {
    enabled: true, apiKey: "", maxLesson: 18, kanjiLesson: 6, minKeep: 55, newRate: 0.3, script: "learned-furigana", names: "english",
    replaceSfx: false, siteMode: "blocklist", blockedSites: [], allowedSites: [], floatingButton: true, preloadScreens: 40, textScale: 1,
  };
  const HOST = location.hostname;
  const HAS_KANJI = /[一-鿿々]/;
  const ASCII_END = /[A-Za-z0-9'".,!?)]$/;
  const ASCII_START = /^[A-Za-z0-9'"(]/;

  let S = { ...DEFAULTS };
  let lib = null;
  let dev = { on: false, cfg: {} };
  let devStarted = false;
  let kanjiMap = {};
  let cards = {};
  let kanjiWords = {};
  let kanjiReads = {};
  const VOICED = { が:"か",ぎ:"き",ぐ:"く",げ:"け",ご:"こ",ざ:"さ",じ:"し",ず:"す",ぜ:"せ",ぞ:"そ",だ:"た",ぢ:"ち",づ:"つ",で:"て",ど:"と",ば:"は",び:"ひ",ぶ:"ふ",べ:"へ",ぼ:"ほ",ぱ:"は",ぴ:"ひ",ぷ:"ふ",ぺ:"へ",ぽ:"ほ" };
  const canonReading = (r) => [...String(r)].map((c) => VOICED[c] || c).join("");
  const readKey = (base, rt) => `${base}|${canonReading(rt)}`;
  function readUnlocked(base, rt) {
    if (kanjiReads[readKey(base, rt)]) return true;
    const c = canonReading(rt);
    if (!c.endsWith("っ")) return false;
    const stem = `${base}|${c.slice(0, -1)}`;
    return Object.keys(kanjiReads).some((k) => k.length === stem.length + 1 && k.startsWith(stem) && "つくちきけ".includes(k.slice(-1)));
  }
  const kanjiRuns = (t, r, f) => splitPairs(String(t), r, f).filter(([b, rt]) => HAS_KANJI.test(b) && rt);
  let grammarList = [];
  let active = false;
  let pagePeek = false;
  const records = new Map();
  let io, mo, fab, popEl, styleEl;

  const isActive = () => S.enabled && (S.siteMode === "blocklist" ? !S.blockedSites.includes(HOST) : S.allowedSites.includes(HOST));

  function buildLibIndex(words) {
    if (!words?.length) return null;
    const idx = new Map();
    const clean = (s) => String(s || "").replace(/[（(][^）)]*[）)]/g, "").replace(/[～〜]/g, "").trim();
    for (const w0 of words) {
      const w = { ...w0, k: clean(w0.k), r: clean(w0.r) };
      if (w.k) idx.set(w.k, w);
      if (w.r && !idx.has(w.r)) idx.set(w.r, w);
    }
    idx.__kana = [...idx.keys()].filter((k) => /^[\u3040-\u30ffー]+$/.test(k));
    return idx;
  }

  const CSS = `
gl-ov{position:absolute!important;pointer-events:none!important;z-index:10!important;display:block!important;margin:0!important;padding:0!important;border:0!important;background:none!important;transform:none!important}
gl-bub{position:absolute!important;display:block!important;pointer-events:auto!important;box-sizing:border-box!important;transition:opacity .15s}
gl-cover{position:absolute!important;inset:0!important;z-index:0!important;display:block!important;-webkit-mask-size:100% 100%!important;mask-size:100% 100%!important;-webkit-mask-repeat:no-repeat!important;mask-repeat:no-repeat!important}
gl-bub.gl-speech gl-cover:not(.gl-masked){border-radius:28%/32%!important}
gl-bub.gl-narration gl-cover:not(.gl-masked),gl-bub.gl-sfx gl-cover:not(.gl-masked){border-radius:6px!important}
gl-tb{position:absolute!important;z-index:1!important;display:flex!important;align-items:center!important;justify-content:center!important;text-align:center!important;box-sizing:border-box!important;overflow:hidden!important;padding:1% 2%!important;font-family:"Noto Sans JP","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Meiryo",system-ui,sans-serif!important;font-weight:600!important;line-height:1.18!important;letter-spacing:0!important;-webkit-tap-highlight-color:transparent;word-break:normal!important;line-break:strict!important;overflow-wrap:anywhere!important;text-transform:none!important;user-select:none!important;transition:opacity .15s}
gl-txt{display:block!important;max-width:100%!important;font:inherit!important;color:inherit!important;paint-order:stroke fill!important;-webkit-text-stroke:var(--gl-stroke,0) var(--gl-bg,#fff)!important}
gl-sg{display:inline-block!important;max-width:100%!important;font:inherit!important;color:inherit!important;vertical-align:baseline!important}
gl-w{display:inline!important;border-bottom:1.5px dotted currentColor!important;cursor:pointer!important;font:inherit!important;color:inherit!important}
gl-w{border-bottom-color:rgba(128,128,128,.55)!important}
gl-w.gl-new{border-bottom:2px dashed rgba(20,184,166,.85)!important}
gl-w.gl-kanji{border-bottom:2px dotted rgba(168,85,247,.85)!important}
gl-w.gl-due{border-bottom:2px dotted rgba(245,158,11,.9)!important}
gl-rate{display:flex!important;gap:6px!important;margin-top:10px!important}
gl-flag{display:flex!important;flex-wrap:wrap!important;gap:6px!important;margin-top:10px!important}gl-dict{display:block!important;margin-top:8px!important;padding:6px 8px!important;border-radius:8px!important;background:#2a2f3a!important;font:14px/1.35 system-ui,sans-serif!important;color:#e5e7eb!important}gl-dict b{font-size:18px!important;margin:0 2px!important}gl-dict i{color:#9ca3af!important;font-style:normal!important}gl-dict small{display:block!important;color:#a5b4fc!important;margin-top:2px!important}
gl-kr{display:block!important;margin-top:10px!important}gl-kr gl-flag{margin-top:4px!important}gl-pop gl-btn.gl-kchip{flex:0 1 auto!important;background:#3b2a52!important;font-size:16px!important}gl-pop gl-btn.gl-kchip.gl-on{background:#7e22ce!important}
gl-pop gl-btn.gl-kbtn{margin-top:8px!important;background:#6b21a8!important}
gl-flag gl-btn{flex:1 1 45%!important;background:#3a3f4b!important}gl-flag gl-btn.gl-on{background:#b45309!important}gl-pop textarea.gl-note{display:block!important;box-sizing:border-box!important;width:100%!important;min-height:56px!important;margin-top:8px!important;padding:6px 8px!important;border-radius:8px!important;border:1px solid #4b5160!important;background:#14161c!important;color:#fff!important;font:14px/1.3 system-ui,sans-serif!important;resize:vertical!important}gl-pop gl-btn.gl-send{margin-top:8px!important;background:#15803d!important}
gl-bub{-webkit-touch-callout:none!important;-webkit-user-select:none!important;user-select:none!important}
gl-bub.gl-flagged gl-tb{outline:2px dashed #f59e0b!important;outline-offset:-2px}
gl-btn{flex:1!important;white-space:nowrap!important;display:block!important;text-align:center!important;padding:7px 4px!important;border-radius:8px!important;font:600 12px/1.2 system-ui,sans-serif!important;cursor:pointer!important;color:#fff!important;user-select:none!important}
gl-btn[data-g="1"]{background:#b4232c!important}
gl-btn[data-g="2"]{background:#a16207!important}
gl-btn[data-g="3"]{background:#15803d!important}
gl-btn[data-g="4"]{background:#1d4ed8!important}
gl-tag{display:inline-block!important;font:600 11px/1 system-ui,sans-serif!important;padding:3px 6px!important;border-radius:6px!important;margin-bottom:6px!important}
gl-devbox{position:absolute!important;display:block!important;outline:2px solid rgba(255,0,80,.9)!important;pointer-events:none!important;z-index:2!important}
gl-bub.gl-skip{pointer-events:none!important}
gl-bub.gl-skip>gl-cover,gl-bub.gl-skip>gl-tb{visibility:hidden!important}
gl-chip{position:absolute!important;top:-6px!important;right:-6px!important;width:24px!important;height:24px!important;border-radius:12px!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(29,31,39,.78)!important;color:#fff!important;font:700 13px/1 "Noto Sans JP","Hiragino Sans","Yu Gothic UI",system-ui,sans-serif!important;pointer-events:auto!important;cursor:pointer!important;box-shadow:0 2px 6px rgba(0,0,0,.35)!important}
gl-bub:not(.gl-skip) gl-chip{background:rgba(220,120,40,.9)!important}
gl-g{display:inline!important;cursor:pointer!important;font:inherit!important;color:inherit!important}
gl-en{display:inline!important;cursor:pointer!important;font:inherit!important;color:inherit!important;border-radius:3px!important}
gl-en:active{background:rgba(127,127,127,.25)!important}
gl-simp{display:inline;background:rgba(56,189,248,.16);border-radius:.25em;box-shadow:0 0 0 .08em rgba(56,189,248,.45);padding:0 .1em;cursor:pointer}gl-simp gl-x{color:#0e7490!important;opacity:1}
gl-x{display:inline!important;font-size:.62em!important;font-weight:500!important;opacity:.8;font-family:system-ui,sans-serif!important;color:inherit!important}
gl-bub ruby{ruby-position:over;font:inherit}
gl-bub rt{font-size:.5em!important;font-weight:500!important;line-height:1!important;opacity:.85}
gl-ov.gl-hidden gl-bub,gl-ov gl-bub.gl-off{opacity:0!important;pointer-events:none!important}
gl-ov.gl-peek gl-bub .gl-ja,gl-bub.gl-bpeek .gl-ja{display:none!important}
gl-bub .gl-orig{display:none!important}
gl-ov.gl-peek gl-bub .gl-orig,gl-bub.gl-bpeek .gl-orig{display:block!important;font-family:system-ui,sans-serif!important}
gl-badge{position:absolute!important;top:6px!important;right:6px!important;z-index:2147482001!important;pointer-events:auto!important;font:600 11px/1 system-ui,sans-serif!important;padding:4px 7px!important;border-radius:10px!important;background:rgba(20,20,30,.72)!important;color:#fff!important;display:block!important;cursor:pointer!important}
gl-badge.gl-err{background:rgba(190,30,45,.85)!important}
gl-pop{position:fixed!important;max-height:72vh!important;overflow-y:auto!important;overscroll-behavior:contain!important;z-index:2147483600!important;display:block!important;max-width:min(320px,86vw)!important;background:#1d1f27!important;color:#f3f3f3!important;border-radius:12px!important;padding:12px 14px!important;box-shadow:0 8px 28px rgba(0,0,0,.35)!important;font:14px/1.45 system-ui,sans-serif!important;text-align:left!important}
gl-pop b{display:block!important;font:700 26px/1.2 "Noto Sans JP","Hiragino Sans","Yu Gothic UI",system-ui,sans-serif!important;color:#fff!important}
gl-pop i{display:block!important;font-style:normal!important;color:#b9c0d4!important;margin-bottom:6px!important}
gl-pop small{display:block!important;color:#8f97ab!important;font-size:12px!important;margin-top:6px!important}
gl-fab{position:fixed!important;right:14px!important;bottom:84px!important;z-index:2147483500!important;width:44px!important;height:44px!important;border-radius:22px!important;display:flex!important;align-items:center!important;justify-content:center!important;background:rgba(29,31,39,.82)!important;color:#fff!important;font:700 19px/1 "Noto Sans JP","Hiragino Sans",system-ui,sans-serif!important;box-shadow:0 4px 14px rgba(0,0,0,.3)!important;user-select:none!important;-webkit-user-select:none!important;touch-action:manipulation!important;-webkit-tap-highlight-color:transparent}
gl-fab.gl-peeking{background:rgba(220,120,40,.9)!important}
gl-fab gl-n{position:absolute!important;top:-4px!important;right:-4px!important;min-width:16px!important;height:16px!important;border-radius:8px!important;background:#3b82f6!important;font:700 10px/16px system-ui!important;text-align:center!important;padding:0 3px!important;display:none!important}
gl-toast{position:fixed!important;left:50%!important;bottom:140px!important;transform:translateX(-50%)!important;z-index:2147483600!important;background:#1d1f27!important;color:#fff!important;padding:10px 14px!important;border-radius:10px!important;font:14px/1.4 system-ui,sans-serif!important;max-width:86vw!important;display:block!important;text-align:center!important}`;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function toast(msg, ms = 3200) {
    const t = el("gl-toast", null, msg);
    document.documentElement.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  function isCandidate(img) {
    if (!img.isConnected || !img.complete || !img.naturalWidth) return false;
    const src = img.currentSrc || img.src;
    if (!src || src.startsWith("data:image/svg") || src.startsWith("data:image/gif")) return false;
    const nw = img.naturalWidth, nh = img.naturalHeight;
    if (nw < 500 || nh < nw * 0.9) return false;
    return img.getBoundingClientRect().width >= 260;
  }

  const kanjiKnown = (str) => [...str].every((ch) => !HAS_KANJI.test(ch) || (kanjiMap[ch] ?? 99) <= S.kanjiLesson);

  const toHira = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

  function alignReading(text, reading) {
    if (!reading || !HAS_KANJI.test(text)) return [[text, ""]];
    const chars = [...text], rd = [...reading];
    let pre = 0;
    while (pre < chars.length && !HAS_KANJI.test(chars[pre]) && pre < rd.length && toHira(chars[pre]) === toHira(rd[pre])) pre++;
    let suf = 0;
    while (suf < chars.length - pre && !HAS_KANJI.test(chars[chars.length - 1 - suf]) && suf < rd.length - pre && toHira(chars[chars.length - 1 - suf]) === toHira(rd[rd.length - 1 - suf])) suf++;
    const mid = chars.slice(pre, chars.length - suf).join(""), midR = rd.slice(pre, rd.length - suf).join("");
    if (!mid || !midR) return [[text, reading]];
    const out = [];
    if (pre) out.push([chars.slice(0, pre).join(""), ""]);
    out.push([mid, midR]);
    if (suf) out.push([chars.slice(chars.length - suf).join(""), ""]);
    return out;
  }

  function splitPairs(text, reading, f) {
    if (Array.isArray(f) && f.length && f.map((p) => p?.[0] ?? "").join("") === text) {
      return f.flatMap(([b, rt]) => alignReading(String(b), String(rt || "")));
    }
    return alignReading(text, reading || "");
  }

  function ruby(base, rt) {
    const r = document.createElement("ruby");
    r.append(base);
    const t = document.createElement("rt");
    t.textContent = rt;
    r.append(t);
    return r;
  }

  const guessCache = new Map();
  function guessKana(t) {
    if (!lib?.__kana || !HAS_KANJI.test(t)) return null;
    if (guessCache.has(t)) return guessCache.get(t);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("^" + t.split(/([\u3400-\u9fff々]+)/).map((p, i) => (i % 2 ? `[\\u3040-\\u309f]{${p.length},${p.length * 4}}` : esc(p))).join("") + "$");
    const hits = lib.__kana.filter((k) => re.test(k));
    const out = hits.length === 1 ? lib.get(hits[0]) : null;
    guessCache.set(t, out);
    return out;
  }
  function readingFor(seg) {
    if (seg.r) return seg.r;
    if (Array.isArray(seg.f) && seg.f.length) return seg.f.map(([b, rt]) => rt || b).join("");
    const hit = lookup(seg);
    if (hit && (hit.k === seg.t || !HAS_KANJI.test(seg.t))) return hit.r;
    const g = guessKana(String(seg.t));
    if (g) return g.r;
    return "";
  }

  function jaNode(text, reading, f, forceKanji = false) {
    const frag = document.createDocumentFragment();
    let shown = "";
    if (S.script === "kana") {
      shown = reading || splitPairs(text, reading, f).map(([b, rt]) => (HAS_KANJI.test(b) && rt ? rt : b)).join("");
      frag.append(shown);
      return { node: frag, shown };
    }
    const learned = S.script.startsWith("learned");
    const furi = S.script.endsWith("furigana");
    for (const [base, rt] of splitPairs(text, reading, f)) {
      if (!HAS_KANJI.test(base) || !rt) { frag.append(base); shown += base; continue; }
      if (learned && !forceKanji && !kanjiKnown(base) && !readUnlocked(base, rt)) { frag.append(rt); shown += rt; continue; }
      frag.append(furi ? ruby(base, rt) : base);
      shown += base;
    }
    return { node: frag, shown };
  }

  const KANA_WORD = /^[\u3040-\u30ffー]+$/;
  const byReading = (seg) => {
    if (!seg.r) return null;
    const hit = lib.get(seg.r);
    if (!hit) return null;
    if (KANA_WORD.test(String(seg.b || seg.t))) return hit;
    return hit.k && hit.k !== hit.r ? null : hit;
  };
  const lookup = (seg) => (lib ? lib.get(seg.b) || lib.get(seg.t) || byReading(seg) || guessKana(String(seg.b || seg.t)) || null : null);

  const sentencesOf = (r) => (Array.isArray(r.sents) ? r.sents : r.seg ? [{ en: r.en, keep: 100, seg: r.seg }] : []);
  const NUMERIC = /^[一二三四五六七八九十百千万〇0-9０-９]+[つ人本枚回日年月時分歳度番階個匹冊台杯円]?$/;
  const isKnown = (seg) => !lib || NUMERIC.test(seg.t) || !!lookup(seg);
  const isLearned = (seg) => {
    const c = cards[wordKey(seg)];
    if (c && c.last >= 3) return true;
    return !seg.new && isKnown(seg);
  };
  const chance = (str) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967296;
  };
  const effKeep = (sent) => {
    const base = typeof sent.keep === "number" ? sent.keep : 0;
    const unknown = new Set((sent.seg || []).filter((x) => x.k === "w" && !isLearned(x)).map(wordKey));
    if (!unknown.size) return base;
    const rate = S.newRate ?? 0.3;
    const free = unknown.size === 1 && chance(String(sent.en || "") + "|gl") < rate ? 1 : 0;
    return free ? base : -1;
  };
  const passes = (sent) => effKeep(sent) >= S.minKeep;

  const wordKey = (seg) => String(seg.b || seg.t || "");

  function wordClass(seg, kanjiShown) {
    if (!isLearned(seg)) return "gl-new";
    const c = cards[wordKey(seg)];
    if (c && c.due <= Date.now()) return "gl-due";
    if (kanjiShown && !(c && c.kanji)) return "gl-kanji";
    return "";
  }

  function kanjiWordKey(seg, r) {
    const rd = splitPairs(String(seg.t), r, seg.f).filter(([b, rt]) => HAS_KANJI.test(b) && rt).map(([b, rt]) => `${b}=${rt}`).join(",");
    return `${wordKey(seg)}|${rd}`;
  }

  const KDIG = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const KMUL = { 十: 10, 百: 100, 千: 1000 };
  function kanjiNum(s) {
    if (/^[0-9０-９]+$/.test(s)) return s.replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10));
    let total = 0, block = 0, digit = 0;
    for (const c of s) {
      if (c in KDIG) digit = KDIG[c];
      else if (c in KMUL) { block += (digit || 1) * KMUL[c]; digit = 0; }
      else if (c === "万") { total += (block + digit || 1) * 10000; block = 0; digit = 0; }
      else return null;
    }
    return String(total + block + digit);
  }
  function numberEl(seg) {
    const t = String(seg.t);
    const m = /^([一二三四五六七八九十百千万〇0-9０-９]+)(.*)$/.exec(t);
    const n = m && kanjiNum(m[1]);
    if (n === null || !m) return null;
    if (+n < 10 && /^[人つ日]$/.test(m[2]) && /^[一二三四五六七八九]$/.test(m[1])) {
      const w = el("gl-w", "gl-num");
      w.append(t);
      w.__seg = { ...seg, r: readingFor(seg), kanjiShown: false, kk: "", forced: false };
      return { w, shown: t };
    }
    const w = el("gl-w", "gl-num");
    w.append(n);
    let shown = n;
    if (m[2]) {
      const r = readingFor(seg);
      const pair = splitPairs(t, r, seg.f).find(([b]) => b === m[2] || b.endsWith(m[2]));
      const rt = pair && pair[0] === m[2] ? pair[1] : "";
      const ja = jaNode(m[2], rt, rt ? [[m[2], rt]] : null);
      w.append(ja.node);
      shown += ja.shown;
    }
    w.__seg = { ...seg, r: readingFor(seg), kanjiShown: false, kk: "", forced: false };
    return { w, shown };
  }

  function wordEl(seg, hit) {
    if (NUMERIC.test(String(seg.t))) { const ne = numberEl(seg); if (ne) return ne; }
    const r = readingFor(seg);
    const kk = kanjiWordKey(seg, r);
    const runs = kanjiRuns(seg.t, r, seg.f);
    const forced = !!kanjiWords[kk] || (runs.length > 0 && runs.every(([b, rt]) => readUnlocked(b, rt)));
    const ja = jaNode(String(seg.t), r, seg.f, forced && S.script !== "kana");
    const kanjiShown = HAS_KANJI.test(ja.shown);
    const w = el("gl-w", wordClass(seg, kanjiShown && !forced));
    w.append(ja.node);
    w.__seg = { ...seg, hit, r, kanjiShown, kk, forced };
    return { w, shown: ja.shown };
  }

  const overrides = new Map();
  const WORD_RE = /[A-Za-z][A-Za-z'’-]*/;

  function englishNode(text, sentEn) {
    const frag = document.createDocumentFragment();
    for (const tok of String(text).split(/(\s+)/)) {
      if (!tok) continue;
      const m = WORD_RE.exec(tok);
      if (!m) { frag.append(tok); continue; }
      const word = m[0];
      const ov = overrides.get(`${sentEn}::${word.toLowerCase()}`);
      if (tok.slice(0, m.index)) frag.append(tok.slice(0, m.index));
      if (ov) frag.append(wordEl(ov, lookup(ov)).w);
      else {
        const e = el("gl-en", null, word);
        e.__en = { word, sentence: sentEn };
        frag.append(e);
      }
      if (tok.slice(m.index + word.length)) frag.append(tok.slice(m.index + word.length));
    }
    return frag;
  }

  const TAIL = /^(ます|ました|ません|ましょう|ない|なかった|なくて|なければ|なきゃ|た|て|たい|たかった|たく|ている|ていた|てい|ちゃ|ちゃう|られ|れる|れた|れない|せる|させ|よう|そう|すぎ|ながら|ば|たら|たり|かった|くない|くて|かったら|れば)/;

  function mergeTails(segs) {
    const out = [];
    for (const seg of segs || []) {
      const prev = out[out.length - 1];
      const m = /^([\u3040-\u309fー]+)([。、！？…!?]*)$/.exec(String(seg.t ?? ""));
      const t = m ? m[1] : "";
      const tail = seg.k === "g" && prev && prev.k === "w" && t &&
        (TAIL.test(t) || (/^(で|だ|でいる|でいた|でいます|でいました|だら|だり)$/.test(t) && /ん$/.test(String(prev.t))));
      if (tail) {
        const r = readingFor(prev) || String(prev.t);
        out[out.length - 1] = { ...prev, t: String(prev.t) + t, r: r + t, conj: (prev.conj || "") + t, f: Array.isArray(prev.f) && prev.f.length ? [...prev.f, [t, ""]] : prev.f };
        if (m[2]) out.push({ k: "g", t: m[2] });
      } else out.push(seg);
    }
    return out;
  }

  const CONJ = [
    [/じゃなかったです$|じゃありませんでした$/, "polite past negative (wasn't)"], [/でした$/, "polite past (was)"], [/じゃない(です)?$|じゃありません$/, "negative (isn't)"], [/だった$/, "short past (was)"],
    [/ませんでした$/, "polite past negative (didn't)"], [/ましょう$/, "let's (polite)"], [/ました$/, "polite past"], [/ません$/, "polite negative"], [/ます$/, "polite form"],
    [/くなかった$/, "past negative (い-adjective)"], [/なかった$/, "short past negative (didn't)"], [/なくて$/, "negative te-form"], [/なければ$/, "if not / must"], [/なきゃ$/, "must"], [/くない$/, "negative (い-adjective)"], [/ない$/, "short negative (doesn't)"],
    [/たかった$/, "wanted to"], [/たくない$/, "don't want to"], [/たい$/, "want to"],
    [/て(い)?ます$|て(い)?る$|で(い)?る$|で(い)?ます$/, "-ing / ongoing state (ている)"], [/て(い)?た$|ていました$|で(い)?た$/, "was -ing (ていた)"],
    [/ちゃう$|ちゃった$|じゃう$/, "ended up / completely (てしまう)"], [/させ/, "make / let someone (causative)"], [/られ|れる$|れた$|れない$/, "can / is done (potential or passive)"],
    [/[たっ]?ら$|だら$/, "if / when (たら)"], [/ば$/, "if (ば conditional)"], [/[おこそとのほもよろごぞどぼぽ]う$|よう$/, "let's / volitional"], [/すぎ/, "too much (すぎる)"], [/ながら$/, "while doing"], [/[たっ]り$|だり$/, "things like (たり)"],
    [/かった$/, "past (い-adjective)"], [/くて$/, "te-form (い-adjective)"],
    [/[てで]$/, "te-form"], [/[ただ]$/, "short past"], [/く$/, "adverb form (い-adjective)"],
  ];
  function conjLabel(s) {
    const t = String(s.t || ""), b = String(s.b || "");
    if (!b || t === b) return "";
    for (const [re, label] of CONJ) if (re.test(t)) return label;
    return "";
  }
  function dictReading(s) {
    const b = String(s.b || "");
    if (!b) return "";
    const hit = lib?.get(b);
    if (hit?.r) return hit.r;
    if (!HAS_KANJI.test(b)) return b;
    const pairs = splitPairs(String(s.t), s.r || readingFor(s), s.f).filter(([k, rt]) => HAS_KANJI.test(k) && rt);
    let out = b;
    for (const [k, rt] of pairs) out = out.replace(k, rt);
    return HAS_KANJI.test(out) ? "" : out;
  }

  function buildText(region, force) {
    const wrap = el("gl-txt", "gl-ja");
    let prev = "";
    let trail = [];
    const push = (node, plain, seg) => {
      if (prev && plain && (ASCII_END.test(prev) || ASCII_START.test(plain))) wrap.append(" ");
      const box = el("gl-sg");
      box.append(node);
      wrap.append(box);
      prev = plain || prev;
      if (seg) trail.push({ box, seg });
    };
    const sents = sentencesOf(region);
    const anyPass = sents.some(passes);
    const ok = (s) => passes(s) || (anyPass && (typeof s.keep === "number" ? s.keep : 0) >= S.minKeep);
    for (const sent of sents) {
      if (!force && !ok(sent)) {
        const mix = Array.isArray(sent.mix) ? sent.mix.filter((x) => x && x.t) : [];
        const usable = mix.length && mix.some((x) => x.k === "w" && isKnown(x)) && mix.filter((x) => x.k === "p").map((x) => x.t).join("").trim();
        if (!usable) {
          const en = sent.en || "";
          if (en) push(englishNode(en, sent.en), en);
          continue;
        }
        if (prev) wrap.append(" ");
        const pText = mix.filter((x) => x.k === "p").map((x) => x.t).join("");
        const caps = /[A-Z]{3}/.test(pText) && pText === pText.toUpperCase();
        let first = true;
        const tidy = (s) => {
          if (!caps) return s;
          let out = s.toLowerCase().replace(/\bi\b/g, "I");
          if (first) out = out.replace(/^(\s*)([a-z])/, (_, a, b) => a + b.toUpperCase());
          out = out.replace(/([.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase());
          return out;
        };
        for (const x of mix) {
          if (x.k === "w" && isKnown(x)) {
            wrap.append(wordEl(x, lookup(x)).w);
          } else {
            wrap.append(englishNode(tidy(String(x.k === "w" ? x.en || x.t : x.t)), sent.en));
          }
          first = false;
        }
        prev = ".";
        continue;
      }
      trail = [];
      for (const seg0 of mergeTails(sent.seg)) {
        let seg = seg0;
        const t = String(seg.t ?? "");
        if (!t) continue;
        if (seg.k === "g" && HAS_KANJI.test(t)) {
          const core = t.replace(/[。、！？…!?.,\s]+$/, "");
          const tail = t.slice(core.length);
          seg = { ...seg, k: "w", t: core, b: seg.b || core };
          if (tail) { const { w, shown } = wordEl(seg, lookup(seg)); push(w, shown, seg); push(document.createTextNode(tail), tail); continue; }
        }
        if (seg.k === "w") {
          const { w, shown } = wordEl(seg, lookup(seg));
          push(w, shown, seg);
        } else if (seg.k === "n") {
          const show = S.names === "katakana" ? t : seg.en || t;
          push(document.createTextNode(show), show);
        } else if (seg.k === "g") {
          const ja = jaNode(t, readingFor(seg), seg.f);
          const g = el("gl-g");
          g.append(ja.node);
          g.__seg = { ...seg, r: readingFor(seg) };
          push(g, ja.shown, seg);
        } else if (seg.k === "x") {
          const want = String(seg.of || "").replace(/\s/g, "");
          const parts = [];
          let acc = "";
          for (let i = trail.length - 1; i >= 0; i--) {
            const s0 = trail[i].seg;
            if (want) {
              acc = String(s0.t) + acc;
              parts.unshift(trail[i]);
              if (acc.length >= want.length) break;
            } else {
              if (s0.k !== "w" && !(parts.length && /^の$/.test(s0.t))) break;
              parts.unshift(trail[i]);
            }
          }
          if (parts.length && parts[0].seg.k === "g") parts.shift();
          const x = el("gl-x", null, `(${t})`);
          if (parts.length) {
            const simp = el("gl-simp");
            parts[0].box.before(simp);
            for (const p of parts) simp.append(p.box);
            simp.append(x);
            x.__simp = { ja: parts.map((p) => p.seg.t).join(""), en: t };
            simp.__simp = x.__simp;
            prev = ")";
          } else {
            push(x, "(");
            prev = ")";
          }
          trail = [];
        } else {
          push(document.createTextNode(t), t);
        }
      }
    }
    return wrap;
  }

  function fit(el0) {
    const bub = el0.tagName === "GL-BUB" ? el0.querySelector("gl-tb") : el0;
    if (!bub) return;
    const h = bub.clientHeight, w = bub.clientWidth;
    if (!h || !w) return;
    const imgW = el0.closest?.("gl-ov")?.clientWidth || el0.parentElement?.clientWidth || 400;
    const std = Math.max(12, Math.min(22, Math.min(imgW, innerWidth) * 0.05)) * (S.textScale || 1);
    let lo = 6, hi = Math.max(8, Math.min(h * 0.6, w * 0.3, std));
    bub.style.setProperty("font-size", hi + "px", "important");
    if (bub.scrollHeight <= h + 1 && bub.scrollWidth <= w + 1) return;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      bub.style.setProperty("font-size", mid + "px", "important");
      if (bub.scrollHeight <= h + 1 && bub.scrollWidth <= w + 1) lo = mid;
      else hi = mid;
    }
    bub.style.setProperty("font-size", lo + "px", "important");
  }

  function placeOverlay(rec) {
    const { img, ov } = rec;
    const parent = ov.parentElement;
    if (!parent || !img.isConnected) return;
    const pr = parent.getBoundingClientRect(), ir = img.getBoundingClientRect();
    const left = ir.left - pr.left - parent.clientLeft + parent.scrollLeft;
    const top = ir.top - pr.top - parent.clientTop + parent.scrollTop;
    const changed = rec.lastW !== ir.width || rec.lastH !== ir.height;
    Object.assign(ov.style, { left: left + "px", top: top + "px", width: ir.width + "px", height: ir.height + "px" });
    if (changed) {
      rec.lastW = ir.width; rec.lastH = ir.height;
      ov.querySelectorAll("gl-bub").forEach(fit);
    }
  }

  const resizeObs = new ResizeObserver((entries) => {
    for (const e of entries) {
      for (const rec of records.values()) {
        if (rec.ov && (rec.img === e.target || rec.ov.parentElement === e.target)) placeOverlay(rec);
      }
    }
  });

  function ensureOverlay(rec) {
    if (rec.ov?.isConnected) return rec.ov;
    const parent = rec.img.parentElement;
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    const ov = el("gl-ov");
    parent.insertBefore(ov, rec.img.nextSibling);
    rec.ov = ov;
    resizeObs.observe(rec.img);
    resizeObs.observe(parent);
    return ov;
  }

  function setBadge(rec, text, isErr, onTap) {
    const ov = ensureOverlay(rec);
    rec.badge?.remove();
    rec.badge = null;
    if (!text) return;
    const b = el("gl-badge", isErr ? "gl-err" : "", text);
    if (onTap) b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); onTap(); });
    ov.appendChild(b);
    rec.badge = b;
    placeOverlay(rec);
  }

  function render(rec) {
    const { data } = rec;
    const ov = ensureOverlay(rec);
    ov.querySelectorAll("gl-bub,gl-devbox").forEach((b) => b.remove());
    ov.classList.toggle("gl-hidden", pagePeek);
    for (const r of data.regions) {
      if (r.type === "sfx" && !S.replaceSfx) continue;
      const hasMix = sentencesOf(r).some((s) => !passes(s) && Array.isArray(s.mix) && s.mix.some((x) => x && x.k === "w" && isKnown(x)));
      const anyFail = sentencesOf(r).some((s) => !passes(s));
      const skipped = false;
      const pct = (v, total) => (v / total) * 100 + "%";
      let cov;
      if (r.mask && r.cover) cov = r.cover;
      else {
        const padX = r.w * 0.03, padY = r.h * 0.05;
        const x = Math.max(0, r.x - padX), y = Math.max(0, r.y - padY);
        cov = { x, y, w: Math.min(data.w - x, r.w + padX * 2), h: Math.min(data.h - y, r.h + padY * 2) };
      }
      const bub = el("gl-bub", "gl-" + (r.type || "speech") + (skipped ? " gl-skip" : ""));
      Object.assign(bub.style, { left: pct(cov.x, data.w), top: pct(cov.y, data.h), width: pct(cov.w, data.w), height: pct(cov.h, data.h) });
      const cover = el("gl-cover", r.mask ? "gl-masked" : "");
      cover.style.setProperty("background", r.bg || "#fff", "important");
      if (r.mask) {
        cover.style.setProperty("-webkit-mask-image", `url(${r.mask})`, "important");
        cover.style.setProperty("mask-image", `url(${r.mask})`, "important");
      } else {
        cover.style.setProperty("box-shadow", `0 0 5px 3px ${r.bg || "#fff"}`, "important");
      }
      const tb = el("gl-tb");
      const tx = Math.max(r.x - r.w * 0.04, cov.x), ty = Math.max(r.y - r.h * 0.06, cov.y);
      const tw = Math.min(r.x + r.w * 1.04, cov.x + cov.w) - tx, th = Math.min(r.y + r.h * 1.06, cov.y + cov.h) - ty;
      Object.assign(tb.style, { left: pct(tx - cov.x, cov.w), top: pct(ty - cov.y, cov.h), width: pct(tw, cov.w), height: pct(th, cov.h) });
      tb.style.setProperty("color", r.fg || "#111", "important");
      tb.style.setProperty("--gl-bg", r.bg || "#fff");
      tb.style.setProperty("--gl-stroke", r.mask ? "0.12em" : "0.2em");
      tb.appendChild(buildText(r, skipped));
      tb.appendChild(el("gl-txt", "gl-orig", r.en || ""));
      bub.append(cover, tb);
      bub.__region = r;
      bub.__rec = rec;
      if (r.__flagged) bub.classList.add("gl-flagged");
      bub.__wasSkipped = skipped;


      ov.appendChild(bub);
      if (dev.cfg.showBoxes) {
        const box = el("gl-devbox");
        Object.assign(box.style, { left: (r.x / data.w) * 100 + "%", top: (r.y / data.h) * 100 + "%", width: (r.w / data.w) * 100 + "%", height: (r.h / data.h) * 100 + "%" });
        ov.appendChild(box);
      }
    }
    placeOverlay(rec);
    rec.lastW = null;
    placeOverlay(rec);
  }

  function rerenderAll() {
    for (const rec of records.values()) if (rec.data) render(rec);
  }

  async function imageToDataUrl(img) {
    const src = img.currentSrc || img.src;
    try {
      const res = await fetch(src);
      if (res.ok) {
        const blob = await res.blob();
        return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      }
    } catch {}
    try {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/jpeg", 0.9);
    } catch {}
    return null;
  }

  async function send(msg) {
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch (e) {
      return { ok: false, error: "ERROR", message: e.message };
    }
  }

  let pending = 0;
  function updateFabCount() {
    const n = fab?.querySelector("gl-n");
    if (!n) return;
    n.textContent = pending;
    n.style.setProperty("display", pending ? "block" : "none", "important");
  }

  async function processRec(rec, fresh) {
    const src = rec.img.currentSrc || rec.img.src;
    rec.src = src;
    rec.status = "loading";
    pending++; updateFabCount();
    setBadge(rec, "変換中…");
    let res = await send({ type: "process", src, pageUrl: location.href, fresh: !!fresh });
    if (!res?.ok && res?.error === "FETCH_FAILED") {
      const dataUrl = await imageToDataUrl(rec.img);
      if (dataUrl) res = await send({ type: "process", src, pageUrl: location.href, dataUrl, fresh: !!fresh });
    }
    pending--; updateFabCount();
    if (!active || rec.src !== (rec.img.currentSrc || rec.img.src)) return;
    if (res?.ok && res.data.dev && dev.on) {
      let holder = document.getElementById("gl-devlog");
      if (!holder) { holder = document.createElement("script"); holder.type = "application/json"; holder.id = "gl-devlog"; holder.textContent = "[]"; document.documentElement.appendChild(holder); }
      const arr = JSON.parse(holder.textContent);
      arr.push(res.data.dev);
      holder.textContent = JSON.stringify(arr);
    }
    if (res?.ok) {
      rec.status = res.data.partialError ? "error" : "done";
      rec.data = res.data;
      render(rec);
      if (res.data.partialError) {
        setBadge(rec, "Some text failed, tap to retry", true, () => processRec(rec));
        console.warn("[Genki Lens]", res.data.partialError);
      } else setBadge(rec, null);
    } else {
      rec.status = "error";
      const noKey = res?.error === "NO_KEY";
      setBadge(rec, noKey ? "Add API key" : "Failed, tap to retry", true, () => {
        if (noKey) send({ type: "openOptions" });
        else processRec(rec);
      });
      console.warn("[Genki Lens]", res?.message || res);
    }
  }

  function consider(img) {
    if (!active || img.closest("gl-ov")) return;
    const src = img.currentSrc || img.src;
    let rec = records.get(img);
    if (rec && rec.src === src && rec.status !== "idle") return;
    if (!isCandidate(img)) {
      if (!img.complete) img.addEventListener("load", () => consider(img), { once: true });
      return;
    }
    if (rec && rec.src !== src) { rec.ov?.remove(); rec.ov = null; rec.data = null; }
    rec = rec || { img };
    rec.status = "idle";
    rec.src = src;
    records.set(img, rec);
    io.observe(img);
  }

  function scan() {
    document.querySelectorAll("img").forEach(consider);
  }

  let scanTimer;
  const scheduleScan = () => { clearTimeout(scanTimer); scanTimer = setTimeout(scan, 250); };

  let popAnchor = null, popAbove = true, popRaf = 0;
  function closePop() { popEl?.remove(); popEl = null; popAnchor = null; }
  function followPop() {
    if (!popEl || !popAnchor || popRaf) return;
    popRaf = requestAnimationFrame(() => {
      popRaf = 0;
      if (!popEl || !popAnchor) return;
      if (!popAnchor.isConnected) { closePop(); return; }
      placePop(popAnchor, true);
    });
  }

  const FLAG_REASONS = [["unmarked", "New words not marked"], ["meaning", "Wrong meaning"], ["hard", "Too hard"], ["japanese", "Weird Japanese"], ["cover", "Bad cover / layout"], ["english", "Should be English"], ["other", "Other"]];
  let pressTimer = null, pressXY = null, suppressClick = false;
  function onPressStart(e) {
    const bub = e.target.closest?.("gl-bub");
    if (!bub || !bub.__region) return;
    pressXY = [e.clientX, e.clientY];
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { suppressClick = true; navigator.vibrate?.(30); showFlag(bub); }, 550);
  }
  function onPressMove(e) {
    if (pressTimer && pressXY && Math.hypot(e.clientX - pressXY[0], e.clientY - pressXY[1]) > 10) { clearTimeout(pressTimer); pressTimer = null; }
  }
  function onPressEnd() { clearTimeout(pressTimer); pressTimer = null; }

  function showFlag(bub) {
    closePop();
    const r = bub.__region, rec = bub.__rec;
    popEl = el("gl-pop");
    popEl.appendChild(el("b", null, r.__flagged ? "Flagged already, flag again?" : "Flag this bubble"));
    popEl.appendChild(el("small", null, r.en || ""));
    const row = el("gl-flag");
    const picked = new Set();
    for (const [id, label] of FLAG_REASONS) {
      const b = el("gl-btn", null, label);
      b.addEventListener("click", (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        if (picked.has(id)) picked.delete(id); else picked.add(id);
        b.classList.toggle("gl-on", picked.has(id));
      });
      row.appendChild(b);
    }
    popEl.appendChild(row);
    const note = document.createElement("textarea");
    note.className = "gl-note";
    note.placeholder = "What's wrong? (optional)";
    popEl.appendChild(note);
    const sendBtn = el("gl-btn", "gl-send", "Send flag");
    popEl.appendChild(sendBtn);
    sendBtn.addEventListener("click", async (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const { mask, ...region } = r;
        const shown = bub.querySelector("gl-tb")?.firstChild?.innerText || "";
        const words = [...bub.querySelectorAll("gl-w")].map((w) => ({ t: w.textContent, cls: w.className, seg: w.__seg ? { t: w.__seg.t, b: w.__seg.b, r: w.__seg.r, L: w.__seg.L, new: w.__seg.new } : null }));
        const res = await send({ type: "report", report: { reason: [...picked].join(",") || "other", note: note.value.trim(), words, page: location.href, src: rec?.src || "", size: rec?.data ? [rec.data.w, rec.data.h] : null, region, shown, settings: { maxLesson: S.maxLesson, kanjiLesson: S.kanjiLesson, newRate: S.newRate, minKeep: S.minKeep, script: S.script } } });
        closePop();
        r.__flagged = true;
        bub.classList.add("gl-flagged");
        const sync = res?.sync;
        toast(!res?.ok ? "Couldn't save the flag" : sync?.sent ? "Flag sent to GitHub" : sync?.error ? `Saved, GitHub failed: ${sync.error.slice(0, 60)}` : `Flagged (${res.count} saved)`, 2400);
    });
    document.documentElement.appendChild(popEl);
    placePop(bub);
  }

  const fmtWait = (ms) => {
    const m = ms / 60000;
    if (m < 60) return `${Math.max(1, Math.round(m))} min`;
    if (m < 1440) return `${Math.round(m / 60)} h`;
    if (m < 43200) return `${Math.round(m / 1440)} d`;
    return `${Math.round(m / 43200)} mo`;
  };

  function showPop(target) {
    closePop();
    const s = target.__seg;
    const key = wordKey(s);
    const card = cards[key];
    popEl = el("gl-pop");
    const cls = target.classList;
    const tag = cls.contains("gl-new") ? ["New word", "#0f766e"] : cls.contains("gl-kanji") ? ["New kanji for you", "#7e22ce"] : cls.contains("gl-due") ? ["Review due", "#b45309"] : null;
    if (tag) {
      const t = el("gl-tag", null, tag[0]);
      t.style.setProperty("background", tag[1], "important");
      popEl.appendChild(t);
    }
    popEl.appendChild(el("b", null, s.t));
    const rd = s.r || readingFor(s);
    if (rd && rd !== s.t) popEl.appendChild(el("i", null, rd));
    popEl.appendChild(el("div", null, s.m || s.hit?.m || ""));
    if (s.b && s.b !== s.t) {
      const d = el("gl-dict");
      const br = dictReading(s);
      d.append(el("span", null, "Dictionary form "), el("b", null, s.b), br && br !== s.b ? el("i", null, ` ${br}`) : "");
      const cl = conjLabel(s);
      if (cl) d.append(el("small", null, `This is the ${cl}`));
      popEl.appendChild(d);
    }
    const ks = [...new Set([...String(s.t)].filter((ch) => HAS_KANJI.test(ch)))];
    if (ks.length) popEl.appendChild(el("small", null, "Kanji: " + ks.map((ch) => `${ch} ${kanjiMap[ch] ? `L${kanjiMap[ch]}${kanjiMap[ch] <= S.kanjiLesson ? " ✓" : ""}` : "not in Genki"}`).join(" · ")));
    const lesson = s.hit ? `Genki L${s.hit.l}` : "";
    const next = card ? (card.due <= Date.now() ? "due now" : `next review in ${fmtWait(card.due - Date.now())}`) : "";
    const extra = [lesson, s.en ? `Replaces "${s.en}"` : "", !isKnown(s) ? "Not in your Genki list yet" : "", next].filter(Boolean).join(" · ");
    popEl.appendChild(el("small", null, extra));
    if (!lib) {
      const warn = el("small", null, "No word list loaded, so nothing can be marked new. Open Settings → Word library and import genki-data.json.");
      warn.style.setProperty("color", "#fbbf24", "important");
      popEl.appendChild(warn);
    }
    const row = el("gl-rate");
    for (const [g, label] of [[1, "No idea"], [2, "Shaky"], [3, "Got it"], [4, "Easy"]]) {
      const btn = el("gl-btn", null, label);
      btn.dataset.g = g;
      btn.addEventListener("click", async (e) => {
        e.preventDefault(); e.stopPropagation();
        const res = await send({ type: "rate", key, grade: g, kanji: !!s.kanjiShown });
        if (g === 4 && S.script !== "kana") {
          const runs = kanjiRuns(s.t, s.r, s.f);
          if (runs.length) {
            const { kanjiReads: kr = {} } = await chrome.storage.local.get("kanjiReads");
            for (const [b, rt] of runs) kr[readKey(b, rt)] = kr[readKey(b, rt)] || Date.now();
            await chrome.storage.local.set({ kanjiReads: kr });
          }
        }
        closePop();
        if (res?.ok) toast(`${label} · ${s.t} · next review in ${fmtWait(res.card.due - Date.now())}`, 1800);
      });
      row.appendChild(btn);
    }
    popEl.appendChild(row);
    const runs = S.script !== "kana" ? kanjiRuns(s.t, s.r, s.f) : [];
    if (runs.length) {
      const kr = el("gl-kr");
      kr.appendChild(el("small", null, "Always show this kanji with this reading:"));
      const chips = el("gl-flag");
      for (const [b, rt] of runs) {
        const on = !!kanjiReads[readKey(b, rt)];
        const chip = el("gl-btn", on ? "gl-kchip gl-on" : "gl-kchip", `${b} ${rt}${on ? " ✓" : ""}`);
        chip.addEventListener("click", async (e) => {
          e.preventDefault(); e.stopPropagation();
          const { kanjiReads: all = {} } = await chrome.storage.local.get("kanjiReads");
          const k = readKey(b, rt);
          if (all[k]) delete all[k]; else all[k] = Date.now();
          await chrome.storage.local.set({ kanjiReads: all });
          closePop();
          toast(all[k] ? `${b} (${rt}) shows as kanji everywhere` : `${b} (${rt}) back to your kanji level`, 1800);
        });
        chips.appendChild(chip);
      }
      kr.appendChild(chips);
      popEl.appendChild(kr);
    }
    if (kanjiWords[s.kk]) {
      const kb = el("gl-btn", "gl-kbtn", "Stop always showing kanji for this word");
      kb.addEventListener("click", async (e) => {
        e.preventDefault(); e.stopPropagation();
        const { kanjiWords: kw = {} } = await chrome.storage.local.get("kanjiWords");
        delete kw[s.kk];
        await chrome.storage.local.set({ kanjiWords: kw });
        closePop();
        toast(`${s.t}: back to your kanji level`, 1600);
      });
      popEl.appendChild(kb);
    }
    const ver = el("small", null, `Genki Lens v${chrome.runtime.getManifest().version}`);
    ver.style.setProperty("opacity", ".45", "important");
    popEl.appendChild(ver);
    document.documentElement.appendChild(popEl);
    placePop(target);
  }


  function onTap(e) {
    if (suppressClick) { suppressClick = false; if (e.target.closest?.("gl-bub")) { e.preventDefault(); e.stopPropagation(); return; } }
    if (popEl && popEl.contains(e.target)) return;
    if (popEl) closePop();
    if (pagePeek) return;
    const sx = e.target.closest?.("gl-x");
    if (sx && sx.__simp) { e.preventDefault(); e.stopPropagation(); showSimp(sx); return; }
    const w = e.target.closest?.("gl-w");
    if (w) { e.preventDefault(); e.stopPropagation(); showPop(w); return; }
    const gr = e.target.closest?.("gl-g");
    if (gr && /[\u3040-\u30ff\u4e00-\u9fff]/.test(gr.textContent)) { e.preventDefault(); e.stopPropagation(); showGrammar(gr); return; }
    const en = e.target.closest?.("gl-en");
    if (en) { e.preventDefault(); e.stopPropagation(); showLookup(en); return; }
    if (e.target.closest?.("gl-bub")) { e.preventDefault(); e.stopPropagation(); }
  }

  function placePop(target, following = false) {
    popAnchor = target;
    const r = target.getBoundingClientRect();
    const pw = popEl.offsetWidth, ph = popEl.offsetHeight;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), innerWidth - pw - 8);
    if (!following) popAbove = r.top - ph - 10 > 8 || r.bottom + 10 + ph > innerHeight && r.top > innerHeight - r.bottom;
    const top = popAbove ? r.top - ph - 10 : r.bottom + 10;
    Object.assign(popEl.style, { left: left + "px", top: top + "px" });
  }

  function showSimp(target) {
    closePop();
    const { ja, en } = target.__simp;
    popEl = el("gl-pop");
    popEl.appendChild(el("b", null, ja));
    popEl.appendChild(el("div", null, `Simplified from: ${en}`));
    popEl.appendChild(el("small", null, "The original term was too hard for your level, so it was rewritten in words you know."));
    document.documentElement.appendChild(popEl);
    placePop(target);
  }


  const GLOSS = {
    "は": "Topic marker: \"as for X\". Marks what the sentence is about.",
    "が": "Marks who or what does the action (subject). After a full clause it means \"but\".",
    "を": "Marks the thing the action is done to (object).",
    "に": "To, at, in, or a point in time. Also who you give or ask something to.",
    "で": "At (where something happens), or by means of / using.",
    "へ": "Toward (a direction).",
    "と": "And (joining nouns), with (someone), or marks a quote.",
    "も": "Also, too. With a negative: not even.",
    "の": "Possession or link: \"X's\" or \"X of\". Also turns a phrase into a noun.",
    "から": "From (a place or time), or \"because / so\" after a reason.",
    "まで": "Until, up to, as far as.",
    "より": "Than (comparing), or from.",
    "や": "And (a non-complete list: A, B, and so on).",
    "か": "Question marker. Between nouns: or.",
    "ね": "Seeking agreement: \"right?\", \"isn't it?\"",
    "よ": "Telling the listener something new: \"you know\", \"I tell you\".",
    "よね": "\"Right?\" Asserting and checking at the same time.",
    "な": "After a verb: don't (casual command). At the end: a feeling or musing.",
    "けど": "But, although. At the end: softens what was said.",
    "けれど": "But, although.",
    "けれども": "But, although.",
    "でも": "But (starting a sentence). After a noun: even.",
    "しかし": "However (formal).",
    "だから": "So, that's why. Starts a result from what was just said.",
    "ですから": "So, that's why (polite).",
    "それで": "And so, then (what happened as a result).",
    "そして": "And then (next in a sequence).",
    "それから": "After that, and also.",
    "それに": "Besides, on top of that.",
    "じゃあ": "Well then, in that case.",
    "では": "Well then (formal). After a noun: as for / in.",
    "ので": "Because, so (softer than から).",
    "のに": "Even though, despite. Shows surprise or frustration.",
    "って": "Casual quote (\"he said\", \"called\"), or casual topic marker.",
    "だけ": "Only, just.",
    "しか": "Nothing but (used with a negative verb).",
    "ばかり": "Only, nothing but, or just did.",
    "ぐらい": "About, around (amount). Also \"at least\".",
    "くらい": "About, around (amount). Also \"at least\".",
    "など": "Things like, etc.",
    "です": "Polite \"is / am / are\".",
    "でした": "Polite \"was / were\".",
    "だ": "Casual \"is / am / are\".",
    "だった": "Casual \"was / were\".",
    "でしょう": "Probably, I suppose. With a rising tone: right?",
    "だろう": "Probably, I wonder (casual).",
    "かもしれない": "Might, maybe.",
    "かもしれません": "Might, maybe (polite).",
    "ながら": "While (doing two things at once).",
    "たら": "If / when (after something happens).",
    "なら": "If it's the case that, if you mean.",
    "とき": "When, at the time.",
    "まだ": "Still, not yet.",
    "もし": "If. Starts an if-sentence as a heads-up; the real \"if\" is the ending (たら, なら, ば). Not the same as かもしれない (might).",
    "もしも": "If (stronger: if by any chance). The ending たら/なら carries the \"if\".",
    "もう": "Already, anymore.",
    "ぜんぜん": "Not at all (with a negative).",
  };
  function glossFor(t) {
    if (GLOSS[t]) return GLOSS[t];
    const parts = [];
    let rest = t;
    while (rest) {
      let found = "";
      for (let n = Math.min(rest.length, 7); n > 0; n--) if (GLOSS[rest.slice(0, n)]) { found = rest.slice(0, n); break; }
      if (!found) return parts.length ? parts.join(" + ") : "";
      parts.push(`${found}: ${GLOSS[found]}`);
      rest = rest.slice(found.length);
    }
    return parts.join("\n");
  }

  function showGrammar(target) {
    closePop();
    const s = target.__seg;
    const t = String(s.t).replace(/[。、！？…!?.,\s]/g, "");
    popEl = el("gl-pop");
    popEl.appendChild(el("b", null, s.t));
    const rd = readingFor(s);
    if (rd && rd !== s.t) popEl.appendChild(el("i", null, rd));
    const here = s.m ? String(s.m) : "";
    const gl = glossFor(t);
    if (here) { const d = el("div", null, `Here: ${here}`); d.style.setProperty("font-weight", "600", "important"); popEl.appendChild(d); }
    if (gl) for (const line of gl.split("\n")) popEl.appendChild(el(here ? "small" : "div", null, line));
    const hits = grammarList.filter((g) => (s.g && g.id === s.g) || (t.length > 1 && g.pattern.includes(t))).slice(0, 2);
    for (const g of hits) popEl.appendChild(el("small", null, `Genki L${g.lesson} · ${g.pattern}: ${g.use}`));
    if (!here && !gl && !hits.length) popEl.appendChild(el("div", null, "Grammar ending. Re-translate the page to get its meaning here."));
    document.documentElement.appendChild(popEl);
    placePop(target);
  }

  async function showLookup(target) {
    closePop();
    const { word, sentence } = target.__en;
    const pop = el("gl-pop");
    popEl = pop;
    pop.appendChild(el("b", null, word));
    const body = el("small", null, "Looking it up…");
    pop.appendChild(body);
    document.documentElement.appendChild(pop);
    placePop(target);
    const res = await send({ type: "lookupWord", word, sentence });
    if (popEl !== pop) return;
    if (!res?.ok || !res.result?.t) { body.textContent = res?.message || "Couldn't look that up."; return; }
    const seg = { k: "w", ...res.result, en: word };
    pop.innerHTML = "";
    const { w } = wordEl(seg, lookup(seg));
    const big = el("b");
    big.append(w);
    pop.appendChild(big);
    const rd = readingFor(seg);
    if (rd && rd !== seg.t) pop.appendChild(el("i", null, rd));
    pop.appendChild(el("div", null, seg.m || word));
    const info = [seg.b && seg.b !== seg.t ? `Dictionary form: ${seg.b}` : "", lookup(seg) ? `Genki L${lookup(seg).l}` : "Not in your Genki list yet", seg.note || ""].filter(Boolean).join(" · ");
    pop.appendChild(el("small", null, info));
    const row = el("gl-rate");
    const use = el("gl-btn", null, "Show in Japanese");
    use.dataset.g = "4";
    use.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      overrides.set(`${sentence}::${word.toLowerCase()}`, seg);
      closePop();
      rerenderAll();
    });
    row.appendChild(use);
    pop.appendChild(row);
    placePop(target);
  }


  function makeFab() {
    if (fab || !S.floatingButton) return;
    fab = el("gl-fab", null, "あ");
    fab.appendChild(el("gl-n", null, "0"));
    let timer, longPressed = false;
    const start = (e) => {
      longPressed = false;
      timer = setTimeout(async () => {
        longPressed = true;
        const without = (arr) => arr.filter((h) => h !== HOST);
        if (S.siteMode === "blocklist") await chrome.storage.local.set({ blockedSites: [...without(S.blockedSites), HOST] });
        else await chrome.storage.local.set({ allowedSites: without(S.allowedSites) });
        toast(`Genki Lens is off for ${HOST}. Turn it back on from the extension menu.`);
      }, 650);
    };
    const end = (e) => {
      clearTimeout(timer);
      if (longPressed) return;
      pagePeek = !pagePeek;
      fab.classList.toggle("gl-peeking", pagePeek);
      fab.firstChild.textContent = pagePeek ? "EN" : "あ";
      closePop();
      for (const rec of records.values()) rec.ov?.classList.toggle("gl-hidden", pagePeek);
    };
    fab.addEventListener("pointerdown", start);
    fab.addEventListener("pointerup", end);
    fab.addEventListener("pointercancel", () => clearTimeout(timer));
    fab.addEventListener("contextmenu", (e) => e.preventDefault());
    document.documentElement.appendChild(fab);
    updateFabCount();
  }

  function start() {
    if (active) return;
    active = true;
    if (!styleEl) {
      styleEl = el("style", null, CSS);
      styleEl.id = "genki-lens-style";
    }
    (document.head || document.documentElement).appendChild(styleEl);
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const rec = records.get(e.target);
        if (e.isIntersecting && rec?.status === "idle") processRec(rec);
      }
    }, { rootMargin: `${S.preloadScreens * 100}% 0px ${S.preloadScreens * 100}% 0px` });
    mo = new MutationObserver(scheduleScan);
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset", "data-src"] });
    document.addEventListener("click", onTap, true);
    document.addEventListener("pointerdown", onPressStart, true);
    document.addEventListener("pointermove", onPressMove, true);
    document.addEventListener("pointerup", onPressEnd, true);
    document.addEventListener("pointercancel", onPressEnd, true);
    document.addEventListener("contextmenu", (e) => { if (e.target.closest?.("gl-bub")) e.preventDefault(); }, true);
    document.addEventListener("scroll", followPop, { passive: true, capture: true });
    addEventListener("resize", followPop, { passive: true });
    visualViewport?.addEventListener("resize", followPop, { passive: true });
    visualViewport?.addEventListener("scroll", followPop, { passive: true });
    makeFab();
    for (const rec of records.values()) {
      if (rec.data) render(rec);
      else if (rec.status !== "loading") { rec.status = "idle"; }
    }
    scan();
  }

  function stop() {
    if (!active) return;
    active = false;
    io?.disconnect(); mo?.disconnect();
    document.removeEventListener("click", onTap, true);
    document.removeEventListener("scroll", followPop, true);
    removeEventListener("resize", followPop);
    visualViewport?.removeEventListener("resize", followPop);
    visualViewport?.removeEventListener("scroll", followPop);
    closePop();
    for (const rec of records.values()) { rec.ov?.remove(); rec.ov = null; rec.badge = null; if (rec.status !== "done") rec.status = "idle"; }
    fab?.remove(); fab = null;
    styleEl?.remove();
  }

  async function refresh(changedKeys) {
    const got = await chrome.storage.local.get([...Object.keys(DEFAULTS), "cards", "kanjiWords", "kanjiReads"]);
    cards = got.cards || {};
    kanjiWords = got.kanjiWords || {};
    kanjiReads = got.kanjiReads || {};
    S = { ...DEFAULTS, ...got };
    const libRes = await send({ type: "library" });
    const d = await send({ type: "devInfo" });
    if (d?.ok) dev = d;
    if (dev.on && !devStarted) startDev();
    lib = libRes?.ok ? buildLibIndex(libRes.words) : null;
    kanjiMap = libRes?.kanji || {};
    grammarList = libRes?.grammar || [];
    const want = isActive();
    if (want && !active) start();
    else if (!want && active) stop();
    else if (active) {
      if (changedKeys?.includes("floatingButton")) { fab?.remove(); fab = null; makeFab(); }
      const reprocess = changedKeys?.some((k) => ["maxLesson", "mixEveryday", "library", "libraryHash", "replaceSfx", "model", "provider", "deepseekModel", "vocabReading", "vocabExtras"].includes(k));
      if (reprocess) {
        for (const rec of records.values()) { rec.ov?.remove(); rec.ov = null; rec.data = null; rec.status = "idle"; io.unobserve(rec.img); }
        records.clear();
        scan();
      } else rerenderAll();
    }
  }

  function startDev() {
    devStarted = true;
    try {
      const last = sessionStorage.getItem("gl-build");
      if (last !== dev.build) toast(`Genki Lens updated · build ${dev.build}`, 2500);
      sessionStorage.setItem("gl-build", dev.build);
    } catch {}
    setInterval(() => send({ type: "devTick" }), 2000);
    if (dev.cfg.autoScroll) {
      let idle = 0;
      setInterval(() => {
        if (!active) return;
        const near = [...records.values()].some((r) => r.status === "loading" && r.img.getBoundingClientRect().top < innerHeight * 1.5);
        if (near) return;
        if (++idle < (dev.cfg.dwell || 2)) return;
        idle = 0;
        if (innerHeight + scrollY < document.documentElement.scrollHeight - 5) scrollBy({ top: innerHeight * 0.8, behavior: "instant" });
      }, 1000);
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const keys = Object.keys(changes).filter((k) => k !== "stats");
    if (keys.length) refresh(keys);
  });

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === "rerender") {
      refresh(["rerender"]);
      reply({ ok: true });
    } else if (msg.type === "retranslate") {
      for (const rec of records.values()) {
        rec.ov?.remove(); rec.ov = null; rec.data = null;
        if (rec.status !== "loading") processRec(rec, true);
      }
      reply({ ok: true });
    } else if (msg.type === "partial") {
      for (const rec of records.values()) {
        if (rec.status === "loading" && rec.src === msg.src && active) {
          rec.data = msg.data;
          render(rec);
          setBadge(rec, `変換中 ${msg.done}/${msg.total}`);
        }
      }
      reply({ ok: true });
    } else if (msg.type === "retryFailed") {
      for (const rec of records.values()) if (rec.status === "error") processRec(rec);
      reply({ ok: true });
    } else if (msg.type === "pageStatus") {
      const recs = [...records.values()];
      reply({ ok: true, active, done: recs.filter((r) => r.status === "done").length, loading: recs.filter((r) => r.status === "loading").length, failed: recs.filter((r) => r.status === "error").length });
    }
  });

  refresh();
})();
