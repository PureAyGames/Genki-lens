const API = "https://api.github.com";

function issueBody(r) {
  const words = (r.words || []).map((w) => `| ${w.t} | ${w.cls || ""} | ${w.seg?.b || ""} | ${w.seg?.L ?? ""} |`).join("\n");
  return [
    `**Reasons:** ${r.reason}`,
    r.note ? `**Note:** ${r.note}` : "",
    `**English:** ${r.region?.en || ""}`,
    `**Shown:** ${r.shown || ""}`,
    `**Page:** ${r.page}`,
    `**Image:** ${r.src}`,
    `**Box:** ${JSON.stringify({ x: r.region?.x, y: r.region?.y, w: r.region?.w, h: r.region?.h, size: r.size })}`,
    `**Version:** ${r.version} · prompt v${r.prompt} · ${r.time}`,
    words ? `\n| word | class | base | L |\n|---|---|---|---|\n${words}` : "",
    "\n<details><summary>Raw</summary>\n\n```json\n" + JSON.stringify(r, null, 1).slice(0, 50000) + "\n```\n</details>",
  ].filter(Boolean).join("\n");
}

async function postIssue(r, token, repo, api = API) {
  const title = `[${r.reason}] ${(r.region?.en || r.note || "bubble").slice(0, 70)}`;
  const res = await fetch(`${api}/repos/${repo}/issues`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
    body: JSON.stringify({ title, body: issueBody(r), labels: ["flag", ...String(r.reason).split(",")] }),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).number;
}

export async function syncFlags() {
  const { reports = [], flagToken = "", flagRepo = "", flagApi } = await chrome.storage.local.get(["reports", "flagToken", "flagRepo", "flagApi"]);
  if (!flagToken || !flagRepo) return { sent: 0, pending: reports.filter((r) => !r.issue).length, error: null };
  let sent = 0, error = null;
  for (const r of reports) {
    if (r.issue) continue;
    try { r.issue = await postIssue(r, flagToken, flagRepo, flagApi || API); sent++; }
    catch (e) { error = String(e.message || e); break; }
  }
  if (sent) await chrome.storage.local.set({ reports });
  await chrome.storage.local.set({ flagSync: { time: Date.now(), error, pending: reports.filter((r) => !r.issue).length } });
  return { sent, pending: reports.filter((r) => !r.issue).length, error };
}
