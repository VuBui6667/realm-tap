// Orange Tap web client: reads the btcswap/btcrelay realms over the Gno RPC,
// watches Bitcoin payments on mempool.space, and signs calls with Adena.
// Override any setting with URL parameters, e.g. ?rpc=http://127.0.0.1:26657&chain=dev&ns=g1...
"use strict";

const params = new URLSearchParams(location.search);
const NS = params.get("ns") || "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma";
const CFG = {
  rpc: params.get("rpc") || "https://rpc.onyx.testnets.gno.land:443",
  chainId: params.get("chain") || "onyx-1",
  swap: params.get("swap") || `gno.land/r/${NS}/testnet4/btcswap/v2`,
  relay: params.get("relay") || `gno.land/r/${NS}/testnet4/btcrelay/v2`,
};
const ESPLORA = {
  "bitcoin-testnet4": "https://mempool.space/testnet4/api",
  "bitcoin-mainnet": "https://mempool.space/api",
};
const EXPLORER = {
  "bitcoin-testnet4": "https://mempool.space/testnet4",
  "bitcoin-mainnet": "https://mempool.space",
};

const state = { config: null, relay: null, orders: [], selected: null, account: null, payment: null, busy: false };
const $ = (id) => document.getElementById(id);

// ---------- Gno RPC ----------

async function qevalRaw(pkg, expr) {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query",
    params: { path: "vm/qeval", data: btoa(`${pkg}.${expr}`) } };
  const r = await fetch(CFG.rpc, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const res = (await r.json()).result?.response?.ResponseBase;
  if (!res || res.Error) throw new Error(`query ${expr} failed`);
  return new TextDecoder().decode(Uint8Array.from(atob(res.Data), (c) => c.charCodeAt(0)));
}

async function qeval(pkg, expr) {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query",
    params: { path: "vm/qeval", data: btoa(`${pkg}.${expr}`) } };
  const r = await fetch(CFG.rpc, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  const res = j.result && j.result.response && j.result.response.ResponseBase;
  if (!res || res.Error) throw new Error(`query ${expr} failed`);
  const text = new TextDecoder().decode(Uint8Array.from(atob(res.Data), (c) => c.charCodeAt(0)));
  const m = text.match(/^\("([\s\S]*)" string\)\s*$/);
  if (!m) throw new Error(`unexpected reply to ${expr}`);
  return JSON.parse(JSON.parse(`"${m[1]}"`)); // Gno quotes the string; the content is JSON
}

// ---------- Bitcoin (Esplora) ----------

const esplora = () => ESPLORA[state.config?.network] || ESPLORA["bitcoin-testnet4"];
async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

// Same rule as the realm and the bot: confirmed, inside the window, exact amount.
async function findPayment(order) {
  const res = order.reservation;
  const txs = await getJSON(`${esplora()}/address/${order.btc_address}/txs`);
  let pending = null;
  for (const tx of txs) {
    const paid = tx.vout.filter((o) => o.scriptpubkey_address === order.btc_address).reduce((s, o) => s + o.value, 0);
    if (paid !== res.sats) continue;
    if (!tx.status.confirmed) { pending = { txid: tx.txid, height: null }; continue; }
    const h = tx.status.block_height;
    if (h > res.after && h <= res.deadline) return { txid: tx.txid, height: h, hash: tx.status.block_hash };
  }
  return pending;
}

// ---------- Adena (https://docs.adena.app/integrations) ----------
// Adena methods resolve to { code, status: "success" | "failure", type, message, data }
// rather than throwing, so every result is checked.

const ok = (r) => r && (r.status === "success" || r.type === "ALREADY_CONNECTED");

async function connect() {
  if (!window.adena) { showMsg("err", "Adena wallet not found. Install it from adena.app, then reload."); return; }
  const est = await window.adena.AddEstablish("Orange Tap");
  if (!ok(est)) { showMsg("err", `Adena did not connect: ${est?.message || "rejected"}`); return; }
  // Make sure Adena knows the chain; DoContract's networkInfo then switches to it per request.
  const sw = await window.adena.SwitchNetwork(CFG.chainId);
  if (!ok(sw)) {
    const add = await window.adena.AddNetwork({ chainId: CFG.chainId, chainName: "Gno.land Onyx", rpcUrl: CFG.rpc });
    if (ok(add)) await window.adena.SwitchNetwork(CFG.chainId);
  }
  const acc = await window.adena.GetAccount();
  if (!ok(acc) || !acc.data?.address) { showMsg("err", "Adena did not share an account."); return; }
  state.account = acc.data.address;
  $("acct").textContent = short(state.account, 8);
  $("connect").textContent = "Connected";
  render();
}

async function call(func, args, sendUgnot) {
  if (!state.account) { await connect(); if (!state.account) return null; }
  state.busy = true; render();
  try {
    // Adena estimates gas itself; networkInfo makes it run on this chain.
    const res = await window.adena.DoContract({
      messages: [{ type: "/vm.m_call", value: {
        caller: state.account, send: sendUgnot ? `${sendUgnot}ugnot` : "",
        pkg_path: CFG.swap, func, args: args.map(String) } }],
      networkInfo: { chainId: CFG.chainId, rpcUrl: CFG.rpc },
    }, { isVisibleResult: false });
    if (!ok(res)) throw new Error(res?.message || "transaction failed");
    showMsg("ok", `${func} sent.`);
    await refresh();
    return res;
  } catch (e) {
    showMsg("err", `${func} failed: ${e.message || e}`);
    return null;
  } finally { state.busy = false; render(); }
}

// ---------- data ----------

async function refresh() {
  try {
    [state.config, state.relay, state.orders] = await Promise.all([
      qeval(CFG.swap, "ConfigJSON()"), qeval(CFG.relay, "Status()"), qeval(CFG.swap, 'OrdersJSON("", 100)')]);
  } catch (e) { showMsg("err", `Cannot read the realms: ${e.message}`); return; }
  const sel = state.selected && state.orders.find((o) => o.id === state.selected.id);
  state.selected = sel || state.selected;
  state.payment = null;
  if (state.selected && state.selected.status === "reserved") {
    try {
      state.payment = await findPayment(state.selected);
      // Ask the relay: on testnet4 it counts confirmations by work, not by blocks.
      if (state.payment && state.payment.height) {
        const t = await qevalRaw(CFG.relay, `Confirmations(${state.payment.height},"${state.payment.hash}")`);
        state.payment.confs = Number((t.match(/\((\d+) uint64\)/) || [0, 0])[1]);
      }
    } catch (_) { state.payment = null; }
  }
  render();
}

// ---------- rendering ----------

const gnot = (u) => (u / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 });
const sats = (s) => Number(s).toLocaleString();
const short = (s, n = 6) => (s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
let msgTimer;
function showMsg(kind, text) {
  state.msg = { kind, text };
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { state.msg = null; render(); }, 9000);
  render();
}

function render() {
  const c = state.config, r = state.relay;
  $("paths").textContent = `${CFG.swap} · ${CFG.relay}`;
  if (r) {
    $("relay-tip").textContent = r.tip.toLocaleString();
    const age = Math.max(0, Math.round(Date.now() / 1000 - r.time));
    $("relay-age").textContent = age < 3600 ? `${Math.round(age / 60)} min ago` : `${(age / 3600).toFixed(1)} h ago`;
    $("relay-dot").classList.toggle("stale", age > 3 * 3600);
    $("net-label").textContent = `${r.network.replace("bitcoin-", "bitcoin ")} · Gno.land ${CFG.chainId}`;
  }
  if (c) $("conf-need").textContent = c.min_confirmations;
  renderBook();
  renderPanel();
}

function renderBook() {
  const tb = $("orders");
  tb.replaceChildren();
  if (!state.orders.length) {
    tb.append(el("tr", {}, el("td", { colspan: 5, class: "empty" }, "No orders yet. Create the first one.")));
    return;
  }
  for (const o of state.orders) {
    const tr = el("tr", { class: `row${state.selected && state.selected.id === o.id ? " sel" : ""}`, tabindex: 0,
      onclick: () => select(o), onkeydown: (e) => { if (e.key === "Enter") select(o); } },
      el("td", { class: "mono" }, `#${o.id}`),
      el("td", { class: "num" }, gnot(o.ugnot)),
      el("td", { class: "num" }, sats(o.price_sats)),
      el("td", { class: "num" }, sats(Math.round(o.price_sats / (o.ugnot / 1e6)))),
      el("td", {}, el("span", { class: `pill ${o.status}` }, o.status)));
    tb.append(tr);
  }
}

function select(o) { state.selected = o; state.payment = null; render(); refresh(); }

function renderPanel() {
  const p = $("panel");
  p.replaceChildren();
  if (state.msg) p.append(el("p", { class: `msg ${state.msg.kind}` }, state.msg.text));
  const o = state.selected;
  if (!o) { p.append(...createForm()); return; }
  p.append(el("h3", {}, `Order #${o.id}`, el("span", { class: `pill ${o.status}` }, o.status)));
  p.append(el("dl", {},
    el("dt", {}, "Selling"), el("dd", {}, `${gnot(o.ugnot)} GNOT`),
    el("dt", {}, "Price"), el("dd", { class: "mono" }, `${sats(o.price_sats)} sats`),
    el("dt", {}, "Seller"), el("dd", { class: "mono" }, short(o.seller, 10)),
    el("dt", {}, "Pays to"), el("dd", { class: "mono" }, o.btc_address)));
  const mine = state.account && state.account === o.seller;
  if (o.status === "open") {
    p.append(el("p", { class: "note" }, `Reserve it with a ${gnot(o.deposit_ugnot)} GNOT deposit, returned when you claim. ` +
      `You then have ${state.config?.pay_window ?? 12} Bitcoin blocks to get the payment mined.`));
    p.append(el("div", { class: "actions" },
      mine ? el("button", { type: "button", disabled: state.busy ? "" : null, onclick: () => call("CancelOrder", [o.id], 0) }, "Cancel order")
        : el("button", { class: "primary", type: "button", onclick: () => call("Reserve", [o.id], o.deposit_ugnot) }, `Reserve · ${gnot(o.deposit_ugnot)} GNOT deposit`),
      el("button", { type: "button", onclick: () => { state.selected = null; render(); } }, "New order")));
  } else if (o.status === "reserved") {
    p.append(...reservedView(o));
  } else if (o.status === "filled") {
    const url = `${EXPLORER[state.config?.network] || EXPLORER["bitcoin-testnet4"]}/tx/${o.filled_tx}`;
    p.append(el("p", { class: "note" }, "Settled by Bitcoin transaction ", el("a", { class: "mono", href: url, target: "_blank", rel: "noopener" }, short(o.filled_tx, 10)), "."));
  }
  if (o.status !== "open") p.append(el("div", { class: "actions" }, el("button", { type: "button", onclick: () => { state.selected = null; render(); } }, "New order")));
}

function reservedView(o) {
  const r = o.reservation, c = state.config, tip = state.relay?.tip ?? c?.relay_tip ?? 0;
  const btc = (r.sats / 1e8).toFixed(8);
  const uri = `bitcoin:${o.btc_address}?amount=${btc}`;
  const qr = el("div", { id: "qr", "aria-label": "Payment QR code" });
  const out = [el("p", { class: "note" }, `Reserved by `, el("span", { class: "mono" }, short(r.buyer, 10)),
      `. Pay in a block from ${(r.after + 1).toLocaleString()} to ${r.deadline.toLocaleString()} (relay tip ${tip.toLocaleString()}).`),
    el("div", { class: "pay" }, qr, el("div", {},
      el("div", { class: "muted" }, "Pay exactly"),
      el("div", { class: "amount" }, `${sats(r.sats)} sats`),
      el("div", { class: "mono" }, o.btc_address),
      el("div", { class: "note" }, "Any wallet works. The amount is unique to this reservation; a different amount cannot settle it.")))];
  queueMicrotask(() => {
    if (window.QRCode && qr.isConnected) new QRCode(qr, { text: uri, width: 132, height: 132, correctLevel: QRCode.CorrectLevel.M });
  });

  const need = c?.min_confirmations ?? 6;
  const pay = state.payment;
  const confs = pay && pay.height ? (pay.confs ?? 0) : 0;
  const boxes = el("div", { class: "blocks", role: "img", "aria-label": `${Math.min(confs, need)} of ${need} confirmations` });
  for (let i = 0; i < need; i++) boxes.append(el("i", { class: i < confs ? "on" : "" }));
  const status = !pay ? "Waiting for the payment on Bitcoin…"
    : !pay.height ? `Payment ${short(pay.txid, 8)} seen in the mempool, not mined yet.`
    : confs < need ? `Payment mined in block ${pay.height.toLocaleString()}: ${confs} of ${need} confirmations, as the relay counts them` +
      (c?.network === "bitcoin-testnet4" ? " (by work: testnet4's free min-difficulty blocks don't count)." : ".")
    : `Payment has ${confs} confirmations. Claim releases the GNOT to the buyer (the relay bot also does this automatically).`;
  out.push(el("div", { class: "confs" }, boxes, el("p", { class: "note" }, status)));

  const actions = el("div", { class: "actions" });
  if (pay && pay.height && confs >= need) {
    actions.append(el("button", { class: "primary", type: "button", disabled: state.busy ? "" : null, onclick: () => claim(o, pay) }, "Claim GNOT for the buyer"));
  }
  if (tip >= r.deadline + need + (c?.claim_grace ?? 12)) {
    actions.append(el("button", { type: "button", onclick: () => call("Expire", [o.id], 0) }, "Expire reservation"));
  }
  actions.append(el("button", { type: "button", onclick: refresh }, "Refresh"));
  out.push(actions);
  return out;
}

async function claim(o, pay) {
  const raw = await (await fetch(`${esplora()}/tx/${pay.txid}/hex`)).text();
  const proof = await getJSON(`${esplora()}/tx/${pay.txid}/merkle-proof`);
  await call("Claim", [o.id, raw.trim(), pay.height, proof.merkle.join(""), proof.pos], 0);
}

function createForm() {
  const c = state.config;
  const prefix = c && c.network === "bitcoin-mainnet" ? "bc1" : "tb1";
  const form = el("form", { onsubmit: async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const ugnot = Math.round(Number(f.get("gnot")) * 1e6);
      const price = Math.round(Number(f.get("sats")));
      const addr = String(f.get("addr")).trim();
      if (!(ugnot > 0) || !(price > 0) || !addr) { showMsg("err", "Fill in all three fields."); return; }
      await call("CreateOrder", [price, addr], ugnot);
    } },
    el("label", {}, "GNOT to sell", el("input", { name: "gnot", type: "number", min: "1", step: "0.000001", value: "5", required: "" }),
      el("span", { class: "hint" }, `Locked in the realm until sold or cancelled. ${c ? `${gnot(c.min_order_ugnot)}–${gnot(c.max_order_ugnot)} GNOT.` : ""}`)),
    el("label", {}, "Price in sats", el("input", { name: "sats", type: "number", min: String(c?.min_price_sats ?? 1000), step: "1", value: "5000", required: "" })),
    el("label", {}, "Your Bitcoin address", el("input", { name: "addr", type: "text", placeholder: `${prefix}q…`, autocomplete: "off", spellcheck: "false", required: "" }),
      el("span", { class: "hint" }, "A fresh native segwit or taproot address you control. Each address can serve only one order.")),
    el("div", { class: "actions" }, el("button", { class: "primary", type: "submit", disabled: state.busy ? "" : null }, "Lock GNOT and create order")));
  return [el("h3", {}, "Sell GNOT for bitcoin"),
    el("p", { class: "note" }, "Buyers pay your Bitcoin address directly. The realm releases your GNOT to them only after it has verified the payment against Bitcoin headers."),
    form];
}

$("connect").addEventListener("click", connect);
render();
refresh();
setInterval(refresh, 30_000);
