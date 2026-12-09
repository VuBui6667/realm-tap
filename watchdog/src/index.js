// Relay watchdog: a Cloudflare Worker, on a different platform from the relay bots it watches.
//
// Every 10 minutes it compares each relay's tip on Gno.land with Bitcoin's tip on mempool.space.
// When a block has waited longer than STALE_MINUTES to be relayed, or the relay key runs low on
// GNOT, it opens a GitHub issue (GitHub emails the repo owner) and dispatches the relay workflow,
// which restarts the bots if their self-dispatch chain broke. When the relay catches up it closes
// the issue. GH_TOKEN is a fine-grained token for this repo only (Actions and Issues: read/write). It also serves the live status as JSON and as a badge for the README.

const RPC = "https://rpc.onyx.testnets.gno.land:443";
const NS = "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma";
const RELAYS = [
  { name: "testnet4", path: `gno.land/r/${NS}/testnet4/btcrelay/v2`, esplora: "https://mempool.space/testnet4/api" },
  { name: "mainnet", path: `gno.land/r/${NS}/btcrelay/v2`, esplora: "https://mempool.space/api" },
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

async function esplora(base, path) {
  const res = await fetch(base + path, { headers: { "user-agent": "realm-tap-watchdog" } });
  if (!res.ok) throw new Error(`${base}${path}: HTTP ${res.status}`);
  return res.text();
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
    return new Response(JSON.stringify(status, null, 2), { headers: { ...cors, "content-type": "application/json", "cache-control": "max-age=60" } });
  },
};
