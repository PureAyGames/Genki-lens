import { getSettings, siteActive, setSiteActive, providerConfig } from "../lib/settings.js";
import { DOWNLOAD_URL, REPO_URL } from "../lib/remote.js";
import { bindReading } from "./reading.js";

const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let host = "";
try { host = new URL(tab.url).hostname; } catch {}
$("host").textContent = host || "This page can't be converted";
chrome.runtime.sendMessage({ type: "devInfo" }).then((d) => {
  const v = chrome.runtime.getManifest().version;
  $("host").textContent += ` · v${v}${d?.on ? ` build ${d.build}` : ""}`;
}).catch(() => {});

async function load() {
  const s = await getSettings();
  $("site").checked = siteActive({ ...s, enabled: true }, host);
  $("site").disabled = !host;
  $("enabled").checked = s.enabled;
  const warns = [];
  const pc = providerConfig(s);
  if (!pc.apiKey) warns.push(`No ${pc.name} API key yet. Open Settings to add one.`);
  const libInfo = await chrome.runtime.sendMessage({ type: "library" }).catch(() => null);
  if (!libInfo?.total) warns.push("No word list loaded, so nothing is marked as new. Open Settings → Word library and import genki-data.json.");
  $("warn").innerHTML = warns.map((w) => `<span class="warn">${w}</span>`).join("<br>");
  try {
    const st = await chrome.tabs.sendMessage(tab.id, { type: "pageStatus" });
    if (st?.ok) $("status").textContent = st.active ? `${st.done} pages converted${st.loading ? `, ${st.loading} in progress` : ""}${st.failed ? `, ${st.failed} failed` : ""}` : "Paused on this page";
  } catch { $("status").textContent = ""; }
}

$("site").addEventListener("change", async (e) => { await setSiteActive(host, e.target.checked); load(); });
$("enabled").addEventListener("change", (e) => chrome.storage.local.set({ enabled: e.target.checked }));
$("refresh").addEventListener("click", () => { chrome.tabs.reload(tab.id); window.close(); });
$("retranslate").addEventListener("click", async () => {
  await chrome.tabs.sendMessage(tab.id, { type: "retranslate" }).catch(() => {});
  $("status").textContent = "Re-translating this page…";
});
$("pull").addEventListener("click", async () => {
  $("update").textContent = "Checking GitHub…";
  const res = await chrome.runtime.sendMessage({ type: "pullNow" }).catch(() => null);
  showUpdate(res?.status);
  if (res?.status && !res.status.error) chrome.tabs.sendMessage(tab.id, { type: "rerender" }).catch(() => {});
});

function showUpdate(st) {
  const el = $("update");
  if (!st) { el.textContent = ""; return; }
  const v = chrome.runtime.getManifest().version;
  const when = new Date(st.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (st.error) el.innerHTML = `<span class="warn">Couldn't reach GitHub (${st.error}).</span>`;
  else if (st.updateAvailable) el.innerHTML = `<span class="warn">Version ${st.latest} is out (you have ${v}).</span> <a href="${DOWNLOAD_URL}" target="_blank">Download</a> · <a href="${REPO_URL}" target="_blank">GitHub</a>`;
  else el.innerHTML = `<span class="ok">Up to date</span> (v${v}, prompt v${st.promptVersion ?? "built-in"}, checked ${when})`;
}
chrome.storage.local.get("remoteStatus").then(({ remoteStatus }) => showUpdate(remoteStatus));
$("optionsTop").addEventListener("click", () => chrome.runtime.openOptionsPage());

load();
bindReading();
