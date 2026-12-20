export const DEV = { on: false, cfg: {} };

async function readExt(path) {
  try {
    const r = await fetch(chrome.runtime.getURL(path), { cache: "no-store" });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

export async function initDev() {
  const txt = await readExt("dev.json");
  if (!txt) return DEV;
  DEV.on = true;
  DEV.cfg = JSON.parse(txt);
  DEV.build = ((await readExt("dev-version.txt")) || "").trim();
  const key = (await readExt("deepseek-key.txt"))?.trim();
  const cur = await chrome.storage.local.get(["deepseekKey", "devReloadPending"]);
  if (key && cur.deepseekKey !== key) await chrome.storage.local.set({ deepseekKey: key });
  if (DEV.cfg.settings) await chrome.storage.local.set(DEV.cfg.settings);
  const { devVersion } = await chrome.storage.session.get("devVersion");
  if (devVersion == null) await chrome.storage.session.set({ devVersion: await readExt("dev-version.txt") });
  if (cur.devReloadPending) {
    await chrome.storage.local.remove("devReloadPending");
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) if (t.url && DEV.cfg.reloadMatch && t.url.includes(DEV.cfg.reloadMatch)) chrome.tabs.reload(t.id);
  }
  return DEV;
}

export async function devTick() {
  if (!DEV.on) return;
  const v = await readExt("dev-version.txt");
  const { devVersion } = await chrome.storage.session.get("devVersion");
  if (v !== null && v !== devVersion) {
    await chrome.storage.local.set({ devReloadPending: true });
    chrome.runtime.reload();
  }
}

export async function devLog(name, obj) {
  if (!DEV.on || !DEV.cfg.logDir || !chrome.downloads) return;
  const json = JSON.stringify(obj, null, 1);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  try {
    await chrome.downloads.download({ url: "data:application/json;base64," + b64, filename: `${DEV.cfg.logDir}/${name}.json`, conflictAction: "overwrite", saveAs: false });
  } catch (e) {
    console.warn("devLog failed", e);
  }
}
