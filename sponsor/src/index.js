// "Mint a gnome, we pay the test sats": lets anyone watch a real Bitcoin payment get proven on
// Gno.land without a wallet or testnet coins.
//
// POST /mint  — one of a few sponsor accounts on Onyx calls btcgnomes.Mint, then this Worker pays
//               the invoice's exact amount from its testnet4 hot wallet. Returns the invoice and txid.
// GET  /mint/<invoice> — where that mint stands: Bitcoin tx, block, relay tip, invoice, gnome.
// GET  /       — the sponsor's limits and what it has left.
//
// Everything after the payment is the normal path: the relay bot submits the block's header,
// btcpay checks the Merkle proof against it, and btcgnomes mints. This Worker proves nothing.
// Test coins only. Limits: one mint per visitor per day, DAILY_CAP mints a day in all.
import { GnoWallet, GnoJSONRPCProvider } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import * as btc from "@scure/btc-signer";
import { hex } from "@scure/base";
import { secp256k1 } from "@noble/curves/secp256k1.js";

const RPC = "https://rpc.onyx.testnets.gno.land:443";
const NS = "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma";
const GNOMES = `gno.land/r/${NS}/testnet4/btcgnomes/v4`;
const BTCPAY = `gno.land/r/${NS}/testnet4/btcpay/v4`;
const RELAY = `gno.land/r/${NS}/testnet4/btcrelay/v2`;
const ESPLORA = "https://mempool.space/testnet4/api";
const TESTNET4 = { bech32: "tb", pubKeyHash: 0x6f, scriptHash: 0xc4, wif: 0xef };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };

const json = (body, status = 200) => new Response(JSON.stringify(body, null, 2), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });

async function qeval(expr) {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data: btoa(expr) } };
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const r = (await res.json()).result?.response?.ResponseBase;
  if (!r || r.Error) throw new Error(`qeval ${expr}: ${JSON.stringify(r?.Error ?? r)}`);
  return atob(r.Data || "");
}
const qevalString = async (expr) => JSON.parse((await qeval(expr)).match(/^\((".*") string\)/s)[1]);

// mempool.space sometimes answers a Worker with a 5xx (522: connection timed out); retry those.
async function esplora(path, init) {
  let last;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 700 * attempt));
    try {
      const res = await fetch(ESPLORA + path, { ...init, headers: { "user-agent": "realm-tap-sponsor", ...(init?.headers || {}) } });
      const text = await res.text();
      if (res.ok) return text;
      last = new Error(`esplora ${path}: ${res.status} ${text.slice(0, 200)}`);
      if (res.status < 500) throw last;
    } catch (e) {
      last = e;
      if (/: 4\d\d /.test(String(e.message))) throw e;
    }
  }
  throw last;
}

function hotWallet(env) {
  const priv = hex.decode(env.BTC_KEY.trim());
  return { priv, address: btc.getAddress("wpkh", priv, TESTNET4) };
}

async function hotBalance(env) {
  const { address } = hotWallet(env);
  const utxos = JSON.parse(await esplora(`/address/${address}/utxo`));
  return { address, sats: utxos.reduce((s, u) => s + u.value, 0), utxos };
}

const today = () => new Date().toISOString().slice(0, 10);

// Mint from the first sponsor account without a pending mint. btcgnomes allows one unpaid mint
// per buyer, so each sponsor account carries one mint at a time.
async function mintFromSponsor(env) {
  const provider = await GnoJSONRPCProvider.create(RPC);
  for (const key of env.GNO_KEYS.trim().split(/\s+/)) {
    // Built one at a time: each wallet costs CPU, and the first free account is usually the first.
    const wallet = await GnoWallet.fromPrivateKey(hex.decode(key));
    const addr = await wallet.getAddress();
    if (await env.STATE.get(`busy:${addr}`)) continue;
    wallet.connect(provider);
    try {
      const r = await wallet.callMethod(GNOMES, "Mint", [], TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, { gas_fee: "50000ugnot", gas_wanted: 50000000n });
      const out = atob(r.deliver_tx?.ResponseBase?.Data || "");
      const id = Number(out.match(/\((\d+) uint64\)/)?.[1]);
      if (!id) throw new Error(`Mint returned ${out || JSON.stringify(r.deliver_tx?.ResponseBase?.Log)}`);
      await env.STATE.put(`busy:${addr}`, String(id), { expirationTtl: 4 * 3600 });
      return { id, buyer: addr, gnoTx: r.hash };
    } catch (e) {
      const msg = String(e?.message || e);
      if (/pending|ErrPending|unpaid mint/i.test(msg)) {
        await env.STATE.put(`busy:${addr}`, "pending", { expirationTtl: 3600 });
        continue;
      }
      throw e;
    }
  }
  throw Object.assign(new Error("Every sponsor account has a mint waiting for its block. Try again in a few minutes."), { status: 503 });
}

async function pay(env, address, sats) {
  const { priv, utxos } = { ...hotWallet(env), ...(await hotBalance(env)) };
  const fees = JSON.parse(await esplora("/v1/fees/recommended").catch(() => "{}"));
  const feeRate = BigInt(Math.max(2, Math.min(20, fees.fastestFee || 2)));
  const spend = btc.p2wpkh(secp256k1.getPublicKey(priv, true), TESTNET4);
  const inputs = utxos.map((u) => ({ txid: u.txid, index: u.vout, witnessUtxo: { script: spend.script, amount: BigInt(u.value) } }));
  const sel = btc.selectUTXO(inputs, [{ address, amount: BigInt(sats) }], "default", { changeAddress: spend.address, feePerByte: feeRate, bip69: false, createTx: true, network: TESTNET4 });
  if (!sel || !sel.tx) throw Object.assign(new Error("The sponsor's test wallet is empty. Try again later."), { status: 503 });
  sel.tx.sign(priv);
  sel.tx.finalize();
  const txid = (await esplora("/tx", { method: "POST", body: sel.tx.hex })).trim();
  return { txid, fee: Number(sel.fee) };
}

async function startMint(request, env) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const day = today();
  const cap = Number(env.DAILY_CAP || 20);
  const used = Number((await env.STATE.get(`day:${day}`)) || 0);
  if (used >= cap) return json({ error: `Today's ${cap} sponsored mints are used up. Try tomorrow, or mint with your own wallet.` }, 429);
  const prior = await env.STATE.get(`ip:${day}:${ip}`);
  if (prior) return json({ error: "One sponsored mint per visitor a day. Here is yours.", invoice: Number(prior) }, 429);
  const { sats: balance } = await hotBalance(env);
  if (balance < 5000) return json({ error: "The sponsor's test wallet is empty. Try again later." }, 503);

  const mint = await mintFromSponsor(env);
  const inv = JSON.parse(await qevalString(`${BTCPAY}.InvoiceJSON(${mint.id})`));
  // Saved before paying: if the payment fails, GET /mint/<invoice> pays it on the next look.
  const record = { invoice: mint.id, buyer: mint.buyer, gnoTx: mint.gnoTx, address: inv.address, sats: inv.sats, txid: null, fee: null, after: inv.after, createdAt: new Date().toISOString() };
  await env.STATE.put(`mint:${mint.id}`, JSON.stringify(record), { expirationTtl: 30 * 86400 });
  await env.STATE.put(`ip:${day}:${ip}`, String(mint.id), { expirationTtl: 86400 });
  await env.STATE.put(`day:${day}`, String(used + 1), { expirationTtl: 2 * 86400 });
  await payRecord(env, record).catch(() => {});
  return json(record, 201);
}

async function payRecord(env, record) {
  if (record.txid) return record;
  const paid = await pay(env, record.address, record.sats);
  record.txid = paid.txid;
  record.fee = paid.fee;
  await env.STATE.put(`mint:${record.invoice}`, JSON.stringify(record), { expirationTtl: 30 * 86400 });
  return record;
}

async function mintStatus(env, id) {
  const record = JSON.parse((await env.STATE.get(`mint:${id}`)) || "null");
  if (!record) return json({ error: "No sponsored mint with that invoice." }, 404);
  if (!record.txid) {
    try {
      await payRecord(env, record);
    } catch (e) {
      return json({ ...record, payError: String(e?.message || e) });
    }
  }
  const [txStatus, tip, inv, order] = await Promise.all([
    esplora(`/tx/${record.txid}/status`).then(JSON.parse).catch(() => ({ confirmed: false })),
    qeval(`${RELAY}.Tip()`).then((s) => Number(s.match(/\((\d+) uint64\)/)[1])),
    qevalString(`${BTCPAY}.InvoiceJSON(${id})`).then(JSON.parse),
    qeval(`${GNOMES}.OrderOf(${id}).Gnome`).then((s) => s.match(/\("(.*)" string\)/)?.[1] || ""),
  ]);
  if (inv.status !== "paid" && !order && record.buyer) {
    // Free the sponsor account once its mint can no longer be paid.
    if (inv.status === "expired") await env.STATE.delete(`busy:${record.buyer}`);
  }
  if (order) await env.STATE.delete(`busy:${record.buyer}`);
  return json({
    ...record,
    bitcoin: { confirmed: !!txStatus.confirmed, height: txStatus.block_height ?? null, time: txStatus.block_time ?? null },
    relayTip: tip,
    invoiceStatus: inv.status,
    blocksLeft: inv.blocks_left,
    gnome: order || null,
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/mint" && request.method === "POST") return await startMint(request, env);
      const m = url.pathname.match(/^\/mint\/(\d+)$/);
      if (m) return await mintStatus(env, Number(m[1]));
      if (url.pathname === "/") {
        const { address, sats } = await hotBalance(env);
        const used = Number((await env.STATE.get(`day:${today()}`)) || 0);
        return json({ sponsorWallet: address, sats, dailyCap: Number(env.DAILY_CAP || 20), usedToday: used, mintsLeftInWallet: Math.floor(sats / 3300) });
      }
      return json({ error: "Not found" }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, e?.status || 500);
    }
  },
};
