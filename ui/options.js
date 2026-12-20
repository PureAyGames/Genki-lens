import { getSettings } from "../lib/settings.js";
import { parseLibrary, libraryHash } from "../lib/library.js";
import { bindReading } from "./reading.js";

const $ = (id) => document.getElementById(id);
const save = (obj) => chrome.storage.local.set(obj);

async function load() {
  const s = await getSettings();
  $("provider").value = s.provider;
  showProvider(s.provider);
  $("deepseekKey").value = s.deepseekKey;
  $("deepseekModel").value = s.deepseekModel;
  $("deepseekBase").value = s.deepseekBase;
  $("deepseekThinking").value = s.deepseekThinking;
  $("apiKey").value = s.apiKey;
  $("model").value = s.model;
  $("apiBase").value = s.apiBase;
  for (const k of ["maxConcurrent", "preloadScreens"]) { $(k).value = s[k]; $(k + "Val").textContent = s[k]; }
  $("siteMode").value = s.siteMode;
  showSites(s);
  $("floatingButton").checked = s.floatingButton;
  $("replaceSfx").checked = s.replaceSfx;
  $("vocabReading").checked = s.vocabReading;
  $("vocabExtras").checked = s.vocabExtras;
  await showLib();
  await showStats();
}

function showProvider(p) {
  $("dsBox").style.display = p === "deepseek" ? "" : "none";
  $("gmBox").style.display = p === "gemini" ? "" : "none";
}

function showSites(s) {
  const block = s.siteMode === "blocklist";
  $("sitesLabel").textContent = block ? "Off list (Genki Lens never runs here)" : "On list (Genki Lens only runs here)";
  $("sites").value = (block ? s.blockedSites : s.allowedSites).join("\n");
}

async function showLib() {
  const res = await chrome.runtime.sendMessage({ type: "library" }).catch(() => null);
  if (!res?.ok) { $("libStatus").textContent = "Couldn't load the word list."; return; }
  const s = await getSettings();
  const name = res.source === "built-in" ? "Bundled Genki 3rd edition index" : res.source === "imported" ? "Imported list" : "No word list yet";
  const kc = Object.keys(res.kanji || {}).length;
  $("libStatus").innerHTML = res.total
    ? `<span class="ok">${name}: ${res.words.length} of ${res.total} words active, ${kc} kanji</span> (lessons 1-${s.maxLesson}).`
    : `<span class="warn">No word list yet.</span> Import your genki-data.json below (one time per browser).`;
}

async function showStats() {
  const { stats = {} } = await chrome.storage.local.get("stats");
  const res = await chrome.runtime.sendMessage({ type: "cacheCount" }).catch(() => null);
  $("stats").textContent = `${stats.pages || 0} pages converted in ${stats.calls || 0} AI calls · ${(stats.inputTokens || 0).toLocaleString()} input tokens (${(stats.cachedTokens || 0).toLocaleString()} cached) · ${(stats.outputTokens || 0).toLocaleString()} output tokens · ${res?.count ?? "?"} pages in cache`;
}

async function importText(text) {
  try {
    const t = text.trim();
    if (t.startsWith("{")) {
      const obj = JSON.parse(t);
      if (Array.isArray(obj.vocab) && obj.kanji && typeof obj.kanji === "object") {
        await save({ library: obj.vocab, libraryHash: libraryHash(obj.vocab), kanjiMap: obj.kanji });
        $("libPreview").textContent = `Imported ${obj.vocab.length} words and ${Object.keys(obj.kanji).length} kanji.`;
        showLib();
        return;
      }
    }
    const words = parseLibrary(text);
    if (!words.length) throw new Error("No words found. Each row needs Japanese and an English meaning.");
    await save({ library: words, libraryHash: libraryHash(words) });
    $("libPreview").textContent = "Sample: " + words.slice(0, 5).map((w) => `${w.k || w.r} (${w.r}) = ${w.m} [L${w.l}]`).join(" · ");
    showLib();
  } catch (e) {
    $("libPreview").innerHTML = `<span class="warn">${e.message}</span>`;
  }
}

$("provider").addEventListener("change", (e) => { save({ provider: e.target.value }); showProvider(e.target.value); });
$("deepseekKey").addEventListener("change", (e) => save({ deepseekKey: e.target.value.trim() }));
$("deepseekModel").addEventListener("change", (e) => save({ deepseekModel: e.target.value.trim() || "deepseek-flash" }));
$("deepseekBase").addEventListener("change", (e) => save({ deepseekBase: e.target.value.trim().replace(/\/$/, "") }));
$("deepseekThinking").addEventListener("change", (e) => save({ deepseekThinking: e.target.value }));
$("apiKey").addEventListener("change", (e) => save({ apiKey: e.target.value.trim() }));
$("model").addEventListener("change", (e) => save({ model: e.target.value.trim() || "gemini-3.5-flash" }));
$("apiBase").addEventListener("change", (e) => save({ apiBase: e.target.value.trim().replace(/\/$/, "") }));
for (const k of ["maxConcurrent", "preloadScreens"]) {
  $(k).addEventListener("input", (e) => { $(k + "Val").textContent = e.target.value; save({ [k]: +e.target.value }); });
}
$("siteMode").addEventListener("change", async (e) => { await save({ siteMode: e.target.value }); showSites(await getSettings()); });
$("sites").addEventListener("change", async (e) => {
  const list = [...new Set(e.target.value.split(/\s+/).map((h) => h.replace(/^https?:\/\//, "").replace(/\/.*$/, "").trim()).filter(Boolean))];
  const s = await getSettings();
  await save(s.siteMode === "blocklist" ? { blockedSites: list } : { allowedSites: list });
});
$("floatingButton").addEventListener("change", (e) => save({ floatingButton: e.target.checked }));
$("replaceSfx").addEventListener("change", (e) => save({ replaceSfx: e.target.checked }));
$("vocabReading").addEventListener("change", async (e) => { await save({ vocabReading: e.target.checked }); showLib(); });
$("vocabExtras").addEventListener("change", async (e) => { await save({ vocabExtras: e.target.checked }); showLib(); });
$("libFile").addEventListener("change", async (e) => { const f = e.target.files[0]; if (f) importText(await f.text()); });
$("libImport").addEventListener("click", () => importText($("libPaste").value));
$("libClear").addEventListener("click", async () => { await chrome.storage.local.remove(["library", "kanjiMap"]); await save({ libraryHash: "none" }); $("libPreview").textContent = ""; showLib(); });
$("clearCache").addEventListener("click", async () => { await chrome.runtime.sendMessage({ type: "clearCache" }); showStats(); });
$("resetStats").addEventListener("click", async () => { await chrome.storage.local.remove("stats"); showStats(); });

load();
bindReading();

async function showFlags() {
  const { reports = [], flagSync, flagRepo = "", flagToken = "" } = await chrome.storage.local.get(["reports", "flagSync", "flagRepo", "flagToken"]);
  const pending = reports.filter((r) => !r.issue).length;
  $("flagCount").textContent = `${reports.length} saved, ${reports.length - pending} sent to GitHub.`;
  if (document.activeElement !== $("flagRepo")) $("flagRepo").value = flagRepo;
  if (document.activeElement !== $("flagToken")) $("flagToken").value = flagToken;
  $("flagSync").textContent = flagSync?.error ? `Last send failed: ${flagSync.error}` : flagSync ? `Last sent ${new Date(flagSync.time).toLocaleTimeString()}` : "";
  return reports;
}
showFlags();
$("exportFlags").addEventListener("click", async () => {
  const reports = await showFlags();
  const url = URL.createObjectURL(new Blob([JSON.stringify(reports, null, 1)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = `genki-lens-flags-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
$("clearFlags").addEventListener("click", async () => {
  if (!confirm("Delete all flagged bubbles?")) return;
  await chrome.storage.local.set({ reports: [] });
  showFlags();
});

$("flagRepo").addEventListener("change", (e) => save({ flagRepo: e.target.value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\/$/, "") }));
$("flagToken").addEventListener("change", (e) => save({ flagToken: e.target.value.trim() }));
$("sendFlags").addEventListener("click", async () => {
  $("flagSync").textContent = "Sending…";
  const res = await chrome.runtime.sendMessage({ type: "syncFlags" });
  await showFlags();
  if (res?.sync && !res.sync.error) $("flagSync").textContent = `Sent ${res.sync.sent}. ${res.sync.pending} waiting.`;
});
