// Relay watchdog: a Cloudflare Worker, on a different platform from the relay bots it watches.
//
// Every 10 minutes it compares each relay's tip on Gno.land with Bitcoin's tip on mempool.space (Bitcoin Cash's on haskoin.com).
// When a block has waited longer than STALE_MINUTES to be relayed, or the relay key runs low on
// GNOT, it opens a GitHub issue (GitHub emails the repo owner) and dispatches the relay workflow,
// which restarts the bots if their self-dispatch chain broke. When the relay catches up it closes
// the issue. GH_TOKEN is a fine-grained token for this repo only (Actions and Issues: read/write). It also serves the live status as a page (browsers), as JSON (/status.json) and as a badge for the README.

const NS = "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma";
// Gno.land mainnet first: it is what the web app shows by default. lowGnot: the relay key's alarm level.
const CHAINS = {
  mainnet: { label: "Gno.land mainnet", rpc: "https://rpc.gno.land:443", gnoweb: "https://gno.land", lowGnot: 5 },
  onyx: { label: "Onyx testnet", rpc: "https://rpc.onyx.testnets.gno.land:443", gnoweb: "https://onyx.testnets.gno.land", lowGnot: 20 },
};
const MAINNET = ["https://mempool.space/api", "https://blockstream.info/api"];
const TESTNET4 = ["https://mempool.space/testnet4/api", "https://blockstream.info/testnet4/api"];
const RELAYS = [
  { name: "testnet4 on mainnet", chain: "mainnet", bitcoin: "testnet4", path: `gno.land/r/${NS}/testnet4/btcrelay/v2`, esplora: TESTNET4 },
  { name: "testnet4 on Onyx", chain: "onyx", bitcoin: "testnet4", path: `gno.land/r/${NS}/testnet4/btcrelay/v2`, esplora: TESTNET4 },
  { name: "mainnet on Onyx", chain: "onyx", bitcoin: "mainnet", path: `gno.land/r/${NS}/btcrelay/v2`, esplora: MAINNET },
  // Relayed about every 22 minutes to save GNOT, so it may be behind for longer before that is a problem.
  { name: "Bitcoin (BTC) on mainnet", chain: "mainnet", bitcoin: "mainnet", path: `gno.land/r/${NS}/bitcoin/btcrelay`, esplora: MAINNET, stale: 120 },
  { name: "Bitcoin Cash on Onyx", chain: "onyx", bitcoin: "bitcoin-cash", path: `gno.land/r/${NS}/bchrelay`, haskoin: "https://api.haskoin.com/bch" },
];
const REPO = "VuBui6667/realm-tap";

// A Worker may hold six connections at once, and a seventh fetch waits in line with its timeout already
// running: that made a healthy relay look unreachable. So at most `max` run, and the clock starts with the fetch.
function connections(max = 6) {
  let free = max;
  const waiting = [];
  return async function get(url, ms, init = {}) {
    if (free > 0) free--;
    else await new Promise((go) => waiting.push(go));
    try {
      const timeout = AbortSignal.timeout(ms);
      const res = await fetch(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
      return { ok: res.ok, status: res.status, text: await res.text() };
    } catch (e) {
      if (e.name !== "TimeoutError") throw e;
      throw new Error(`${new URL(url).host} did not answer in ${ms / 1000} seconds`);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

// One slow answer is not an outage: ask again before saying so.
async function twice(ask) {
  try {
    return await ask();
  } catch {
    return ask();
  }
}

async function abci(get, chain, path, data) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path, data: data ? btoa(data) : "" } });
  return twice(async () => {
    // A Gno RPC that stops answering must not hang the page: give up after 6 seconds.
    const res = await get(CHAINS[chain].rpc, 6000, { method: "POST", headers: { "content-type": "application/json" }, body });
    const r = JSON.parse(res.text).result?.response?.ResponseBase;
    if (!r || r.Error) throw new Error(`${path}: ${JSON.stringify(r?.Error ?? "no response")}`);
    return r.Data ? atob(r.Data) : "";
  });
}

async function explorer(get, base, path, signal) {
  const res = await get(base + path, 4000, { headers: { "user-agent": "realm-tap-watchdog" }, signal });
  if (!res.ok) throw new Error(`${base}${path}: HTTP ${res.status}`);
  return res.text;
}

// From a Worker, mempool.space stalls about half the time; Blockstream serves the same API.
// Both are asked at once and the first answer wins. When both stall, they get a second try.
async function esplora(get, bases, path) {
  return twice(async () => {
    const done = new AbortController();
    try {
      return await Promise.any(bases.map((base) => explorer(get, base, path, done.signal)));
    } catch (e) {
      throw e.errors ? new Error(e.errors.map((x) => x.message).join("; ")) : e;
    } finally {
      done.abort(); // frees the slower one's connection
    }
  });
}

// Gno.land mainnet parks a new package until a GPAS approver enables it ("inert").
async function packageStatus(get, chain, path) {
  try {
    return JSON.parse(await abci(get, chain, "vm/qpkgmeta_json", path)).status ?? null;
  } catch {
    return null;
  }
}

// The chain's tip, and when a given block was mined. No Esplora serves Bitcoin Cash; Haskoin's API does.
async function chainTip(get, relay) {
  if (relay.haskoin) return JSON.parse(await twice(() => explorer(get, relay.haskoin, "/block/best?notx=true"))).height;
  return Number(await esplora(get, relay.esplora, "/blocks/tip/height"));
}

async function minedAt(get, relay, height) {
  if (relay.haskoin) return JSON.parse(await twice(() => explorer(get, relay.haskoin, `/block/height/${height}?notx=true`))).find((b) => b.mainchain).time;
  const hash = await esplora(get, relay.esplora, `/block-height/${height}`);
  return JSON.parse(await esplora(get, relay.esplora, `/block/${hash}`)).timestamp;
}

async function relayStatus(get, relay, now, tips) {
  const base = { name: relay.name, chain: relay.chain, bitcoin: relay.bitcoin, path: relay.path, ...(relay.stale && { staleMinutes: relay.stale }) };
  let tip;
  try {
    tip = Number((await abci(get, relay.chain, "vm/qeval", `${relay.path}.Tip()`)).match(/\((\d+) uint64\)/)[1]);
  } catch (e) {
    if ((await packageStatus(get, relay.chain, relay.path)) === "inert") return { ...base, pending: true };
    throw e;
  }
  // Two relays can follow the same chain: its tip is asked once.
  if (!tips.has(relay.bitcoin)) tips.set(relay.bitcoin, chainTip(get, relay));
  const bitcoinTip = await tips.get(relay.bitcoin);
  let waitingMinutes = 0;
  if (bitcoinTip > tip) {
    // How long the first block the relay lacks has been out. Testnet4 timestamps can run ahead of
    // the clock, so clamp at zero.
    waitingMinutes = Math.max(0, Math.round((now - (await minedAt(get, relay, tip + 1))) / 60));
  }
  return { ...base, tip, bitcoinTip, behind: Math.max(0, bitcoinTip - tip), waitingMinutes };
}

const isStale = (r, minutes) => !r.error && !r.pending && r.waitingMinutes >= (r.staleMinutes ?? minutes);

async function check(env) {
  const now = Math.floor(Date.now() / 1000);
  const stale = Number(env.STALE_MINUTES || 45);
  const get = connections();
  const tips = new Map();
  const relays = await Promise.all(
    RELAYS.map((r) => relayStatus(get, r, now, tips).catch((e) => ({ name: r.name, chain: r.chain, bitcoin: r.bitcoin, path: r.path, error: String(e.message || e) }))),
  );
  const relayKeyGnot = {};
  await Promise.all(
    Object.keys(CHAINS).map(async (chain) => {
      try {
        const m = (await abci(get, chain, `bank/balances/${NS}`)).match(/(\d+)ugnot/);
        relayKeyGnot[chain] = m ? Math.floor(Number(m[1]) / 1e6) : 0;
      } catch {
        relayKeyGnot[chain] = null;
      }
    }),
  );
  const problems = [];
  for (const r of relays) {
    if (r.pending) continue; // waiting for approval is not an outage
    if (r.error) problems.push(`${r.name} relay: cannot read (${r.error})`);
    else if (isStale(r, stale)) problems.push(`${r.name} relay is ${r.behind} block(s) behind; the oldest has waited ${r.waitingMinutes} min`);
  }
  for (const [chain, gnot] of Object.entries(relayKeyGnot)) {
    if (gnot !== null && gnot < CHAINS[chain].lowGnot) problems.push(`relay key has ${gnot} GNOT left on ${CHAINS[chain].label} (below ${CHAINS[chain].lowGnot})`);
  }
  return { checkedAt: new Date(now * 1000).toISOString(), ok: problems.length === 0, staleMinutes: stale, relays, relayKeyGnot, problems };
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
      await github(env, "POST", `/issues/${issue.number}/comments`, { body: `Recovered at ${status.checkedAt}: ${status.relays.filter((r) => r.tip).map((r) => `${r.name} at ${r.tip}`).join(", ")}.` });
      await github(env, "PATCH", `/issues/${issue.number}`, { state: "closed" });
    }
  }
  return status;
}

function badge(status) {
  const t4 = status.relays.find((r) => r.bitcoin === "testnet4" && r.tip) ?? status.relays.find((r) => r.bitcoin === "testnet4");
  const label = "relay";
  // Only a relay that is late is stale. One that could not be read this minute says nothing about the others.
  const late = status.relays.find((r) => isStale(r, status.staleMinutes));
  const unread = !t4?.tip;
  const value = late ? `stale · ${late.behind} behind` : unread ? "unreachable" : `live · testnet4 ${t4.tip.toLocaleString("en-US")}`;
  const color = late || unread ? "#c0392b" : "#2e7d32";
  const w1 = 6 * label.length + 12, w2 = 6.4 * value.length + 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w1 + w2}" height="20" role="img" aria-label="${label}: ${value}"><title>${label}: ${value}</title><rect width="${w1}" height="20" fill="#555"/><rect x="${w1}" width="${w2}" height="20" fill="${color}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="6" y="14">${label}</text><text x="${w1 + 6}" y="14">${value}</text></g></svg>`;
}

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = (n) => Number(n).toLocaleString("en-US");

/** The status as a page a person can read: one row per relay, plus what the watchdog does about it. */
function page(status) {
  const rows = status.relays
    .map((r) => {
      const state = r.pending ? ["awaiting GPAS approval", "warn"] : r.error ? ["unreachable", "bad"] : isStale(r, status.staleMinutes) ? ["stale", "bad"] : r.behind === 0 ? ["at the tip", "good"] : ["catching up", "warn"];
      const gnoweb = `${CHAINS[r.chain].gnoweb}/r/${r.path.replace(/^gno\.land\/r\//, "")}`;
      const explorer = { mainnet: "https://mempool.space", "bitcoin-cash": "https://blockchair.com/bitcoin-cash" }[r.bitcoin] ?? "https://mempool.space/testnet4";
      const missing = r.error || r.pending;
      return `<tr>
        <th scope="row">${esc(r.name)}<a href="${esc(gnoweb)}">${esc(r.path.replace(/^gno\.land\/r\/[^/]+\//, ""))}</a></th>
        <td>${missing ? "—" : `<a href="${explorer}/block/${r.tip}">${num(r.tip)}</a>`}</td>
        <td>${missing ? "—" : `<a href="${explorer}">${num(r.bitcoinTip)}</a>`}</td>
        <td>${r.pending ? "deployed; Gno.land enables it after review" : r.error ? esc(r.error) : r.behind === 0 ? "0" : `${r.behind} · oldest waited ${r.waitingMinutes} min`}</td>
        <td><span class="pill ${state[1]}">${state[0]}</span></td>
      </tr>`;
    })
    .join("");
  const unreadOnly = !status.ok && status.problems.length === status.relays.filter((r) => r.error).length;
  const verdict = status.ok ? ["live", "good"] : unreadOnly ? ["could not read every relay just now", "warn"] : ["needs attention", "bad"];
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
  <div class="verdict"><h1>Realm Tap relays</h1><span class="pill ${verdict[1]}">${verdict[0]}</span></div>
  <p>Light clients of Bitcoin, and of Bitcoin Cash, on Gno.land mainnet and the Onyx testnet. Each relay realm checks every header's proof-of-work itself; this page compares its tip with the chain's, every minute.</p>
  <div class="scroll"><table>
    <thead><tr><th scope="col">Relay</th><th scope="col">Relay tip</th><th scope="col">Chain tip</th><th scope="col">Behind</th><th scope="col">State</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  ${status.problems.length ? `<ul>${status.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
  <ul>
    <li>A relay bot on GitHub Actions sends new headers about every 2 minutes (every 10 for Bitcoin Cash and for testnet4 on Gno.land mainnet, every 22 for BTC there); on Onyx a standby bot with its own key takes over for any Bitcoin block that waits 30 minutes.</li>
    <li>A last-resort relay on Cloudflare submits a testnet4 block to Onyx when it has waited 25 minutes; this watchdog dispatches the bots and opens a GitHub issue at ${status.staleMinutes} minutes.</li>
    <li>Relay key balance: ${Object.entries(status.relayKeyGnot).map(([c, g]) => `${CHAINS[c].label} ${g === null ? "unknown" : `${num(g)} GNOT`}`).join(" · ")}.</li>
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
      ctx.waitUntil(cache.put(key, new Response(JSON.stringify(status), { headers: { "cache-control": `max-age=${status.ok ? 60 : 15}` } })));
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
