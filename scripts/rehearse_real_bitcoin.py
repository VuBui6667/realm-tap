"""Rehearse the real-bitcoin deployment on a local Gno.land chain, with live Bitcoin and no money.

It takes two payments other people made in one of Bitcoin's newest blocks (one of exactly a gnome's
price), deploys the relay, the market, btcpay, the wall and Sats Gnomes with scripts/deploy_onyx.sh as if those
payments' addresses were ours, relays headers up to the block before, opens a mint and a wall
post for exactly those amounts, and reserves an order for GNOT that the gnome's payment fits too
(the market keeps its own books). Then the real relay bot runs once against the live Bitcoin network:
it must relay the missing blocks, find the payments, prove them, mint the gnome, publish the post
and release the GNOT to the buyer. Last it prints what the deployment cost.

Only for a throwaway local chain: the addresses belong to strangers.

Usage: python3 rehearse_real_bitcoin.py GNOKEY KEYBASE_HOME KEY [REMOTE] [CHAINID]
  KEY needs an empty password and about 250 GNOT on that chain. The buyer is a key the script makes.
"""
import hashlib
import json
import os
import re
import struct
import subprocess
import sys
import time
from types import SimpleNamespace

import relay_bot as bot

GNOKEY, HOME, KEY = sys.argv[1:4]
REMOTE = sys.argv[4] if len(sys.argv) > 4 else "http://127.0.0.1:26657"
CHAINID = sys.argv[5] if len(sys.argv) > 5 else "dev"
if not re.match(r"(http|tcp)://(127\.0\.0\.1|localhost)[:/]", REMOTE):
    sys.exit("local chains only")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GNOME_PRICE = 3_000
CHECKPOINT = int(re.search(r"checkpointHeight = (\d+)", open(f"{ROOT}/gno/r/btcrelay/networks/mainnet-gnoland.gno.txt").read()).group(1))


def find_payments():
    """A block with two suitable payments in different transactions, newest block first."""
    tip = bot.btc_tip_height()
    for height in range(tip - 1, tip - 7, -1):  # one block on top: the market waits for 2 confirmations
        block, gnome, wall, start = bot.btc_hash_at(height), None, None, 0
        count = json.loads(bot.esplora(f"/block/{block}"))["tx_count"]
        while start < count and not (gnome and wall):
            for tx in json.loads(bot.esplora(f"/block/{block}/txs/{start}")):
                for o in tx["vout"]:
                    to = o.get("scriptpubkey_address", "")
                    if not to.startswith("bc1") or sum(q["value"] for q in tx["vout"] if q.get("scriptpubkey_address") == to) != o["value"]:
                        continue
                    found = (to, o["value"], tx["txid"])
                    if o["value"] == GNOME_PRICE and not gnome and (not wall or wall[2] != tx["txid"]):
                        gnome = found
                    elif GNOME_PRICE < o["value"] <= 10_000 and not wall and (not gnome or gnome[2] != tx["txid"]):
                        wall = found
            start += 25
            time.sleep(0.15)
        if gnome and wall and gnome[0] != wall[0]:
            return height, gnome, wall
        print(f"block {height}: no pair of payments to use, trying the one before")
    sys.exit("no suitable payments in the last blocks; run it again after the next block")


def headers(first, last):
    """Raw headers first..last, 15 per request (mempool.space's block list), each hash checked."""
    raw, h = {}, last
    while h >= first:
        for b in json.loads(bot.esplora(f"/v1/blocks/{h}")):
            header = struct.pack("<i", b["version"]) + bytes.fromhex(b["previousblockhash"])[::-1] + \
                bytes.fromhex(b["merkle_root"])[::-1] + struct.pack("<III", b["timestamp"], b["bits"], b["nonce"])
            assert hashlib.sha256(hashlib.sha256(header).digest()).digest()[::-1].hex() == b["id"]
            raw[b["height"]] = header.hex()
        h = min(raw) - 1
        time.sleep(0.2)
    return [raw[h] for h in range(first, last + 1)]


def balance(relay, addr):
    return relay.balance_ugnot(addr) / 1e6


def reserve_order(relay, args, swap, paid):
    """Sell 20 GNOT for what that payment sent, and reserve it with a fresh account. Returns the buyer."""
    key = f"buyer{int(time.time())}"
    subprocess.run([GNOKEY, "add", key, "-home", HOME, "-insecure-password-stdin"], input="\n\n", capture_output=True, text=True)
    listing = subprocess.run([GNOKEY, "list", "-home", HOME], capture_output=True, text=True).stdout
    buyer = re.search(rf"{key} \(local\) - addr: (g1[a-z0-9]+)", listing).group(1)
    sent = subprocess.run([GNOKEY, "maketx", "send", "-to", buyer, "-send", "8000000ugnot", "-gas-fee", "20000ugnot", "-gas-wanted", "2000000",
                           "-broadcast", "-chainid", CHAINID, "-remote", REMOTE, "-home", HOME, "-insecure-password-stdin", KEY],
                          input="\n", capture_output=True, text=True)
    assert "OK!" in sent.stdout, sent.stdout + sent.stderr
    call(KEY, swap, "CreateOrder", [10_001, paid[0]], "20000000ugnot", refused="price above the maximum")
    call(KEY, swap, "CreateOrder", [9_000, paid[0]], "100000001ugnot", refused="order above the maximum")
    call(KEY, swap, "CreateOrder", [paid[1] - 1, paid[0]], "20000000ugnot")  # the first reservation asks one sat more
    call(key, swap, "Reserve", [1], "1000000ugnot")
    call(KEY, swap, "CancelOrder", [1], refused="not open")
    print("   order of 20 GNOT reserved; one for 10,001 sats and one of over 100 GNOT were refused")
    return buyer


def call(key, pkg, func, args, send=None, refused=None):
    """One call signed by key; with refused, it must fail with that message."""
    cmd = [GNOKEY, "maketx", "call", "-pkgpath", pkg, "-func", func, *(x for a in args for x in ("-args", str(a))), *(("-send", send) if send else ()),
           "-gas-wanted", "100000000", "-gas-fee", "100000ugnot", "-broadcast", "-chainid", CHAINID, "-remote", REMOTE, "-home", HOME, "-insecure-password-stdin", key]
    for attempt in range(4):
        p = subprocess.run(cmd, input="\n", capture_output=True, text=True)
        out = p.stdout + p.stderr
        if "nauthorized" not in out:
            break
        time.sleep(3)  # signed right after the last transaction: the sequence was stale
    assert (refused in out) if refused else ("OK!" in out), f"{func}{args}: {out[-600:]}"


def main():
    height, gnome, wall = find_payments()
    print(f"1. block {height}: {gnome[1]} sats ({gnome[2][:12]}…) for the gnome, {wall[1]} sats ({wall[2][:12]}…) for the wall")

    listing = subprocess.run([GNOKEY, "list", "-home", HOME], capture_output=True, text=True).stdout
    addr = re.search(rf"{re.escape(KEY)} \(local\) - addr: (g1[a-z0-9]+)", listing).group(1)
    v = f"rehearsal{int(time.time())}"
    ns = f"gno.land/r/{addr}/{v}"
    args = SimpleNamespace(gnokey=GNOKEY, home=HOME, key=KEY, remote=REMOTE, chainid=CHAINID, pkgpath=f"{ns}/btcrelay")
    relay = bot.Relay(args)
    start = balance(relay, addr)
    env = {**os.environ, "GNOKEY": GNOKEY, "REMOTE": REMOTE, "CHAINID": CHAINID, "GNOKEY_EMPTY_PASSWORD": "1",
           "NETWORK": "mainnet-gnoland", "SPV": f"{v}/btcspv", "REALM": f"{v}/btcrelay", "PAY": f"{v}/btcpay",
           "WALL": f"{v}/btcwall", "SWAP": f"{v}/btcswap", "GNOMES": f"{v}/btcgnomes", "WALL_PAY_TO": wall[0], "GNOMES_PAY_TO": gnome[0]}
    p = subprocess.run(["bash", f"{ROOT}/scripts/deploy_onyx.sh", KEY, HOME], env=env, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit(f"deploy failed:\n{p.stdout[-3000:]}{p.stderr[-1000:]}")
    for name, gas, size in re.findall(r"== addpkg \S+/(\w+)\n.*?GAS USED:\s+(\d+).*?STORAGE DELTA:\s+(\d+)", p.stdout, re.S):
        print(f"   {name:10s} gas {int(gas) / 1e6:6.1f}M  deposit {int(size) * 100 / 1e6:6.2f} GNOT")
    deployed = balance(relay, addr)
    print(f"2. deployed for {start - deployed:.2f} GNOT (fees and deposit)")

    missing, parent = headers(CHECKPOINT + 1, height - 1), CHECKPOINT
    while parent < height - 1:
        end = min(height - 1, parent + 50)
        gas = relay.submit(parent, missing[parent - CHECKPOINT:end - CHECKPOINT])
        print(f"   headers to {end}: {gas / 1e6:.1f}M gas", flush=True)
        parent = end
    synced = balance(relay, addr)
    low, tip = relay.window()
    print(f"3. relayed to {tip}, keeping {tip - low + 1} blocks, for {deployed - synced:.2f} GNOT")

    relay.call(f"{ns}/btcgnomes", "Mint", [], 300_000_000, 5_000_000)
    relay.call(f"{ns}/btcwall", "Post", ["rehearsal", wall[1]], 300_000_000, 5_000_000)
    try:
        relay.call(f"{ns}/btcpay", "Open", [gnome[0], 10_001, "too much", 1], 300_000_000, 5_000_000)
        sys.exit("an invoice above the cap was accepted")
    except RuntimeError:
        print("4. mint and post opened; an invoice of 10,001 sats was refused")
    buyer = reserve_order(relay, args, f"{ns}/btcswap", gnome)

    out = subprocess.run([sys.executable, f"{ROOT}/scripts/relay_bot.py", "--once", "--network", "mainnet", "--key", KEY, "--home", HOME,
                          "--gnokey", GNOKEY, "--remote", REMOTE, "--chainid", CHAINID, "--pkgpath", f"{ns}/btcrelay",
                          "--btcpay", f"{ns}/btcpay", "--wall", f"{ns}/btcwall", "--swap", f"{ns}/btcswap", "--gnomes", f"{ns}/btcgnomes"],
                         capture_output=True, text=True, env={k: x for k, x in os.environ.items() if k != "GH_TOKEN"})
    print("5. the relay bot:\n" + "".join(f"   {line}\n" for line in out.stdout.splitlines()), end="")

    invoice = json.loads(relay.qeval_string(f"{ns}/btcpay", "InvoiceJSON(1)"))
    post = json.loads(relay.qeval_string(f"{ns}/btcwall", 'PostsJSON("", 1)'))[0]
    assert invoice["status"] == "paid" and invoice["paid_tx"] == gnome[2], invoice
    assert post["status"] == "paid" and post["paid_tx"] == wall[2], post
    owner = re.search(r'"(g1[a-z0-9]+)"', subprocess.run(
        [GNOKEY, "query", "vm/qeval", "-data", f'{ns}/btcgnomes.OwnerOf("1")', "-remote", REMOTE], capture_output=True, text=True).stdout)
    assert owner and owner.group(1) == addr, "the gnome is not the buyer's"
    print(f"6. gnome #1 minted and post #1 up, both proven by the real Bitcoin block {height}")
    order = json.loads(relay.qeval_string(f"{ns}/btcswap", "OrderJSON(1)"))
    assert order["status"] == "filled" and order["filled_tx"] == gnome[2], order
    got = balance(relay, buyer)
    assert got > 20, f"the buyer holds {got} GNOT"
    print(f"7. order #1 filled: the buyer's 20 GNOT and deposit arrived ({got:.2f} GNOT)")
    print(f"Total: {start - balance(relay, addr):.2f} GNOT")


if __name__ == "__main__":
    main()
