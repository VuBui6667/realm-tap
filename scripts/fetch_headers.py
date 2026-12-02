"""Fetch Bitcoin mainnet headers from mempool.space and verify each hash locally.

Usage: python3 fetch_headers.py OUT_JSON [START_HEIGHT] [API_BASE]
  API_BASE defaults to https://mempool.space/api (testnet4: https://mempool.space/testnet4/api)
"""
import json, sys, time, urllib.request, hashlib, struct
API = sys.argv[3] if len(sys.argv) > 3 else "https://mempool.space/api"
out = sys.argv[1]
# Optional: first height to fetch (default: start of the last complete difficulty period).
start_arg = int(sys.argv[2]) if len(sys.argv) > 2 else None
def get(p):
    for i in range(5):
        try:
            req = urllib.request.Request(API + p, headers={"User-Agent": "header-fetch/0.1"})
            return urllib.request.urlopen(req, timeout=30).read().decode()
        except Exception as e:
            time.sleep(2 + i * 2)
    raise SystemExit("failed " + p)
tip = int(get("/blocks/tip/height"))
h0 = start_arg if start_arg is not None else (tip // 2016) * 2016 - 2016
end = tip if start_arg is not None else h0 + 2016 + 9
blocks = {}
h = end
while h >= h0:
    for b in json.loads(get(f"/v1/blocks/{h}")):
        blocks[b["height"]] = b
    h -= 10
    time.sleep(0.25)
rows = []
for height in range(h0, end + 1):
    b = blocks[height]
    hdr = struct.pack("<i", b["version"]) + bytes.fromhex(b["previousblockhash"])[::-1] + \
          bytes.fromhex(b["merkle_root"])[::-1] + struct.pack("<III", b["timestamp"], b["bits"], b["nonce"])
    hh = hashlib.sha256(hashlib.sha256(hdr).digest()).digest()[::-1].hex()
    assert hh == b["id"], (height, hh, b["id"])
    rows.append({"height": height, "hash": b["id"], "header": hdr.hex(), "time": b["timestamp"], "bits": b["bits"]})
json.dump({"tip": tip, "start": h0, "headers": rows}, open(out, "w"))
print("tip", tip, "start", h0, "count", len(rows))
