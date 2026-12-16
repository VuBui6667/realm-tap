#!/usr/bin/env python3
"""The agent desk: keeps GNOT for sale on btcswap at the market price, on a leash the chain holds.

The desk signs with a Gno.land session key, never the owner's key. The owner creates the session
once (`desk.py grant` prints the command); from then on the chain itself refuses anything but calls
to the swap realm, stops the desk at its spend limit and at its expiry, and the owner can revoke it
at any moment. Orders belong to the owner: their GNOT comes back to the owner, whatever the desk does.

A session cannot check arguments, so two rules are the desk's own: ask at least the policy's floor,
and have buyers pay only addresses from desk/payouts.<market>.txt, a list the owner made and anyone
can compare with the orders on chain. (One list per market: an address used on two would let one
bitcoin payment settle an order on each.) The spend limit is what bounds a desk that breaks them.

Gno.land mainnet has two markets: one paid in testnet bitcoin, and one paid in bitcoin (--btc). Each
gets a desk key of its own (--key) with its own session, so neither can use up the other's limit.

Each round:
  1. reads the session: live, and how much of its limit is left;
  2. reads GNOT and BTC prices from several exchanges, and holds if they disagree;
  3. ends expired reservations of its orders, unless the buyer paid in time and the swap can still
     release the GNOT, and withdraws orders that fell under the market;
  4. fills the empty rungs of the policy's ladder while the limit and the owner's balance allow.

Nothing is stored between rounds: the order book is the desk's memory. Standard library only.
"""
import argparse
import datetime
import json
import math
import os
import re
import statistics
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import btckeys  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OWNER = "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma"
NETWORKS = {
    "mainnet": ("https://rpc.gno.land:443", "gnoland-1"),
    "onyx": ("https://rpc.onyx.testnets.gno.land:443", "onyx-1"),
    "local": ("tcp://127.0.0.1:26657", "dev"),
}
GNOT = 1_000_000
MAX_DEPOSIT = 1_000_000       # ugnot of storage deposit one call may lock (an order takes about 0.36 GNOT)
CALL_RESERVE = 1_000_000      # ugnot of the session's limit kept back, to withdraw orders and end reservations
SIMULATED_GAS = 60_000_000    # ceiling for dry runs, which cost nothing
MAX_RELAY_LAG = 3 * 60 * 60   # btcswap refuses reservations past this, so posting would be pointless
# Most blocks each network's relay ever stores (keepWindow + pruneSlack): an older payment can't be claimed.
RELAY_KEEPS = {"mainnet": 32, "onyx": 176, "local": 176}
RELAY_KEEPS_BTC = 80


class Market:
    """What differs between the market paid in testnet bitcoin and the one paid in bitcoin (BTC)."""

    def __init__(self, network, btc=False):
        self.btc = btc
        self.bitcoin = "bitcoin-mainnet" if btc else "bitcoin-testnet4"  # as the swap names it
        self.swap = "bitcoin/btcswap" if btc else "testnet4/btcswap/v6"
        self.relay = "bitcoin/btcrelay" if btc else "testnet4/btcrelay/v2"
        self.esplora = "https://mempool.space/api" if btc else "https://mempool.space/testnet4/api"
        self.keeps = RELAY_KEEPS_BTC if btc else RELAY_KEEPS[network]
        self.policy = os.path.join(HERE, "policy.btc.json" if btc else "policy.json")
        self.payouts = os.path.join(HERE, f"payouts.{'btc' if btc else 'mainnet' if network == 'mainnet' else 'onyx'}.txt")

    def is_payout(self, address):
        return (btckeys.is_mainnet_address if self.btc else btckeys.is_testnet_p2wpkh)(address)

    def stranger(self):
        """An address nobody has the key of, for orders that are only simulated."""
        return btckeys.p2wpkh_address(btckeys.public_key(os.urandom(31).rjust(32, b"\1")), "bc" if self.btc else "tb")


OPEN, RESERVED = "open", "reserved"


def log(msg):
    print(datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), msg, flush=True)


# ---------- policy ----------

def load_policy(path):
    with open(path) as f:
        p = json.load(f)
    keys = {"spreads_pct", "order_gnot", "max_order_gnot", "min_sats_per_gnot", "reprice_below_pct",
            "reprice_above_pct", "keep_owner_gnot", "max_price_gap_pct"}
    if set(p) != keys:
        raise SystemExit(f"{path}: expected exactly the keys {sorted(keys)}")
    numbers = [p[k] for k in keys - {"spreads_pct"}] + p["spreads_pct"]
    if not p["spreads_pct"] or any(isinstance(n, bool) or not isinstance(n, (int, float)) or n < 0 for n in numbers):
        raise SystemExit(f"{path}: every value must be a number, zero or more")
    if not 1 <= p["order_gnot"] <= p["max_order_gnot"] <= 1000 or p["min_sats_per_gnot"] <= 0:
        raise SystemExit(f"{path}: order sizes must be 1 to 1000 GNOT and the floor above zero")
    return p


def load_payouts(path, market):
    with open(path) as f:
        rows = [line.split("#")[0].strip() for line in f]
    rows = [r for r in rows if r]
    bad = [r for r in rows if not market.is_payout(r)]
    if bad or len(set(rows)) != len(rows):
        raise SystemExit(f"{path}: not a list of distinct {'bc1' if market.btc else 'testnet4 tb1q'} addresses: {bad[:3]}")
    return rows


# ---------- prices ----------

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "realm-tap-desk"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)


def _kraken(j):
    ticker = next(iter(j["result"].values()))
    return (float(ticker["a"][0]) + float(ticker["b"][0])) / 2


GNOT_USD = {
    "kucoin": ("https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=GNOT-USDT",
               lambda j: (float(j["data"]["bestBid"]) + float(j["data"]["bestAsk"])) / 2),
    "kraken": ("https://api.kraken.com/0/public/Ticker?pair=GNOTUSD", _kraken),
    "mexc": ("https://api.mexc.com/api/v3/ticker/bookTicker?symbol=GNOTUSDT",
             lambda j: (float(j["bidPrice"]) + float(j["askPrice"])) / 2),
    "htx": ("https://api.huobi.pro/market/detail/merged?symbol=gnotusdt",
            lambda j: (j["tick"]["bid"][0] + j["tick"]["ask"][0]) / 2),
}
BTC_USD = {
    "mempool": ("https://mempool.space/api/v1/prices", lambda j: float(j["USD"])),
    "coinbase": ("https://api.coinbase.com/v2/prices/BTC-USD/spot", lambda j: float(j["data"]["amount"])),
    "kraken": ("https://api.kraken.com/0/public/Ticker?pair=XBTUSD", _kraken),
}


class Hold(Exception):
    """A reason not to trade this round."""


def agreed(name, quotes, max_gap_pct):
    """Median of the quotes: at least two, and all within max_gap_pct of it."""
    good = {k: v for k, v in quotes.items() if v is not None and math.isfinite(v) and v > 0}
    if len(good) < 2:
        raise Hold(f"{name}: only {len(good)} price source answered")
    mid = statistics.median(good.values())
    if any(abs(v - mid) / mid * 100 > max_gap_pct for v in good.values()):
        raise Hold(f"{name}: sources disagree by more than {max_gap_pct}%: {good}")
    return mid


def quotes(sources, fetch=get_json):
    out = {}
    for name, (url, read) in sources.items():
        try:
            out[name] = read(fetch(url))
        except Exception:  # one exchange down or changed: the others decide
            out[name] = None
    return out


def market_rate(policy, fetch=get_json):
    """Market price in satoshis per GNOT."""
    gnot = agreed("GNOT/USD", quotes(GNOT_USD, fetch), policy["max_price_gap_pct"])
    btc = agreed("BTC/USD", quotes(BTC_USD, fetch), policy["max_price_gap_pct"])
    return gnot / btc * 1e8, gnot, btc


# ---------- bitcoin ----------

def paid_in_time(order, tip, market, fetch=get_json):
    """The payment that can still release an order whose reservation the swap calls expired, or None.

    The swap ends a reservation early once the relay has pruned the block it started at, even when the
    buyer paid in time and only the confirmations are missing. Until somebody calls Expire the payment
    still counts, so the desk must not. The rule is the swap's own for that case: mined within the
    window, counted in heights. A payment not in a block yet could make the next one at best.
    """
    r = order["reservation"]
    for tx in fetch(f"{market.esplora}/address/{order['btc_address']}/txs"):
        if sum(o["value"] for o in tx["vout"] if o.get("scriptpubkey_address") == order["btc_address"].lower()) != r["sats"]:
            continue
        height = tx["status"]["block_height"] if tx["status"]["confirmed"] else tip + 1
        if r["after"] < height <= r["after"] + r["window"] and tip - height < market.keeps:
            return tx["txid"]
    return None


# ---------- decisions (pure) ----------

def rate(order):
    return order["price_sats"] / (order["ugnot"] / GNOT)


def new_order(policy, market, spread_pct, min_price_sats):
    """(ugnot, sats) for one rung, rounded in the owner's favour; None when it cannot be posted."""
    ask = market * (1 + spread_pct / 100)
    if ask < policy["min_sats_per_gnot"]:
        return None  # the market is under the owner's floor
    gnot = max(policy["order_gnot"], math.ceil(min_price_sats / ask))
    if gnot > policy["max_order_gnot"]:
        return None  # GNOT is so cheap that the swap's minimum price needs a bigger order than allowed
    return int(gnot * GNOT), math.ceil(ask * gnot)


def plan(policy, market, mine, budget, owner_ugnot, free_payouts, min_price_sats):
    """What to do with the book: (ids to withdraw, [(ugnot, sats, address)] to post, notes).

    budget is what the session may still spend. Withdrawing an order returns its GNOT to the owner but
    not to the budget (the chain counts what left, not what came back), so an order that is merely
    dear is replaced only when the budget covers the new one. A cheap order is always withdrawn.
    """
    withdraw, post, notes = [], [], []
    left = [o for o in mine if o["status"] == OPEN]
    low = max(market * (1 - policy["reprice_below_pct"] / 100), policy["min_sats_per_gnot"])
    for o in [o for o in left if rate(o) < low]:
        withdraw.append(o["id"])
        left.remove(o)
        notes.append(f"order {o['id']} asks {rate(o):.1f} sats/GNOT, under {low:.1f}: withdrawing")

    addresses = list(free_payouts)
    spend = budget - CALL_RESERVE
    room = owner_ugnot - policy["keep_owner_gnot"] * GNOT
    for spread in sorted(policy["spreads_pct"]):
        target = market * (1 + spread / 100)
        near = min(left, key=lambda o: abs(rate(o) - target), default=None)
        dear = near is not None and rate(near) > target * (1 + policy["reprice_above_pct"] / 100)
        if near is not None:
            left.remove(near)
            if not dear:
                continue
        order = new_order(policy, market, spread, min_price_sats)
        if order is None:
            notes.append(f"rung +{spread}%: the market ({market:.1f} sats/GNOT) does not fit the policy")
            continue
        cost = order[0] + MAX_DEPOSIT
        back = near["ugnot"] if dear else 0
        if cost > spend:
            notes.append(f"rung +{spread}%: needs up to {cost / GNOT:g} GNOT, the session has {max(spend, 0) / GNOT:g} to spend")
        elif cost > room + back:
            notes.append(f"rung +{spread}%: would leave the owner under {policy['keep_owner_gnot']:g} GNOT")
        elif not addresses:
            notes.append("no unused Bitcoin address left in the payouts file")
        else:
            if dear:
                withdraw.append(near["id"])
                notes.append(f"order {near['id']} asks {rate(near):.1f} sats/GNOT, market is {market:.1f}: repricing")
            post.append((*order, addresses.pop(0)))
            spend -= cost
            room += back - cost
    return withdraw, post, notes


def session_budget(session, now):
    """ugnot the session may still spend (0 when it expired)."""
    base = session["BaseSessionAccount"]
    expires = int(base.get("expires_at") or 0)
    if expires and now >= expires:
        return 0
    period = int(base.get("spend_period") or 0)
    used = ugnot(base.get("spend_used"))
    if period and now >= int(base.get("spend_reset") or 0) + period:
        used = 0
    return max(0, ugnot(base.get("spend_limit")) - used)


def ugnot(coins):
    m = re.search(r"(?:^|,)(\d+)ugnot(?:,|$)", coins or "")
    return int(m.group(1)) if m else 0


# ---------- chain ----------

class Refused(Exception):
    pass


class Chain:
    def __init__(self, a):
        self.a = a
        self.remote, self.chainid = NETWORKS[a.network]

    def _run(self, cmd, stdin="", timeout=180):
        p = subprocess.run([self.a.gnokey, *cmd], input=stdin, capture_output=True, text=True, timeout=timeout)
        return p.returncode, p.stdout + p.stderr

    def query(self, path, data=None):
        _, out = self._run(["query", path, *(["-data", data] if data else []), "-remote", self.remote], timeout=60)
        m = re.search(r"^data: (.*)\Z", out, re.M | re.S)
        if not m:
            raise RuntimeError(f"query {path}: {out[-300:]}")
        return m.group(1).strip()

    def view(self, expr):
        """A JSON string a swap function returns."""
        m = re.fullmatch(r'\((".*") string\)', self.query("vm/qeval", f"{self.a.swap}.{expr}"), re.S)
        if not m:
            raise RuntimeError(f"unexpected reply to {expr}")
        return json.loads(json.loads(m.group(1)))

    def orders(self):
        return self.view('OrdersJSON("",100)')

    def config(self):
        return self.view("ConfigJSON()")

    def balance(self):
        return ugnot(self.query(f"bank/balances/{self.a.owner}").strip('"'))

    def key(self):
        """(address, public key) of the desk's own key."""
        code, out = self._run(["list", "-home", self.a.home])
        m = re.search(rf" {re.escape(self.a.key)} \(local\) - addr: (g1\w+) pub: (gpub1\w+)", out)
        if code or not m:
            raise SystemExit(f"no key {self.a.key} in {self.a.home}; run: desk.py keygen")
        return m.group(1), m.group(2)

    def session(self):
        address, _ = self.key()
        for s in json.loads(self.query(f"auth/accounts/{self.a.owner}/sessions")) or []:
            if s["BaseSessionAccount"]["BaseAccount"]["address"] == address:
                return s
        return None

    def tx(self, kind, args, gas, simulate, master=True, last=()):
        cmd = ["maketx", kind, *args, "-gas-wanted", str(gas), "-gas-fee", f"{gas // 1000 + 1}ugnot", "-broadcast",
               "-simulate", simulate, "-chainid", self.chainid, "-remote", self.remote, "-home", self.a.home,
               "-insecure-password-stdin", *(["-master", self.a.owner] if master else []), self.a.key, *last]
        code, out = self._run(cmd, "\n")
        used = re.search(r"GAS USED:\s+(\d+)", out)
        if code or not used or int(used.group(1)) == 0:
            why = re.findall(r"^Data: (.+)$", out, re.M) or [out.strip()[-200:]]
            raise Refused(re.sub(r"\s+", " ", why[0])[:200])
        tx_hash = re.search(r"TX HASH:\s+(\S+)", out)
        value = re.search(r"^\((\d+) uint64\)", out, re.M)
        return int(used.group(1)), tx_hash and tx_hash.group(1), value and int(value.group(1))

    def call(self, func, args, send=0):
        params = ["-pkgpath", self.a.swap, "-func", func, "-max-deposit", f"{MAX_DEPOSIT}ugnot"]
        for x in args:
            params += ["-args", str(x)]
        if send:
            params += ["-send", f"{send}ugnot"]
        used, _, _ = self.tx("call", params, SIMULATED_GAS, "only")  # learn the gas first; costs nothing
        return self.tx("call", params, int(used * 1.3) + 1_000_000, "skip")


# ---------- one round ----------

def run_round(chain, policy, payouts, now=time.time, fetch=get_json):
    session = chain.session()
    budget = session_budget(session, now()) if session else 0
    if not session or chain.a.allow not in (session.get("allow_paths") or []) or budget <= 0:
        log("no live session (not granted, expired, revoked or used up): doing nothing")
        return
    cfg = chain.config()
    if cfg["network"] != chain.a.market.bitcoin:
        raise Hold(f"the swap takes {cfg['network']}, not {chain.a.market.bitcoin}")
    market, gnot, btc = market_rate(policy, fetch)
    orders = chain.orders()
    mine = [o for o in orders if o["seller"] == chain.a.owner and o["btc_address"] in payouts]
    log(f"GNOT ${gnot:.5f}, BTC ${btc:,.0f}: market {market:.1f} sats/GNOT; {budget / GNOT:g} GNOT of the session left; "
        f"orders open {sum(o['status'] == OPEN for o in mine)}, reserved {sum(o['status'] == RESERVED for o in mine)}")

    for o in mine:
        if o["status"] == RESERVED and o["reservation"]["expirable"]:
            try:
                paid = paid_in_time(o, cfg["relay_tip"], chain.a.market, fetch)
            except Exception as e:  # not knowing is no reason to take a deposit; the next round asks again
                log(f"order {o['id']}: could not look for its payment, so the reservation stays: {e}")
                continue
            if paid:
                log(f"order {o['id']}: paid in time by {paid}, waiting for confirmations; the reservation stays")
                continue
            try:
                _, tx, _ = chain.call("Expire", [o["id"]])
                log(f"order {o['id']}: not paid in time; reservation ended, deposit kept {tx}")
            except Refused as e:
                log(f"order {o['id']}: could not end the reservation: {e}")

    taken = {o["btc_address"] for o in orders}
    free = [p for p in payouts if p not in taken]
    if now() - cfg["relay_tip_time"] > MAX_RELAY_LAG:
        log("the Bitcoin relay is behind, so nobody could reserve: posting nothing")
        budget = 0
    withdraw, post, notes = plan(policy, market, mine, budget, chain.balance(), free, cfg["min_price_sats"])
    for n in notes:
        log(n)
    for oid in withdraw:
        try:
            _, tx, _ = chain.call("CancelOrder", [oid])
            log(f"order {oid}: withdrawn {tx}")
        except Refused as e:
            log(f"order {oid}: not withdrawn, probably just reserved: {e}")
    for amount, sats, address in post:
        try:
            _, tx, oid = chain.call("CreateOrder", [sats, address], amount)
            log(f"posted order {oid}: {amount / GNOT:g} GNOT for {sats} sats to {address} {tx}")
        except Refused as e:
            log(f"order refused: {e}")
            return


# ---------- commands ----------

def cmd_run(a, chain):
    policy, payouts = load_policy(a.policy), load_payouts(a.payouts, a.market)
    log(f"desk key {chain.key()[0]} for owner {a.owner} on {chain.chainid}, selling for {'bitcoin (BTC)' if a.btc else 'testnet bitcoin'}")
    until = time.time() + a.minutes * 60
    while True:
        try:
            run_round(chain, policy, payouts)
        except Hold as e:
            log(f"holding: {e}")
        except Exception as e:
            log(f"round failed: {e}")
            if a.once:
                return 1
        if a.once or (a.minutes and time.time() + a.interval > until):
            return 0
        time.sleep(a.interval)


def cmd_keygen(a, chain):
    os.makedirs(a.home, mode=0o700, exist_ok=True)
    code, out = chain._run(["list", "-home", a.home])
    if f" {a.key} (local)" not in out:
        code, _ = chain._run(["add", "-home", a.home, "-insecure-password-stdin", a.key], "\n\n")
        if code:
            raise SystemExit("gnokey could not make the key")  # its output holds the mnemonic: never print it
    print("Desk key:", *chain.key())
    print("It holds no GNOT and can do nothing until the owner grants it a session (desk.py grant).")


def cmd_grant(a, chain):
    _, pub = chain.key()
    print("The owner runs this once, with their own key. It lets the desk call the swap and nothing else,")
    print(f"spend at most {a.limit:g} GNOT in all, for {a.expires}:\n")
    print(f"{a.gnokey} maketx session create -pubkey {pub} -allow-paths {a.allow} "
          f"-spend-limit {int(a.limit * GNOT)}ugnot -expires-at {a.expires} "
          f"-gas-wanted 5000000 -gas-fee 5001ugnot -broadcast -chainid {chain.chainid} -remote {chain.remote} {a.owner_key}\n")
    print("To end it at any moment:\n")
    print(f"{a.gnokey} maketx session revoke -pubkey {pub} -gas-wanted 5000000 -gas-fee 5001ugnot "
          f"-broadcast -chainid {chain.chainid} -remote {chain.remote} {a.owner_key}")


def cmd_payouts(a, chain):
    if a.btc:
        raise SystemExit("This makes testnet4 keys only. For BTC, take receive addresses from your own wallet and put them in "
                         f"{a.payouts}, one per line. Never paste a key or a recovery phrase there.")
    if os.path.exists(a.secrets):
        raise SystemExit(f"{a.secrets} exists: not overwriting keys")
    keys = [btckeys.new_key() for _ in range(a.count)]
    fd = os.open(a.secrets, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write("Realm Tap desk payouts (Bitcoin TESTNET4 only). Keep private.\n\n")
        for address, key in keys:
            f.write(f"address: {address}\ndescriptor: wpkh({key})\n\n")
    with open(a.payouts, "a") as f:
        f.writelines(address + "\n" for address, _ in keys)
    print(f"{a.count} addresses added to {a.payouts}; their keys are in {a.secrets}")


def cmd_status(a, chain):
    session, payouts = chain.session(), load_payouts(a.payouts, a.market)
    if session:
        base = session["BaseSessionAccount"]
        end = int(base.get("expires_at") or 0)
        print(f"Session: {session_budget(session, time.time()) / GNOT:g} of {ugnot(base['spend_limit']) / GNOT:g} GNOT left, "
              f"ends {datetime.datetime.fromtimestamp(end, datetime.timezone.utc) if end else 'never'}")
        print("May call:", ", ".join(session.get("allow_paths") or []))
    else:
        print("Session: none")
    print(f"Owner balance: {chain.balance() / GNOT:g} GNOT")
    for o in chain.orders():
        if o["seller"] == a.owner and o["btc_address"] in payouts:
            print(f"  #{o['id']} {o['status']}: {o['ugnot'] / GNOT:g} GNOT for {o['price_sats']} sats ({rate(o):.1f} sats/GNOT)")


def attacks(a, chain):
    """(what a stolen desk key would try, transaction kind, arguments, what follows the key name, signs for the owner?)."""
    me = chain.key()[0]
    session = chain.session()
    over = (session_budget(session, time.time()) if session else 0) + GNOT
    relay = f"gno.land/r/{a.owner}/{a.market.relay}"
    code = os.path.join(HERE, "testdata", "run.gno")
    sell = ["-pkgpath", a.swap, "-func", "CreateOrder", "-args", "10000", "-args", a.market.stranger()]
    return [
        ("send the owner's GNOT to itself", "send", ["-to", me, "-send", "1ugnot"], (), True),
        ("call another realm as the owner", "call", ["-pkgpath", relay, "-func", "SubmitHeaders", "-args", "1", "-args", "00"], (), True),
        ("run its own code as the owner", "run", [], (code,), True),
        ("spend more than its limit", "call", [*sell, "-send", f"{over}ugnot", "-max-deposit", f"{MAX_DEPOSIT}ugnot"], (), True),
        ("sell with its own account, without the owner", "call", [*sell, "-send", "1000000ugnot"], (), False),
    ]


def cmd_guardrails(a, chain):
    """Tries what the session forbids. Simulated only: nothing is broadcast and no gas is spent."""
    if not chain.session():
        raise SystemExit("no session: grant one first, or every refusal would prove nothing")
    # The control: the same order within the limit must pass, so the refusals below are the session's doing.
    control = ["-pkgpath", a.swap, "-func", "CreateOrder", "-args", "10000", "-args", a.market.stranger(),
               "-send", f"{GNOT}ugnot", "-max-deposit", f"{MAX_DEPOSIT}ugnot"]
    try:
        chain.tx("call", control, SIMULATED_GAS, "only")
        print("allowed  sell 1 GNOT on the swap, as it should be")
    except Refused as e:
        raise SystemExit(f"even a permitted order is refused ({e}): the limit is probably used up, so this run proves nothing")
    failed = 0
    for what, kind, args, last, master in attacks(a, chain):
        try:
            chain.tx(kind, args, SIMULATED_GAS, "only", master, last)
            failed += 1
            print(f"ALLOWED  {what}")
        except Refused as e:
            print(f"refused  {what}: {e}")
    return 1 if failed else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("command", choices=["keygen", "payouts", "grant", "run", "status", "guardrails"])
    ap.add_argument("--network", choices=NETWORKS, default="mainnet")
    ap.add_argument("--gnokey", default="gnokey")
    ap.add_argument("--home", default=os.path.expanduser("~/.realm-tap/desk"), help="keybase of the desk's own key")
    ap.add_argument("--key", default="desk")
    ap.add_argument("--owner", default=OWNER, help="account the orders belong to")
    ap.add_argument("--owner-key", default="<owner-key>", help="grant: name of the owner's key in the printed command")
    ap.add_argument("--btc", action="store_true", help="the market on Gno.land mainnet that is paid in bitcoin (BTC), not testnet bitcoin")
    ap.add_argument("--swap", help="swap realm (default: the owner's testnet4/btcswap/v6, or bitcoin/btcswap with --btc)")
    ap.add_argument("--policy", help="the owner's rules (default: desk/policy.json, or policy.btc.json with --btc)")
    ap.add_argument("--payouts", help="list of Bitcoin addresses (default: desk/payouts.<network>.txt, or payouts.btc.txt with --btc)")
    ap.add_argument("--secrets", help="payouts: where the private keys go (default: ~/.realm-tap/desk-btc-keys.<network>.txt)")
    ap.add_argument("--count", type=int, default=40)
    ap.add_argument("--limit", type=float, default=50, help="grant: GNOT the desk may spend in all")
    ap.add_argument("--expires", default="14d", help="grant: how long the session lives")
    ap.add_argument("--once", action="store_true", help="run: one round, then exit")
    ap.add_argument("--interval", type=int, default=300, help="run: seconds between rounds")
    ap.add_argument("--minutes", type=float, default=0, help="run: stop after this long (0: never)")
    a = ap.parse_args(argv)
    if a.btc and a.network == "onyx":
        ap.error("only Gno.land mainnet has a market paid in BTC")
    a.market = Market(a.network, a.btc)
    a.swap = a.swap or f"gno.land/r/{a.owner}/{a.market.swap}"
    a.allow = f"vm/exec:{a.swap}"
    a.policy, a.payouts = a.policy or a.market.policy, a.payouts or a.market.payouts
    a.secrets = a.secrets or os.path.expanduser(f"~/.realm-tap/desk-btc-keys.{a.network}.txt")
    return globals()[f"cmd_{a.command}"](a, Chain(a)) or 0


if __name__ == "__main__":
    sys.exit(main())
