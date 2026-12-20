export const REPO = "PureAyGames/genki-lens";
const RAW = `https://raw.githubusercontent.com/${REPO}/main`;
export const DOWNLOAD_URL = `https://github.com/${REPO}/archive/refs/heads/main.zip`;
export const REPO_URL = `https://github.com/${REPO}`;

const newer = (a, b) => {
  const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

export async function pullRemote() {
  const out = { at: Date.now() };
  try {
    const r = await fetch(`${RAW}/remote/prompt.json?t=${Date.now()}`, { cache: "no-store" });
    if (r.ok) {
      const remotePrompt = await r.json();
      await chrome.storage.local.set({ remotePrompt });
      out.promptVersion = remotePrompt.version;
    }
  } catch (e) {
    out.error = e.message;
  }
  try {
    const r = await fetch(`${RAW}/manifest.json?t=${Date.now()}`, { cache: "no-store" });
    if (r.ok) {
      const m = await r.json();
      out.latest = m.version;
      out.updateAvailable = newer(m.version, chrome.runtime.getManifest().version);
    }
  } catch (e) {
    out.error = out.error || e.message;
  }
  await chrome.storage.local.set({ remoteStatus: out });
  return out;
}

export async function checkLocalFilesChanged() {
  try {
    const r = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
    const m = await r.json();
    if (m.version !== chrome.runtime.getManifest().version) chrome.runtime.reload();
  } catch {}
}
