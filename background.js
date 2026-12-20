import { getSettings, providerConfig } from "./lib/settings.js";
import { buildSystemPrompt, buildLookupPrompt, userPrompt, promptParts } from "./lib/prompt.js";
import { pullRemote, checkLocalFilesChanged } from "./lib/remote.js";
import { planTiles, renderTile, regionsFromTile, dedupe, finishMasks } from "./lib/image.js";
import { callGemini } from "./lib/gemini.js";
import { callDeepSeek } from "./lib/deepseek.js";
import { fetchWithTimeout } from "./lib/http.js";
import { DEV, initDev, devTick, devLog } from "./lib/dev.js";
import { rateWord } from "./lib/srs.js";
import { syncFlags } from "./lib/flags.js";
import { GRAMMAR } from "./data/grammar.js";

const devReady = initDev();
import { cacheGet, cachePut, cacheClear, cacheCount } from "./lib/cache.js";
import { loadLibrary, loadKanji, activeWords } from "./lib/library.js";

class CodedError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

let running = 0;
const waiters = [];
async function acquire(limit) {
  if (running < limit) { running++; return; }
  await new Promise((r) => waiters.push(r));
  running++;
}
function release() {
  running--;
  waiters.shift()?.();
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

async function setReferer(url, pageUrl) {
  try {
    const host = new URL(url).hostname;
    const id = (parseInt(hashStr(host), 36) % 900000) + 1;
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [id],
      addRules: [{
        id,
        priority: 1,
        action: { type: "modifyHeaders", requestHeaders: [{ header: "referer", operation: "set", value: new URL(pageUrl).origin + "/" }] },
        condition: { requestDomains: [host], tabIds: [chrome.tabs.TAB_ID_NONE], resourceTypes: ["xmlhttprequest", "other"] },
      }],
    });
  } catch (e) {
    console.warn("referer rule failed", e);
  }
}

async function fetchImageBlob(src, pageUrl, dataUrl) {
  if (dataUrl) return (await fetch(dataUrl)).blob();
  if (src.startsWith("blob:")) throw new CodedError("FETCH_FAILED", "blob URL");
  if (!src.startsWith("data:")) await setReferer(src, pageUrl);
  try {
    const res = await fetchWithTimeout(src, { credentials: "omit", cache: "force-cache" }, 30000);
    if (!res.ok) throw new Error(String(res.status));
    return await res.blob();
  } catch (e) {
    throw new CodedError("FETCH_FAILED", e.message);
  }
}

async function bumpStats(usage, tiles) {
  const { stats = {} } = await chrome.storage.local.get("stats");
  stats.pages = (stats.pages || 0) + 1;
  stats.calls = (stats.calls || 0) + tiles;
  stats.inputTokens = (stats.inputTokens || 0) + (usage.promptTokenCount || 0);
  stats.outputTokens = (stats.outputTokens || 0) + (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0);
  stats.cachedTokens = (stats.cachedTokens || 0) + (usage.cachedContentTokenCount || 0);
  await chrome.storage.local.set({ stats });
}

const inflight = new Map();

async function processImage({ src, pageUrl, dataUrl, fresh }, tabId) {
  const s = await getSettings();
  const pc = providerConfig(s);
  if (!pc.apiKey) throw new CodedError("NO_KEY", `Add your ${pc.name} API key in Genki Lens settings`);
  const { words, source } = await loadLibrary();
  const library = activeWords(words, s);
  const { libraryHash = "none", remotePrompt } = await chrome.storage.local.get(["libraryHash", "remotePrompt"]);
  const libKey = `${source === "imported" ? libraryHash : source}-${s.vocabReading ? 1 : 0}${s.vocabExtras ? 1 : 0}`;
  const promptVersion = promptParts(remotePrompt).version;
  const srcKey = src.length > 400 ? "h:" + hashStr(src) + src.length : src;
  const key = ["m2", promptVersion, s.newRate > 0 ? 1 : 0, s.mixEveryday ? 1 : 0, s.provider, pc.model, s.maxLesson, libKey, s.replaceSfx ? 1 : 0, srcKey].join("|");

  const cached = await cacheGet(key);
  if (cached && !DEV.cfg.noCache && !fresh) return cached;
  if (inflight.has(key) && !dataUrl) return inflight.get(key);

  const job = (async () => {
    const blob = await fetchImageBlob(src, pageUrl, dataUrl);
    const bitmap = await createImageBitmap(blob);
    const W = bitmap.width, H = bitmap.height;
    const tiles = planTiles(W, H);
    const rendered = [];
    for (const t of tiles) rendered.push(await renderTile(bitmap, t));
    bitmap.close?.();
    const system = buildSystemPrompt({ maxLesson: s.maxLesson, library, replaceSfx: s.replaceSfx, newPerSentence: s.newRate > 0 ? 1 : 0, mixEveryday: s.mixEveryday, remote: remotePrompt });
    const call = s.provider === "gemini" ? callGemini : callDeepSeek;
    const usage = { promptTokenCount: 0, candidatesTokenCount: 0, thoughtsTokenCount: 0, cachedContentTokenCount: 0 };
    const perTile = new Array(tiles.length).fill(null);
    const devTiles = [];
    let done = 0, failed = 0, lastError = null;

    await Promise.all(tiles.map(async (tile, i) => {
      await acquire(s.maxConcurrent);
      const tStart = performance.now();
      try {
        const { b64, pixels, scale } = rendered[i];
        const r = await call({ apiBase: pc.apiBase, apiKey: pc.apiKey, model: pc.model, thinking: pc.thinking, system, imageB64: b64, userText: userPrompt(remotePrompt) });
        for (const k of Object.keys(usage)) usage[k] += r.usage[k] || 0;
        perTile[i] = await finishMasks(regionsFromTile(r.json, tile, i, tiles.length, W, pixels, scale), pixels);
        devTiles[i] = { ms: Math.round(performance.now() - tStart), usage: r.usage, raw: r.json };
      } catch (e) {
        failed++;
        lastError = e;
        devTiles[i] = { ms: Math.round(performance.now() - tStart), error: e.message };
        console.warn("tile failed", i, e);
      } finally {
        release();
        rendered[i] = null;
        done++;
      }
      if (tabId != null && done < tiles.length) {
        const partial = { w: W, h: H, regions: dedupe(perTile.flat().filter(Boolean)) };
        chrome.tabs.sendMessage(tabId, { type: "partial", src, data: partial, done, total: tiles.length }).catch(() => {});
      }
    }));

    if (failed === tiles.length) throw lastError;
    const result = { w: W, h: H, regions: dedupe(perTile.flat().filter(Boolean)), at: Date.now() };
    if (failed) result.partialError = `${failed} of ${tiles.length} parts failed: ${lastError?.message || ""}`;
    else await cachePut(key, result);
    await bumpStats(usage, tiles.length);
    if (DEV.on) result.dev = { src, W, H, tiles, provider: s.provider, model: pc.model, at: new Date().toISOString(), devTiles, regions: result.regions.map(({ x, y, w, h, type, en, sents }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), type, en, sents })) };
    return result;
  })();
  inflight.set(key, job);
  try {
    return await job;
  } finally {
    inflight.delete(key);
  }
}

async function lookupWord({ word, sentence }) {
  const s = await getSettings();
  const pc = providerConfig(s);
  if (!pc.apiKey) throw new CodedError("NO_KEY", `Add your ${pc.name} API key in Genki Lens settings`);
  const { words } = await loadLibrary();
  const { remotePrompt } = await chrome.storage.local.get("remotePrompt");
  const system = buildLookupPrompt({ maxLesson: s.maxLesson, library: activeWords(words, s), remote: remotePrompt });
  const call = s.provider === "gemini" ? callGemini : callDeepSeek;
  const r = await call({ apiBase: pc.apiBase, apiKey: pc.apiKey, model: pc.model, thinking: pc.thinking, system, userText: `Word: "${word}"\nSentence: "${sentence}"` });
  return r.json;
}

chrome.alarms?.create("remote", { periodInMinutes: 60 });
chrome.alarms?.create("selfcheck", { periodInMinutes: 1 });
chrome.alarms?.create("flags", { periodInMinutes: 15 });
chrome.alarms?.onAlarm.addListener((a) => {
  if (a.name === "remote") pullRemote();
  if (a.name === "selfcheck") checkLocalFilesChanged();
  if (a.name === "flags") syncFlags().catch(() => {});
});
chrome.runtime.onStartup?.addListener(() => pullRemote());
chrome.runtime.onInstalled?.addListener(async () => {
  pullRemote();
  const { preloadScreens, maxConcurrent, speedMigrated } = await chrome.storage.local.get(["preloadScreens", "maxConcurrent", "speedMigrated"]);
  if (speedMigrated) return;
  const upd = { speedMigrated: 1 };
  if (preloadScreens === undefined || preloadScreens <= 2) upd.preloadScreens = 40;
  if (maxConcurrent === undefined || maxConcurrent <= 4) upd.maxConcurrent = 12;
  await chrome.storage.local.set(upd);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    await devReady;
    switch (msg.type) {
      case "devInfo":
        return { ok: true, on: DEV.on, cfg: DEV.cfg, build: DEV.build };
      case "devTick":
        await devTick();
        return { ok: true };
      case "process":
        return { ok: true, data: await processImage(msg, sender.tab?.id) };
      case "library": {
        const s = await getSettings();
        const { words, source } = await loadLibrary();
        return { ok: true, source, total: words.length, words: activeWords(words, s), kanji: await loadKanji(), grammar: GRAMMAR.filter((g) => g.lesson <= s.maxLesson) };
      }
      case "report": {
        const { reports = [], remotePrompt } = await chrome.storage.local.get(["reports", "remotePrompt"]);
        reports.push({ ...msg.report, time: new Date().toISOString(), version: chrome.runtime.getManifest().version, prompt: promptParts(remotePrompt).version });
        while (reports.length > 500) reports.shift();
        await chrome.storage.local.set({ reports });
        const sync = await syncFlags().catch((e) => ({ error: String(e) }));
        return { ok: true, count: reports.length, sync };
      }
      case "syncFlags": {
        return { ok: true, sync: await syncFlags() };
      }
      case "rate":
        return { ok: true, card: await rateWord(msg.key, msg.grade, msg.kanji) };
      case "lookupWord":
        return { ok: true, result: await lookupWord(msg) };
      case "pullNow":
        return { ok: true, status: await pullRemote() };
      case "clearCache":
        await cacheClear();
        return { ok: true };
      case "cacheCount":
        return { ok: true, count: await cacheCount() };
      case "openOptions":
        chrome.runtime.openOptionsPage();
        return { ok: true };
      default:
        return { ok: false, error: "UNKNOWN" };
    }
  })().then(sendResponse, (e) => sendResponse({ ok: false, error: e.code || "ERROR", message: e.message }));
  return true;
});
