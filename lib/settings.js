export const DEFAULTS = {
  enabled: true,
  provider: "deepseek",
  deepseekKey: "",
  deepseekModel: "deepseek-flash",
  deepseekBase: "https://api.deepseek.com",
  deepseekThinking: "off",
  apiKey: "",
  model: "gemini-3.5-flash",
  apiBase: "https://generativelanguage.googleapis.com/v1beta",
  maxLesson: 18,
  kanjiLesson: 6,
  minKeep: 55,
  newRate: 0.3,
  mixEveryday: true,
  script: "learned-furigana",
  names: "english",
  replaceSfx: false,
  vocabReading: true,
  vocabExtras: false,
  siteMode: "blocklist",
  blockedSites: [],
  allowedSites: [],
  floatingButton: true,
  preloadScreens: 40,
  maxConcurrent: 12,
  textScale: 1,
};

export function providerConfig(s) {
  return s.provider === "gemini"
    ? { name: "Gemini", apiKey: s.apiKey, model: s.model, apiBase: s.apiBase }
    : { name: "DeepSeek", apiKey: s.deepseekKey, model: s.deepseekModel, apiBase: s.deepseekBase, thinking: s.deepseekThinking };
}

export async function getSettings() {
  const s = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...s };
}

export function siteActive(s, host) {
  if (!s.enabled || !host) return false;
  return s.siteMode === "blocklist" ? !s.blockedSites.includes(host) : s.allowedSites.includes(host);
}

export async function setSiteActive(host, on) {
  const s = await getSettings();
  const without = (arr) => arr.filter((h) => h !== host);
  if (s.siteMode === "blocklist") {
    await chrome.storage.local.set({ blockedSites: on ? without(s.blockedSites) : [...without(s.blockedSites), host] });
  } else {
    await chrome.storage.local.set({ allowedSites: on ? [...without(s.allowedSites), host] : without(s.allowedSites) });
  }
}
