"""Submit fetched Bitcoin headers to a btcrelay realm in batches and record gas.

Headers at or below the realm's current tip are skipped by the realm itself,
so the script can be re-run safely.

Examples:
  # local gnodev, test1 key with empty password
  python3 relay_headers.py headers.json --gnokey gnokey --home ~/gnohome

  # Onyx, typing the key password at each prompt
  python3 relay_headers.py headers.json --key mykey --pkgpath gno.land/r/g1.../btcrelay \\
      --remote https://rpc.onyx.testnets.gno.land:443 --chainid onyx-1 --interactive
"""
import argparse
import json
import re
import subprocess
import sys

ap = argparse.ArgumentParser()
ap.add_argument("headers_json")
ap.add_argument("--gnokey", default="gnokey")
ap.add_argument("--home", default=None)
ap.add_argument("--key", default="test1")
ap.add_argument("--pkgpath", default="gno.land/r/orangetap/btcrelay")
ap.add_argument("--remote", default="tcp://127.0.0.1:26657")
ap.add_argument("--chainid", default="dev")
ap.add_argument("--batch", type=int, default=100)
ap.add_argument("--from-height", type=int, default=None, help="first header height to send")
ap.add_argument("--interactive", action="store_true", help="let gnokey prompt for the key password")
ap.add_argument("--log", default=None, help="where to write per-batch gas results (JSON)")
a = ap.parse_args()

hs = json.load(open(a.headers_json))["headers"][1:]  # [0] is the checkpoint
if a.from_height is not None:
    hs = [h for h in hs if h["height"] >= a.from_height]

results = []
for i in range(0, len(hs), a.batch):
    chunk = hs[i:i + a.batch]
    gas_wanted = 4_000_000 * len(chunk) + 20_000_000
    cmd = [a.gnokey, "maketx", "call", "-pkgpath", a.pkgpath, "-func", "SubmitHeaders",
           "-args", str(chunk[0]["height"] - 1), "-args", "".join(h["header"] for h in chunk),
           "-gas-wanted", str(gas_wanted), "-gas-fee", f"{gas_wanted // 1000 + 1}ugnot",
           "-max-deposit", f"{4000 * 100 * len(chunk) + 1_000_000}ugnot",
           "-broadcast", "-chainid", a.chainid, "-remote", a.remote]
    if a.home:
        cmd += ["-home", a.home]
    if a.interactive:
        cmd += [a.key]
        p = subprocess.run(cmd, stdout=subprocess.PIPE, text=True)
        out = p.stdout
    else:
        cmd += ["-insecure-password-stdin", a.key]
        p = subprocess.run(cmd, input="\n", capture_output=True, text=True)
        out = p.stdout + p.stderr
    gas = re.search(r"GAS USED:\s+(\d+)", out)
    storage = re.search(r"STORAGE DELTA:\s+(-?\d+)", out)
    ok = p.returncode == 0 and gas is not None
    row = {"from": chunk[0]["height"], "to": chunk[-1]["height"], "n": len(chunk), "ok": ok,
           "gas": int(gas.group(1)) if gas else None, "storage_bytes": int(storage.group(1)) if storage else None}
    results.append(row)
    print(json.dumps(row), flush=True)
    if not ok:
        print(out[-1500:], file=sys.stderr)
        break
if a.log:
    json.dump(results, open(a.log, "w"), indent=1)
