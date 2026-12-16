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

With --network bitcoin-cash it keeps a bchrelay realm in sync the same way, reading the chain from
public Electrum servers. Nothing is paid with Bitcoin Cash yet, so the options below don't apply.

The realm re-verifies everything, so a lying API can stall the relay but not corrupt it.
The signing key must have no password (a testnet-only key), since the bot signs unattended.

Usage:
  python3 relay_bot.py --key orangetap-onyx --pkgpath gno.land/r/<g1addr>/btcrelay [--once]
Standard library only.
"""
import argparse
import hashlib
import json
import os
import re
import socket
import ssl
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
    h = esplora(f"/block-height/{height}").strip()
    if not HEX64.fullmatch(h):  # it goes into a Gno query expression
        raise RuntimeError(f"esplora gave a malformed block hash at {height}")
    return h


def btc_header(block_hash):
    raw = esplora(f"/block/{block_hash}/header").strip()
    got = hashlib.sha256(hashlib.sha256(bytes.fromhex(raw)).digest()).digest()[::-1].hex()
    if got != block_hash:
        raise RuntimeError(f"header for {block_hash} hashes to {got}")
    return raw


def btc_headers(first, last):
    return [btc_header(btc_hash_at(h)) for h in range(first, last + 1)]


# ---------- Bitcoin Cash side ----------

ELECTRUM_BCH = ["bch.imaginary.cash", "bch.loping.net", "fulcrum.greyh.at", "blackie.c3-soft.com"]


def header_hash(raw):
    return hashlib.sha256(hashlib.sha256(bytes.fromhex(raw)).digest()).digest()[::-1].hex()


class BitcoinCash:
    """Bitcoin Cash headers from public Electrum servers (no Esplora serves that chain).

    Each pass asks every server for its tip and reads from the one furthest ahead, so a server that
    is down or stuck doesn't hold the relay back."""

    def __init__(self, hosts=ELECTRUM_BCH):
        self.hosts = list(hosts)
        self.seen = {}  # block hash -> header, for the blocks hash_at looked up this pass

    def _ask(self, host, method, params):
        context = ssl.create_default_context()
        with socket.create_connection((host, 50002), timeout=15) as plain:
            with context.wrap_socket(plain, server_hostname=host) as s:
                ask = [("server.version", ["realm-tap-relay", "1.4"]), (method, params)]
                s.sendall("".join(json.dumps({"id": i, "method": m, "params": p}) + "\n"
                                  for i, (m, p) in enumerate(ask)).encode())
                with s.makefile("rb") as lines:
                    for _ in range(10):
                        line = lines.readline(1_000_000)
                        if not line:
                            break
                        answer = json.loads(line)
                        if answer.get("id") == 1:
                            if answer.get("error"):
                                raise RuntimeError(str(answer["error"])[:200])
                            return answer["result"]
        raise RuntimeError("no answer")

    def tip(self):
        self.seen, tips = {}, {}
        for host in self.hosts:
            try:
                tips[host] = int(self._ask(host, "blockchain.headers.subscribe", [])["height"])
            except Exception as e:  # unreachable, bad certificate, malformed answer
                log(f"{host}: {e}")
        if not tips:
            raise RuntimeError("no Bitcoin Cash server answers")
        self.hosts.sort(key=lambda h: -tips.get(h, -1))
        return tips[self.hosts[0]]

    def headers(self, first, last):
        count, error = last - first + 1, None
        for host in self.hosts:
            try:
                raw = self._ask(host, "blockchain.block.headers", [first, count])["hex"]
                if not re.fullmatch(r"[0-9a-f]{%d}" % (160 * count), raw):
                    raise RuntimeError(f"did not give the {count} headers from {first}")
                return [raw[i:i + 160] for i in range(0, len(raw), 160)]
            except Exception as e:
                error = f"{host}: {e}"
        raise RuntimeError(f"Bitcoin Cash headers {first}-{last}: {error}")

    def hash_at(self, height):
        raw = self.headers(height, height)[0]
        self.seen[header_hash(raw)] = raw
        return header_hash(raw)

    def header(self, block_hash):
        return self.seen[block_hash]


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
        # Compare the stored hash itself. Confirmations also answers 0 for a block that is there but
        # has too little work on top, which on testnet4 is every recent min-difficulty block.
        m = re.search(r'"([0-9a-f]{64})"', self._qeval(f"hashHex(get({height}).Hash)"))
        return bool(m) and m.group(1) == block_hash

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
            raise RuntimeError(f"{func} failed: " + " ".join(re.findall(r"Data: [a-z].*|.*(?:btc(?:relay|swap)|bch(?:relay|spv)): .*", out))[:400])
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
        m = re.search(r'^data: \((".*")?\s*string\)\s*$', out, re.M | re.S)
        if not m:
            raise RuntimeError(f"qeval {expr}: {out[-300:]}")
        return json.loads(m.group(1)) if m.group(1) else ""  # an empty string prints as "( string)"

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


def sync_once(relay, a, after_batch=None):
    lowest, rtip = relay.window()
    btip = btc_tip_height()
    # Common case: the relay's tip is still on Bitcoin's chain.
    if rtip <= btip and relay.tip_hash() == btc_hash_at(rtip):
        fork = rtip
    else:
        # A reorg: walk back to the last block both chains share. It must be exact: the realm refuses
        # a parent among the lowest 10 blocks it keeps, and on Gno.land mainnet it keeps as few as 24.
        fork = find_fork_point(lowest, min(rtip, btip), relay.has, btc_hash_at)
    if fork is None:
        log(f"relay window {lowest}-{rtip} shares no block with Bitcoin; manual action needed")
        return 0
    if fork < rtip:
        log(f"reorg: relay tip {rtip}, last common block {fork}")
    if btip <= fork:
        return 0
    if getattr(a, "standby", 0):
        # A standby bot leaves the work to the primary until a block has waited this long.
        raw = btc_header(btc_hash_at(fork + 1))
        mined = int.from_bytes(bytes.fromhex(raw)[68:72], "little")
        waited = (time.time() - mined) / 60
        if waited < a.standby:
            log(f"standby: block {fork + 1} out for {max(0, waited):.0f} min, leaving it to the primary bot")
            return 0
        log(f"standby: block {fork + 1} out for {waited:.0f} min, relaying it")
    parent = fork
    sent = 0
    while parent < btip:
        end = min(btip, parent + a.batch)
        headers = btc_headers(parent + 1, end)
        gas = relay.submit(parent, headers)
        log(f"submitted {parent + 1}-{end} ({len(headers)} headers, {gas / 1e6:.1f}M gas)")
        sent += len(headers)
        parent = end
        if after_batch and parent < btip:
            after_batch()
    return sent


def below_reserve(relay, a):
    """True when the key has less GNOT than --reserve keeps for the other relays it feeds."""
    if not a.reserve:
        return False
    bal = relay.balance_ugnot(a.address)
    if bal is not None and bal >= a.reserve * 1e6:
        return False
    if owes_payers(relay, a):
        log(f"{a.pkgpath}: low on GNOT, but somebody may have paid: going on")
        return False
    log(f"{a.pkgpath}: paused, the key has {'an unknown balance' if bal is None else f'{bal / 1e6:.2f} GNOT'} and {a.reserve:g} are kept for the other relays")
    return True


def owes_payers(relay, a):
    """Whether anything waits for a bitcoin payment here. Pausing then could cost whoever paid: without
    new headers their payment can't be proven, and a reservation can be ended once they come."""
    waiting = ([(a.swap, 'OrdersJSON("reserved", 1)')] if a.swap else []) + ([(a.wall, 'PostsJSON("pending", 1)')] if a.wall else []) \
        + [(p, 'InvoicesJSON("open", 1)') for p in a.btcpay or []]
    for pkg, expr in waiting:
        try:
            if json.loads(relay.qeval_string(pkg, expr)):
                return True
        except Exception as e:
            log(f"{pkg}: {e}")
    return False


# ---------- swap settlement and wall posts ----------

PAGE = 100  # most orders OrdersJSON returns at once
MAX_PAGES = 8  # 25 confirmed transactions per Esplora page


def chain_txs(addr, after):
    """Confirmed transactions to addr, newest first, paging back until blocks at or below `after`
    (so a flood of dust to the address can't hide a payment behind the first page)."""
    path, out = f"/address/{addr}/txs/chain", []
    for _ in range(MAX_PAGES):
        page = json.loads(esplora(path))
        out += page
        if len(page) < 25 or page[-1].get("status", {}).get("block_height", 0) <= after:
            break
        path = f"/address/{addr}/txs/chain/{page[-1]['txid']}"
    return out


def find_paid_txs(addr, sats, after, deadline):
    """Every (txid, height, block_hash) of a mined transaction paying exactly sats to addr in a
    block after `after` and no later than `deadline`, oldest first: the earliest is the one most
    likely inside the payment window, and a later duplicate must not hide it."""
    found = []
    for tx in chain_txs(addr, after):
        st = tx.get("status", {})
        if not st.get("confirmed"):
            continue
        h = st.get("block_height")
        if not isinstance(h, int) or not (after < h <= deadline):
            continue
        paid = sum(o["value"] for o in tx["vout"] if o.get("scriptpubkey_address") == addr.lower())
        if paid != sats:
            continue
        txid, block_hash = tx.get("txid", ""), st.get("block_hash", "")
        # Both go into Gno query expressions and URLs: accept only what Esplora should send.
        if HEX64.fullmatch(txid) and HEX64.fullmatch(block_hash):
            found.append((txid, h, block_hash))
    return sorted(found, key=lambda f: f[1])


def find_paid_tx(addr, sats, after, deadline):
    """The oldest matching payment (see find_paid_txs), or None."""
    found = find_paid_txs(addr, sats, after, deadline)
    return found[0] if found else None


def settle_first(relay, key, candidates, need, tried, call, what):
    """Submit the oldest confirmed candidate; on failure (a late duplicate, say) try the next.
    Returns 1 if one went through."""
    for txid, height, block_hash in candidates:
        if (key, txid) in tried:
            return 0  # already sent
        # Ask the relay: on testnet4 it counts confirmations by work, not blocks.
        if relay.confirmations(height, block_hash) < need:
            continue
        raw, proof, pos = proof_args(txid)
        try:
            gas = call(raw, height, proof, pos)
            log(f"{what} with {txid[:16]}… ({gas / 1e6:.1f}M gas)")
            tried.add((key, txid))
            return 1
        except Exception as e:
            log(f"{what} with {txid[:16]}… failed: {e}")
    return 0


HEX64 = re.compile(r"[0-9a-f]{64}")


def find_payment(order):
    """Return (txid, height, block_hash) of the oldest mined payment that fits this reservation, or None."""
    res = order["reservation"]
    return find_paid_tx(order["btc_address"], res["sats"], res["after"], res["deadline"])


def proof_args(txid):
    raw = esplora(f"/tx/{txid}/hex").strip()
    proof = json.loads(esplora(f"/tx/{txid}/merkle-proof"))
    return raw, "".join(proof["merkle"]), proof["pos"]


def reserved_orders(relay, swap):
    """Every reserved order. One page is enough unless somebody floods the market, perhaps to hide a paid one."""
    orders = json.loads(relay.qeval_string(swap, f'OrdersJSON("reserved", {PAGE})'))
    page = orders
    while len(page) == PAGE:
        try:
            page = json.loads(relay.qeval_string(swap, f'OrdersBeforeJSON("reserved", {int(page[-1]["id"])}, {PAGE})'))
        except Exception as e:  # testnet4/btcswap/v6 and older have no pages
            log(f"more than {PAGE} reserved orders, and no way to read the rest: {e}")
            break
        orders += page
    return orders


def payments(what, *args):
    """find_paid_txs for one order among many: when it can't be looked up, the others still are."""
    try:
        return find_paid_txs(*args)
    except Exception as e:
        log(f"{what}: {e}")
        return []


def settle_once(relay, a, tried):
    cfg = json.loads(relay.qeval_string(a.swap, "ConfigJSON()"))
    settled = 0
    for o in reserved_orders(relay, a.swap):
        res = o["reservation"]
        candidates = payments(f"order #{o['id']}", o["btc_address"], res["sats"], res["after"], res["deadline"])
        settled += settle_first(
            relay, o["id"], candidates, cfg["min_confirmations"], tried,
            lambda raw, h, proof, pos, i=o["id"]: relay.call(a.swap, "Claim", [i, raw, h, proof, pos], 300_000_000, 1_000_000),
            f"claimed order #{o['id']} for {res['buyer']}")
    return settled


def settle_wall_once(relay, a, tried):
    """Publish Bitcoin-wall posts whose payment the relay has confirmed."""
    cfg = json.loads(relay.qeval_string(a.wall, "ConfigJSON()"))
    posts = json.loads(relay.qeval_string(a.wall, 'PostsJSON("pending", 100)'))
    published = 0
    for p in posts:
        candidates = payments(f"wall post #{p['id']}", cfg["address"], p["sats"], p["after"], p["deadline"])
        published += settle_first(
            relay, ("wall", p["id"]), candidates, cfg["confirmations"], tried,
            lambda raw, h, proof, pos, i=p["id"]: relay.call(a.wall, "Confirm", [i, raw, h, proof, pos], 300_000_000, 1_000_000),
            f"published wall post #{p['id']}")
    return published


def settle_all(relay, a, tried):
    """Settle every realm given. One that fails (not approved yet, say) must not hold up the others."""
    jobs = [("swap", a.swap, settle_once), ("wall", a.wall, settle_wall_once), ("btcpay", a.btcpay, settle_btcpay_once),
            ("gnomes", a.gnomes and a.btcpay, lambda r, args, _: mint_gnomes_once(r, args))]
    for name, wanted, settle in jobs:
        if wanted:
            try:
                settle(relay, a, tried)
            except Exception as e:
                log(f"{name}: {e}")


def settle_btcpay_once(relay, a, tried):
    """Settle invoices whose payment the relay has confirmed, in every btcpay realm given (a new
    version and the one it replaces, while invoices there are still open)."""
    paths = a.btcpay if isinstance(a.btcpay, list) else [a.btcpay]
    return sum(settle_btcpay_realm(relay, path, tried) for path in paths if path)


def settle_btcpay_realm(relay, path, tried):
    invoices = json.loads(relay.qeval_string(path, 'InvoicesJSON("open", 100)'))
    settled = 0
    for inv in invoices:
        candidates = payments(f"invoice #{inv['id']}", inv["address"], inv["sats"], inv["after"], inv["deadline"])
        settled += settle_first(
            relay, (path, inv["id"]), candidates, inv["confirmations"], tried,
            lambda raw, h, proof, pos, i=inv["id"]: relay.call(path, "Pay", [i, raw, h, proof, pos], 300_000_000, 1_000_000),
            f"paid invoice #{inv['id']} of {path}")
    return settled


def mint_gnomes_once(relay, a):
    """Mint the Sats Gnomes whose btcpay invoice is paid: one ClaimPaid call mints all of them."""
    pay = a.btcpay[0] if isinstance(a.btcpay, list) else a.btcpay
    paid = json.loads(relay.qeval_string(pay, 'InvoicesJSON("paid", 30)'))
    owed = [i["id"] for i in paid if i.get("merchant_pkg") == a.gnomes
            and relay.qeval_string(a.gnomes, f"OrderOf({int(i['id'])}).Gnome") == ""]
    if not owed:
        return 0
    gas = relay.call(a.gnomes, "ClaimPaid", [], 300_000_000, 5_000_000)
    log(f"minted Sats Gnomes for invoices {owed} ({gas / 1e6:.1f}M gas)")
    render_new_gnomes()
    return len(owed)


def render_new_gnomes():
    """Redeploy the web app so the new gnomes get their 3D renders (the realm's gnoweb pages link to them).
    Only on GitHub Actions, where the job's token may dispatch workflows; elsewhere it's a no-op."""
    if not os.environ.get("GH_TOKEN") or not os.environ.get("GITHUB_REPOSITORY"):
        return
    try:
        subprocess.run(["gh", "workflow", "run", "deploy-web.yml", "--ref", "main", "--repo", os.environ["GITHUB_REPOSITORY"]],
                       check=True, capture_output=True, timeout=60)
        log("asked deploy-web to render the new gnomes")
    except (subprocess.SubprocessError, OSError) as e:
        log(f"could not start deploy-web: {e}")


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
    ap.add_argument("--standby", type=int, default=0, metavar="MINUTES",
                    help="act as a backup: relay only blocks that have waited this long for the primary bot")
    ap.add_argument("--reserve", type=float, default=0, metavar="GNOT",
                    help="send nothing while the key has less than this, so the other relays it feeds keep going (needs --address)")
    ap.add_argument("--network", choices=sorted(ESPLORA_BY_NETWORK) + ["bitcoin-cash"], default="mainnet",
                    help="chain the relay follows: a Bitcoin network, or bitcoin-cash for a bchrelay realm")
    ap.add_argument("--swap", default=None, help="btcswap realm whose reservations the bot settles")
    ap.add_argument("--wall", default=None, help="btcwall realm whose paid posts the bot publishes")
    ap.add_argument("--btcpay", action="append", default=[],
                    help="btcpay realm whose paid invoices the bot settles (repeat for several versions)")
    ap.add_argument("--gnomes", default=None, help="btcgnomes realm whose paid mints the bot mints (uses the first --btcpay)")
    a = ap.parse_args()
    if a.reserve and not a.address:
        ap.error("--reserve needs --address")
    global ESPLORA, btc_tip_height, btc_hash_at, btc_header, btc_headers
    if a.network == "bitcoin-cash":
        if a.swap or a.wall or a.btcpay or a.gnomes:
            ap.error("nothing is paid with Bitcoin Cash yet: drop --swap, --wall, --btcpay and --gnomes")
        source = BitcoinCash()
        btc_tip_height, btc_hash_at, btc_header, btc_headers = source.tip, source.hash_at, source.header, source.headers
    else:
        ESPLORA = ESPLORA_BY_NETWORK[a.network]

    relay = Relay(a)
    log(f"relay bot for {a.pkgpath} on {a.chainid}, following {a.network if a.network == 'bitcoin-cash' else 'bitcoin ' + a.network}"
        + (f", settling {a.swap}" if a.swap else "") + (f", publishing {a.wall}" if a.wall else "") + (f", settling invoices of {', '.join(a.btcpay)}" if a.btcpay else ""))
    tried = set()
    while True:
        try:
            if below_reserve(relay, a):
                if a.once:
                    break
                time.sleep(a.interval)
                continue
            # Far behind, settle between batches: the relay keeps few blocks, and a payment must be claimed before its own is dropped.
            n = sync_once(relay, a, lambda: settle_all(relay, a, tried))
            settle_all(relay, a, tried)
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
