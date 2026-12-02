"""End-to-end run of a GNOT <-> BTC swap on a local gnodev chain, with a real Bitcoin payment.

Replays a real mainnet transaction (block 977780) as the buyer's payment:
relay headers up to 977775, seller creates an order paid to the transaction's P2WPKH output,
buyer reserves, relay headers up to 977800, a third party claims with the real proof.

Usage: python3 e2e_local.py GNOKEY KEYBASE_HOME HEADERS_JSON TXS_JSON
Keys "test1" (seller) and "buyer" must exist with empty passwords and be funded.
"""
import json
import re
import subprocess
import sys

gnokey, home, headers_json, txs_json = sys.argv[1:5]
REMOTE = "tcp://127.0.0.1:26657"
RELAY = "gno.land/r/orangetap/btcrelay"
SWAP = "gno.land/r/orangetap/btcswap"

headers = {h["height"]: h["header"] for h in json.load(open(headers_json))["headers"]}
txs = json.load(open(txs_json))
pay = txs["txs"]["p2wpkh"]
out = [o for o in pay["outputs"] if o["type"] == "v0_p2wpkh"][0]


def call(key, pkg, fn, args, send=None, gas=800_000_000):
    cmd = [gnokey, "maketx", "call", "-pkgpath", pkg, "-func", fn]
    for a in args:
        cmd += ["-args", str(a)]
    if send:
        cmd += ["-send", send]
    cmd += ["-gas-wanted", str(gas), "-gas-fee", f"{gas // 1000}ugnot", "-max-deposit", "100000000ugnot",
            "-broadcast", "-chainid", "dev", "-remote", REMOTE, "-home", home, "-insecure-password-stdin", key]
    p = subprocess.run(cmd, input="\n", capture_output=True, text=True)
    o = p.stdout + p.stderr
    g = re.search(r"GAS USED:\s+(\d+)", o)
    if p.returncode != 0 or not g:
        raise SystemExit(f"{fn} failed: {' '.join(re.findall(r'Data: .*|btcswap: .*|btcrelay: .*', o))[:300]}")
    res = re.search(r"^\((.*)\)\s*$", o, re.M)
    print(f"  {fn:14s} by {key:6s} gas {int(g.group(1)) / 1e6:6.1f}M  {res.group(1) if res else ''}")
    return res.group(1) if res else ""


def query(path, data):
    p = subprocess.run([gnokey, "query", path, "-data", data, "-remote", REMOTE], capture_output=True, text=True)
    return p.stdout


def ugnot(addr):
    m = re.search(r'"(\d+)ugnot"', subprocess.run([gnokey, "query", f"bank/balances/{addr}", "-remote", REMOTE],
                                                  capture_output=True, text=True).stdout)
    return int(m.group(1)) if m else 0


def relay(parent, upto):
    call("test1", RELAY, "SubmitHeaders", [parent, "".join(headers[h] for h in range(parent + 1, upto + 1))])


addr_of = lambda k: re.search(rf"{k} \(local\) - addr: (g1[a-z0-9]+)",
                              subprocess.run([gnokey, "list", "-home", home], capture_output=True, text=True).stdout).group(1)
buyer = addr_of("buyer")

print("1. relay Bitcoin headers 977761-977775 (payment block 977780 not mined yet)")
relay(977760, 977775)
print("2. seller locks 10 GNOT, asks", out["value"] - 1, "sats at", out["address"])
oid = call("test1", SWAP, "CreateOrder", [out["value"] - 1, out["address"]], send="10000000ugnot").split()[0]
print("3. buyer reserves with 1 GNOT deposit")
sats = call("buyer", SWAP, "Reserve", [oid], send="1000000ugnot").split()[0]
assert int(sats) == out["value"], (sats, out["value"])
print(f"   buyer must pay exactly {sats} sats -> the real tx {pay['txid'][:16]}… pays exactly that")
print("4. relay headers 977776-977800 (payment now has 21 confirmations)")
relay(977775, 977800)
before = ugnot(buyer)
print("5. a third party (seller's key) submits the real payment proof")
call("test1", SWAP, "Claim", [oid, pay["raw"], txs["height"], "".join(pay["merkle"]), pay["pos"]])
after = ugnot(buyer)
print(f"   buyer balance +{(after - before) / 1e6} GNOT (10 GNOT order + 1 GNOT deposit back)")
assert after - before == 11_000_000
page = query("vm/qrender", f"{SWAP}:order/{oid}")
print("6. order page:", " | ".join(l for l in page.splitlines() if l.startswith(("# Order", "**Paid"))))
