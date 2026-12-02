"""Keep a btcrelay realm in sync with the Bitcoin chain.

Every interval the bot:
  1. reads the relay's tip from the Gno chain and the Bitcoin tip from an Esplora API
     (mempool.space, with blockstream.info as fallback),
  2. finds the highest height where both agree (handles Bitcoin reorgs),
  3. downloads the missing raw headers, checks each hash locally, and
  4. submits them with SubmitHeaders in batches.

With --swap, the bot also settles reservations of a btcswap realm: for each reserved order it
looks for a confirmed Bitcoin transaction paying the exact amount to the order's address inside
the reservation window, and once it has enough confirmations submits Claim with the raw
transaction and its Merkle proof. The GNOT always goes to the reserving buyer, so the bot only
saves the buyer a step; it cannot redirect funds.

The realm re-verifies everything, so a lying API can stall the relay but not corrupt it.
The signing key must have no password (a testnet-only key), since the bot signs unattended.

Usage:
  python3 relay_bot.py --key orangetap-onyx --pkgpath gno.land/r/<g1addr>/btcrelay [--once]
Standard library only.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
import urllib.request

ESPLORA_BY_NETWORK = {
    "mainnet": ["https://mempool.space/api", "https://blockstream.info/api"],
    "testnet4": ["https://mempool.space/testnet4/api"],
}
ESPLORA = ESPLORA_BY_NETWORK["mainnet"]
UA = {"User-Agent": "btcrelay-bot/0.1"}


def log(msg):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), msg, flush=True)


# ---------- Bitcoin side ----------

def esplora(path):
    last = None
    for base in ESPLORA:
        for attempt in range(3):
            try:
                req = urllib.request.Request(base + path, headers=UA)
                return urllib.request.urlopen(req, timeout=20).read().decode()
            except Exception as e:  # network errors, 429, 5xx
                last = e
                time.sleep(1 + attempt * 2)
    raise RuntimeError(f"esplora {path}: {last}")


def btc_tip_height():
    return int(esplora("/blocks/tip/height"))


def btc_hash_at(height):
    return esplora(f"/block-height/{height}").strip()


def btc_header(block_hash):
    raw = esplora(f"/block/{block_hash}/header").strip()
    got = hashlib.sha256(hashlib.sha256(bytes.fromhex(raw)).digest()).digest()[::-1].hex()
    if got != block_hash:
        raise RuntimeError(f"header for {block_hash} hashes to {got}")
    return raw


# ---------- Gno side ----------

class Relay:
    def __init__(self, a):
        self.a = a

    def _qeval(self, expr):
        cmd = [self.a.gnokey, "query", "vm/qeval", "-data", f"{self.a.pkgpath}.{expr}", "-remote", self.a.remote]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=60).stdout
        m = re.search(r"^data: (.*)$", out, re.M | re.S)
        if not m:
            raise RuntimeError(f"qeval {expr}: {out[-300:]}")
        return m.group(1)

    def window(self):
        # Window() returns "(lowest uint64)\n(tip uint64)"
        nums = [int(x) for x in re.findall(r"\((\d+) uint64\)", self._qeval("Window()"))]
        return nums[0], nums[1]

    def tip_hash(self):
        # Tip() returns "(height uint64)\n("hash" string)"
        m = re.search(r'"([0-9a-f]{64})"', self._qeval("Tip()"))
        return m.group(1) if m else ""

    def confirmations(self, height, block_hash):
        m = re.search(r"\((\d+) uint64\)", self._qeval(f'Confirmations({height},"{block_hash}")'))
        return int(m.group(1)) if m else 0

    def has(self, height, block_hash):
        return "(0 uint64)" not in self._qeval(f'Confirmations({height},"{block_hash}")')

    def _call(self, pkgpath, func, args, gas_wanted, max_deposit, simulate):
        cmd = [self.a.gnokey, "maketx", "call", "-pkgpath", pkgpath, "-func", func]
        for x in args:
            cmd += ["-args", str(x)]
        cmd += ["-gas-wanted", str(gas_wanted), "-gas-fee", f"{gas_wanted // 1000 + 1}ugnot",
                "-max-deposit", f"{max_deposit}ugnot",
                "-broadcast", "-simulate", simulate, "-chainid", self.a.chainid, "-remote", self.a.remote]
        if self.a.home:
            cmd += ["-home", self.a.home]
        cmd += ["-insecure-password-stdin", self.a.key]
        p = subprocess.run(cmd, input="\n", capture_output=True, text=True, timeout=180)
        out = p.stdout + p.stderr
        gas = re.search(r"GAS USED:\s+(\d+)", out)
        if p.returncode != 0 or not gas or int(gas.group(1)) == 0:
            raise RuntimeError(f"{func} failed: " + " ".join(re.findall(r"Data: [a-z].*|.*btc(?:relay|swap): .*", out))[:400])
        return int(gas.group(1))

    def call(self, pkgpath, func, args, ceiling, max_deposit):
        # Dry-run first to learn the real gas, then broadcast with 30% headroom.
        used = self._call(pkgpath, func, args, ceiling, max_deposit, "only")
        return self._call(pkgpath, func, args, int(used * 1.3) + 5_000_000, max_deposit, "skip")

    def submit(self, parent_height, headers_hex):
        n = len(headers_hex)
        return self.call(self.a.pkgpath, "SubmitHeaders", [parent_height, "".join(headers_hex)],
                         6_000_000 * n + 100_000_000, 4000 * 100 * n + 1_000_000)

    def qeval_string(self, pkgpath, expr):
        """Evaluate an expression returning a Gno string and decode it."""
        cmd = [self.a.gnokey, "query", "vm/qeval", "-data", f"{pkgpath}.{expr}", "-remote", self.a.remote]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=60).stdout
        m = re.search(r'^data: \((".*")\s+string\)\s*$', out, re.M | re.S)
        if not m:
            raise RuntimeError(f"qeval {expr}: {out[-300:]}")
        return json.loads(m.group(1))

    def balance_ugnot(self, address):
        cmd = [self.a.gnokey, "query", f"bank/balances/{address}", "-remote", self.a.remote]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=60).stdout
        m = re.search(r'"(\d+)ugnot"', out)
        return int(m.group(1)) if m else None


# ---------- sync logic ----------

def find_fork_point(lowest, tip, relay_has, btc_hash_at_fn):
    """Highest height in [lowest, tip] whose relay block equals Bitcoin's block there."""
    h = tip
    while h >= lowest:
        if relay_has(h, btc_hash_at_fn(h)):
            return h
        h -= 1
    return None


def sync_once(relay, a):
    lowest, rtip = relay.window()
    btip = btc_tip_height()
    # Common case: the relay's tip is still on Bitcoin's chain. Check it by hash; Confirmations
    # cannot tell on testnet4, where it counts work and min-difficulty blocks score 0.
    if rtip <= btip and relay.tip_hash() == btc_hash_at(rtip):
        fork = rtip
    else:
        # A reorg: walk back. A false "missing" only lowers the fork point, and the realm skips
        # headers it already has, so this costs some gas but never corrupts the relay.
        fork = find_fork_point(lowest, min(rtip, btip), relay.has, btc_hash_at)
    if fork is None:
        log(f"relay window {lowest}-{rtip} shares no block with Bitcoin; manual action needed")
        return 0
    if fork < rtip:
        log(f"reorg: relay tip {rtip}, last common block {fork}")
    if btip <= fork:
        return 0
    parent = fork
    sent = 0
    while parent < btip:
        end = min(btip, parent + a.batch)
        headers = [btc_header(btc_hash_at(h)) for h in range(parent + 1, end + 1)]
        gas = relay.submit(parent, headers)
        log(f"submitted {parent + 1}-{end} ({len(headers)} headers, {gas / 1e6:.1f}M gas)")
        sent += len(headers)
        parent = end
    return sent


# ---------- swap settlement and wall posts ----------

def find_paid_tx(addr, sats, after, deadline):
    """(txid, height, block_hash) of a mined transaction paying exactly sats to addr in a block
    after `after` and no later than `deadline`, or None."""
    for tx in json.loads(esplora(f"/address/{addr}/txs")):
        st = tx.get("status", {})
        if not st.get("confirmed"):
            continue
        h = st["block_height"]
        if not (after < h <= deadline):
            continue
        paid = sum(o["value"] for o in tx["vout"] if o.get("scriptpubkey_address") == addr)
        if paid != sats:
            continue
        return tx["txid"], h, st.get("block_hash", "")
    return None


def find_payment(order):
    """Return (txid, height, block_hash) of a mined payment that fits this reservation, or None."""
    res = order["reservation"]
    return find_paid_tx(order["btc_address"], res["sats"], res["after"], res["deadline"])


def proof_args(txid):
    raw = esplora(f"/tx/{txid}/hex").strip()
    proof = json.loads(esplora(f"/tx/{txid}/merkle-proof"))
    return raw, "".join(proof["merkle"]), proof["pos"]


def settle_once(relay, a, tried):
    cfg = json.loads(relay.qeval_string(a.swap, "ConfigJSON()"))
    orders = json.loads(relay.qeval_string(a.swap, 'OrdersJSON("reserved", 100)'))
    settled = 0
    for o in orders:
        found = find_payment(o)
        if not found or (o["id"], found[0]) in tried:
            continue
        txid, height, block_hash = found
        # Ask the relay: on testnet4 it counts confirmations by work, not blocks.
        if relay.confirmations(height, block_hash) < cfg["min_confirmations"]:
            continue
        raw, proof, pos = proof_args(txid)
        try:
            gas = relay.call(a.swap, "Claim", [o["id"], raw, height, proof, pos], 300_000_000, 1_000_000)
            log(f"claimed order #{o['id']} with {txid[:16]}… for {o['reservation']['buyer']} ({gas / 1e6:.1f}M gas)")
            tried.add((o["id"], txid))
            settled += 1
        except Exception as e:
            log(f"claim of order #{o['id']} failed: {e}")
    return settled


def settle_wall_once(relay, a, tried):
    """Publish Bitcoin-wall posts whose payment the relay has confirmed."""
    cfg = json.loads(relay.qeval_string(a.wall, "ConfigJSON()"))
    posts = json.loads(relay.qeval_string(a.wall, 'PostsJSON("pending", 100)'))
    published = 0
    for p in posts:
        found = find_paid_tx(cfg["address"], p["sats"], p["after"], p["deadline"])
        if not found or (("wall", p["id"]), found[0]) in tried:
            continue
        txid, height, block_hash = found
        if relay.confirmations(height, block_hash) < cfg["confirmations"]:
            continue
        raw, proof, pos = proof_args(txid)
        try:
            gas = relay.call(a.wall, "Confirm", [p["id"], raw, height, proof, pos], 300_000_000, 1_000_000)
            log(f"published wall post #{p['id']} paid by {txid[:16]}… ({gas / 1e6:.1f}M gas)")
            tried.add((("wall", p["id"]), txid))
            published += 1
        except Exception as e:
            log(f"wall post #{p['id']} failed: {e}")
    return published


def settle_btcpay_once(relay, a, tried):
    """Settle invoices whose payment the relay has confirmed, in every btcpay realm given (a new
    version and the one it replaces, while invoices there are still open)."""
    paths = a.btcpay if isinstance(a.btcpay, list) else [a.btcpay]
    return sum(settle_btcpay_realm(relay, path, tried) for path in paths if path)


def settle_btcpay_realm(relay, path, tried):
    invoices = json.loads(relay.qeval_string(path, 'InvoicesJSON("open", 100)'))
    settled = 0
    for inv in invoices:
        found = find_paid_tx(inv["address"], inv["sats"], inv["after"], inv["deadline"])
        if not found or ((path, inv["id"]), found[0]) in tried:
            continue
        txid, height, block_hash = found
        if relay.confirmations(height, block_hash) < inv["confirmations"]:
            continue
        raw, proof, pos = proof_args(txid)
        try:
            gas = relay.call(path, "Pay", [inv["id"], raw, height, proof, pos], 300_000_000, 1_000_000)
            log(f"paid invoice #{inv['id']} of {path} with {txid[:16]}… ({gas / 1e6:.1f}M gas)")
            tried.add(((path, inv["id"]), txid))
            settled += 1
        except Exception as e:
            log(f"invoice #{inv['id']} of {path} failed: {e}")
    return settled


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--key", required=True)
    ap.add_argument("--pkgpath", required=True)
    ap.add_argument("--gnokey", default="gnokey")
    ap.add_argument("--home", default=None)
    ap.add_argument("--remote", default="https://rpc.onyx.testnets.gno.land:443")
    ap.add_argument("--chainid", default="onyx-1")
    ap.add_argument("--address", default=None, help="key address, for low-balance warnings")
    ap.add_argument("--interval", type=int, default=120, help="seconds between checks")
    ap.add_argument("--batch", type=int, default=100)
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--network", choices=sorted(ESPLORA_BY_NETWORK), default="mainnet",
                    help="Bitcoin network the relay follows")
    ap.add_argument("--swap", default=None, help="btcswap realm whose reservations the bot settles")
    ap.add_argument("--wall", default=None, help="btcwall realm whose paid posts the bot publishes")
    ap.add_argument("--btcpay", action="append", default=[],
                    help="btcpay realm whose paid invoices the bot settles (repeat for several versions)")
    a = ap.parse_args()
    global ESPLORA
    ESPLORA = ESPLORA_BY_NETWORK[a.network]

    relay = Relay(a)
    log(f"relay bot for {a.pkgpath} on {a.chainid}, following bitcoin {a.network}"
        + (f", settling {a.swap}" if a.swap else "") + (f", publishing {a.wall}" if a.wall else "") + (f", settling invoices of {', '.join(a.btcpay)}" if a.btcpay else ""))
    tried = set()
    while True:
        try:
            n = sync_once(relay, a)
            if a.swap:
                settle_once(relay, a, tried)
            if a.wall:
                settle_wall_once(relay, a, tried)
            if a.btcpay:
                settle_btcpay_once(relay, a, tried)
            lowest, tip = relay.window()
            msg = f"relay tip {tip} (window from {lowest})" + (f", +{n} headers" if n else ", up to date")
            if a.address:
                bal = relay.balance_ugnot(a.address)
                if bal is not None:
                    msg += f", balance {bal / 1e6:.2f} GNOT"
                    if bal < 5_000_000:
                        msg += "  LOW BALANCE"
            log(msg)
        except Exception as e:
            log(f"error: {e}")
        if a.once:
            break
        time.sleep(a.interval)


if __name__ == "__main__":
    main()
