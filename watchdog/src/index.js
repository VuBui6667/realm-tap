// Relay watchdog: a Cloudflare Worker, on a different platform from the relay bots it watches.
//
// Every 10 minutes it compares each relay's tip on Gno.land with Bitcoin's tip on mempool.space.
// When a block has waited longer than STALE_MINUTES to be relayed, or the relay key runs low on
// GNOT, it opens a GitHub issue (GitHub emails the repo owner) and dispatches the relay workflow,
// which restarts the bots if their self-dispatch chain broke. When the relay catches up it closes
// the issue. GH_TOKEN is a fine-grained token for this repo only (Actions and Issues: read/write). It also serves the live status as a page (browsers), as JSON (/status.json) and as a badge for the README.

const RPC = "https://rpc.onyx.testnets.gno.land:443";
const NS = "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma";
const RELAYS = [
  { name: "testnet4", path: `gno.land/r/${NS}/testnet4/btcrelay/v2`, esplora: ["https://mempool.space/testnet4/api", "https://blockstream.info/testnet4/api"] },
  { name: "mainnet", path: `gno.land/r/${NS}/btcrelay/v2`, esplora: ["https://mempool.space/api", "https://blockstream.info/api"] },
];
const REPO = "VuBui6667/realm-tap";
const LOW_GNOT = 20;

async function abci(path, data) {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path, data: data ? btoa(data) : "" } };
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const r = (await res.json()).result?.response?.ResponseBase;
  if (!r || r.Error) throw new Error(`${path}: ${JSON.stringify(r?.Error ?? "no response")}`);
  return r.Data ? atob(r.Data) : "";
}

async function esploraOnce(base, path) {
  const res = await fetch(base + path, { headers: { "user-agent": "realm-tap-watchdog" }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${base}${path}: HTTP ${res.status}`);
  return res.text();
}

// From a Worker, mempool.space sometimes answers 522 or stalls; Blockstream serves the same API.
// Both are asked at once and the first answer wins, so one flaky server never raises a false alarm.
async function esplora(bases, path) {
  try {
    return await Promise.any(bases.map((base) => esploraOnce(base, path)));
  } catch (e) {
    throw e.errors?.[0] ?? e;
  }
}

async function relayStatus(relay, now) {
  const tip = Number((await abci("vm/qeval", `${relay.path}.Tip()`)).match(/\((\d+) uint64\)/)[1]);
  const bitcoinTip = Number(await esplora(relay.esplora, "/blocks/tip/height"));
  let waitingMinutes = 0;
  if (bitcoinTip > tip) {
    // How long the first block the relay lacks has been out. Testnet4 timestamps can run ahead of
    // the clock, so clamp at zero.
    const hash = await esplora(relay.esplora, `/block-height/${tip + 1}`);
    const block = JSON.parse(await esplora(relay.esplora, `/block/${hash}`));
    waitingMinutes = Math.max(0, Math.round((now - block.timestamp) / 60));
  }
  return { name: relay.name, path: relay.path, tip, bitcoinTip, behind: Math.max(0, bitcoinTip - tip), waitingMinutes };
}

async function check(env) {
  const now = Math.floor(Date.now() / 1000);
  const stale = Number(env.STALE_MINUTES || 45);
  const relays = await Promise.all(RELAYS.map((r) => relayStatus(r, now).catch((e) => ({ name: r.name, path: r.path, error: String(e.message || e) }))));
  let gnot = null;
  try {
    const m = (await abci(`bank/balances/${NS}`)).match(/(\d+)ugnot/);
    gnot = m ? Math.floor(Number(m[1]) / 1e6) : 0;
  } catch {}
  const problems = [];
  for (const r of relays) {
    if (r.error) problems.push(`${r.name} relay: cannot read (${r.error})`);
    else if (r.waitingMinutes >= stale) problems.push(`${r.name} relay is ${r.behind} block(s) behind; the oldest has waited ${r.waitingMinutes} min`);
  }
  if (gnot !== null && gnot < LOW_GNOT) problems.push(`relay key has ${gnot} GNOT left (below ${LOW_GNOT})`);
  return { checkedAt: new Date(now * 1000).toISOString(), ok: problems.length === 0, staleMinutes: stale, relays, relayKeyGnot: gnot, problems };
}

async function github(env, method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "realm-tap-watchdog", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// Stateless: an open issue whose title starts with TITLE is the alert, and a queued relay run
// means a restart is already on its way.
const TITLE = "Relay watchdog:";

async function scheduled(env) {
  const status = await check(env);
  if (!env.GH_TOKEN) return status;
  const open = (await github(env, "GET", "/issues?state=open&per_page=50")).filter((i) => i.title.startsWith(TITLE) && !i.pull_request);
  if (!status.ok) {
    const queued = await github(env, "GET", "/actions/workflows/relay.yml/runs?status=queued&per_page=1");
    if (queued.total_count === 0) await github(env, "POST", "/actions/workflows/relay.yml/dispatches", { ref: "main" });
    if (open.length === 0) {
      await github(env, "POST", "/issues", {
        title: `${TITLE} ${status.problems[0]}`,
        body: `The watchdog found:\n\n${status.problems.map((p) => `- ${p}`).join("\n")}\n\nIt dispatched the relay workflow. This issue closes itself when the relays catch up.\n\n\`\`\`json\n${JSON.stringify(status, null, 2)}\n\`\`\``,
      });
    }
  } else {
    for (const issue of open) {
      await github(env, "POST", `/issues/${issue.number}/comments`, { body: `Recovered at ${status.checkedAt}: ${status.relays.map((r) => `${r.name} at ${r.tip}`).join(", ")}.` });
      await github(env, "PATCH", `/issues/${issue.number}`, { state: "closed" });
    }
  }
  return status;
}

function badge(status) {
  const t4 = status.relays.find((r) => r.name === "testnet4");
  const label = "relay";
  const value = !t4 || t4.error ? "unreachable" : status.ok ? `live · testnet4 ${t4.tip.toLocaleString("en-US")}` : `stale · ${t4.behind} behind`;
  const color = !t4 || t4.error || !status.ok ? "#c0392b" : "#2e7d32";
  const w1 = 6 * label.length + 12, w2 = 6.4 * value.length + 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w1 + w2}" height="20" role="img" aria-label="${label}: ${value}"><title>${label}: ${value}</title><rect width="${w1}" height="20" fill="#555"/><rect x="${w1}" width="${w2}" height="20" fill="${color}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="6" y="14">${label}</text><text x="${w1 + 6}" y="14">${value}</text></g></svg>`;
}

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = (n) => Number(n).toLocaleString("en-US");

/** The status as a page a person can read: one row per relay, plus what the watchdog does about it. */
function page(status) {
  const rows = status.relays
    .map((r) => {
      const state = r.error ? ["unreachable", "bad"] : r.waitingMinutes >= status.staleMinutes ? ["stale", "bad"] : r.behind === 0 ? ["at Bitcoin's tip", "good"] : ["catching up", "warn"];
      const gnoweb = `https://onyx.testnets.gno.land/r/${r.path.replace(/^gno\.land\/r\//, "")}`;
      const mempool = r.name === "mainnet" ? "https://mempool.space" : "https://mempool.space/testnet4";
      return `<tr>
        <th scope="row">${esc(r.name)}<a href="${esc(gnoweb)}">${esc(r.path.replace(/^gno\.land\/r\/[^/]+\//, ""))}</a></th>
        <td>${r.error ? "—" : `<a href="${mempool}/block/${r.tip}">${num(r.tip)}</a>`}</td>
        <td>${r.error ? "—" : `<a href="${mempool}">${num(r.bitcoinTip)}</a>`}</td>
        <td>${r.error ? esc(r.error) : r.behind === 0 ? "0" : `${r.behind} · oldest waited ${r.waitingMinutes} min`}</td>
        <td><span class="pill ${state[1]}">${state[0]}</span></td>
      </tr>`;
    })
    .join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60"><title>Realm Tap relays · ${status.ok ? "live" : "attention"}</title>
<style>
  :root { --ink: #16181d; --muted: #5d6470; --rule: #dfe2e6; --good: #1d6b3f; --good-bg: #e4f2e9; --warn: #8a5a00; --warn-bg: #fbf0d9; --bad: #a32020; --bad-bg: #fbe5e5; color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: #fafafa; }
  main { max-width: 860px; margin: 0 auto; padding: 40px 20px 56px; display: flex; flex-direction: column; gap: 24px; }
  h1 { margin: 0; font-size: 26px; letter-spacing: -0.01em; text-wrap: balance; }
  p { margin: 0; color: var(--muted); max-width: 64ch; }
  .verdict { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .pill { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; white-space: nowrap; }
  .good { color: var(--good); background: var(--good-bg); } .warn { color: var(--warn); background: var(--warn-bg); } .bad { color: var(--bad); background: var(--bad-bg); }
  .scroll { overflow-x: auto; border: 1px solid var(--rule); border-radius: 10px; background: #fff; }
  table { border-collapse: collapse; width: 100%; min-width: 560px; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; padding: 12px 14px; border-bottom: 1px solid var(--rule); vertical-align: top; }
  tr:last-child > * { border-bottom: 0; }
  thead th { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); font-weight: 600; }
  tbody th a { display: block; font-weight: 400; font-size: 13px; color: var(--muted); }
  a { color: inherit; text-underline-offset: 3px; }
  ul { margin: 0; padding-left: 20px; color: var(--muted); display: flex; flex-direction: column; gap: 6px; }
  footer { font-size: 13px; color: var(--muted); display: flex; gap: 16px; flex-wrap: wrap; }
</style></head>
<body><main>
  <div class="verdict"><h1>Realm Tap relays</h1><span class="pill ${status.ok ? "good" : "bad"}">${status.ok ? "live" : "needs attention"}</span></div>
  <p>Bitcoin light clients on Gno.land's Onyx testnet. Each relay realm checks every header's proof-of-work itself; this page compares its tip with Bitcoin's, every minute.</p>
  <div class="scroll"><table>
    <thead><tr><th scope="col">Relay</th><th scope="col">Relay tip</th><th scope="col">Bitcoin tip</th><th scope="col">Behind</th><th scope="col">State</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  ${status.problems.length ? `<ul>${status.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
  <ul>
    <li>A relay bot on GitHub Actions sends new headers every 2 minutes; a standby bot with its own key takes over for any block that waits 30 minutes.</li>
    <li>A last-resort relay on Cloudflare submits a block that has waited 25 minutes; this watchdog dispatches the bots and opens a GitHub issue at ${status.staleMinutes} minutes.</li>
    <li>Relay key balance: ${status.relayKeyGnot === null ? "unknown" : `${num(status.relayKeyGnot)} GNOT`}.</li>
  </ul>
  <footer><span>Checked ${esc(status.checkedAt.replace("T", " ").slice(0, 19))} UTC</span><a href="/status.json">JSON</a><a href="https://github.com/${REPO}">Source</a><a href="https://realm-tap.pages.dev/#/replay">Watch a payment get proven</a></footer>
</main></body></html>`;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(scheduled(env));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cache = caches.default;
    const key = new Request(`${url.origin}/status-cache`);
    let status;
    const hit = await cache.match(key);
    if (hit) status = await hit.json();
    else {
      status = await check(env);
      ctx.waitUntil(cache.put(key, new Response(JSON.stringify(status), { headers: { "cache-control": "max-age=60" } })));
    }
    const cors = { "access-control-allow-origin": "*" };
    if (url.pathname === "/badge.svg") return new Response(badge(status), { headers: { ...cors, "content-type": "image/svg+xml", "cache-control": "no-cache, max-age=0" } });
    // Browsers get the page; scripts (and /status.json) get JSON, as before.
    if (url.pathname === "/" && (request.headers.get("accept") || "").includes("text/html")) {
      return new Response(page(status), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "max-age=60" } });
    }
    return new Response(JSON.stringify(status, null, 2), { headers: { ...cors, "content-type": "application/json", "cache-control": "max-age=60" } });
  },
};
