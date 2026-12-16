# Engineering log (prototype notes, 2026-12-01 → 12-02)

Kept for the record of how the design and costs evolved. The current overview is in ../README.md.

Prototype for the Gnome Tavern hackathon. Goal of this stage: prove that a Gno
realm can verify real Bitcoin headers and transactions, and measure what it costs.

## Layout

| Path | What it is |
|---|---|
| `gno/p/btcspv` | Pure package: header parsing, proof-of-work, compact targets, difficulty retarget, chain work, Merkle proofs, transaction parsing (legacy + segwit, txid, outputs), segwit/taproot address → script |
| `gno/r/btcrelay` | Realm: stores the best Bitcoin chain from a hard-coded checkpoint, handles reorgs, prunes old blocks, answers `Tip`, `Window`, `Confirmations`, `VerifyTx`, renders in gnoweb |
| `gno/r/btcswap` | Realm: GNOT ↔ BTC order book settled by Bitcoin payment proofs (see below) |
| `scripts/e2e_local.py` | Full swap on a local chain, replaying a real mainnet payment |
| `scripts/fetch_headers.py` | Downloads one full difficulty period of mainnet headers from mempool.space and checks every hash locally |
| `scripts/gen_testdata.py` | Turns fetched headers into Gno test fixtures |
| `scripts/relay_headers.py` | Submits headers to a node in batches and records gas and storage per transaction |

## Networks: mainnet and testnet4

`btcspv.RequiredBits` implements Bitcoin Core's `GetNextWorkRequired` for both networks:
mainnet, and testnet4 (BIP94) with its 20-minute min-difficulty rule, retargets from the
first block of the period, and the 600-second time-warp limit on a period's first block.
Tested against 2,117 consecutive real testnet4 blocks (161280–163396: >1,000 min-difficulty
blocks and one retarget), every nBits predicted from the parent alone.

The relay's network and checkpoint live in `gno/r/btcrelay/network.gno` (mainnet);
`networks/testnet4.gno.txt` replaces it for a testnet4 deployment. Each config also lists the
10 timestamps before its checkpoint, so the median-time-past rule always sees a full 11-block
window (testnet4 timestamps go backwards often; a shorter window rejected valid blocks).
`btcswap` reads `btcrelay.Network()` and accepts `bc1…` or `tb1…` addresses accordingly.

Testnet4 stack (relay at checkpoint 163296), deployed on a local chain with the same script:
```bash
NETWORK=testnet4 SPV=btcspv/v2 REALM=testnet4/btcrelay SWAP=testnet4/btcswap \
  GNOKEY=./bin/gnokey GNOKEY_EMPTY_PASSWORD=1 scripts/deploy_onyx.sh orangetap-onyx
python3 scripts/relay_bot.py --network testnet4 --gnokey ./bin/gnokey --key orangetap-onyx \
  --pkgpath gno.land/r/<g1addr>/testnet4/btcrelay
```
Local results: 988 real testnet4 headers (163297–164284) accepted in 10 batches, ~3.05 M gas
each; a real testnet4 transaction mined after the reservation is refused until it has 6
confirmations. (A realm path must end in its package name or `vN`, hence `testnet4/btcrelay`.)

## Swap: GNOT for bitcoin (`r/btcswap`)

1. **CreateOrder** — the seller attaches GNOT (`-send`), a price in sats and a fresh native
   segwit or taproot address (`bc1q…`/`bc1p…`; an address can serve only one order ever).
2. **Reserve** — a buyer attaches a deposit (1% of the order, at least 1 GNOT) and gets the
   exact amount to pay: price + n sats on the n-th reservation, so a late payment for an old
   reservation can never settle a new one. The payment must be mined in a block after the
   relay tip at reservation time and at most 12 blocks later (deadlines are Bitcoin heights).
3. The buyer pays on Bitcoin from any wallet (no OP_RETURN needed).
4. **Claim** — after 6 confirmations anyone submits the raw transaction, its block height and
   Merkle proof. The realm parses the transaction, requires it to pay the seller's script the
   exact amount, refuses a txid used before, asks `btcrelay.VerifyTx`, then sends the GNOT and
   the deposit to the buyer recorded in the reservation (a front-runner gains nothing).
5. **Expire** — if nobody claims by deadline + 6 + 12 blocks, anyone may expire the reservation:
   the deposit goes to the seller and the order reopens. **CancelOrder** returns the GNOT of an
   open order to its seller; a reserved order cannot be cancelled.

Tests (`gno test ./r/btcswap`, real data from blocks 977761–977840): full swap with a real
P2WPKH payment from block 977780; rejection of an unconfirmed payment, a real transaction paying
someone else, a wrong Merkle position, a payment mined before the reservation, early expiry,
address reuse, wrong deposit, own-order reservation, testnet address, too-small order or price.

Local chain run (`scripts/e2e_local.py`, gnodev built from `chain/mainnet`): seller locks 10 GNOT,
buyer reserves, the real transaction `786b63ff…ffec7` (176,301,027 sats) settles it, buyer
receives 11 GNOT. Gas: CreateOrder 13.5 M, Reserve 8.6 M, Claim 23.5 M.

Not done yet: deploying btcspv with the new transaction code (packages are immutable, so it needs a
new path) and btcswap to Onyx; a web UI; testnet4 support for a free demo payment.

## What was verified (2026-12-01)

All with real Bitcoin mainnet data, blocks 975744 – 977769 (2026 headers, one retarget at 977760).

- `gno test`: 10 tests pass — hashes, proof-of-work, tampered header rejected, compact round trip,
  genesis work = 0x100010001, retarget 977760 computed exactly (`1701f0a3`), real Merkle proof
  (tx at position 1962 of 3919 in block 977700), orphan / gap / bad hex rejected.
- Local chain (gnodev, Onyx code `chain/onyx` @ 5cdbc25): all 2025 headers accepted in 21 transactions,
  including the retarget block. `VerifyTx` returns true for the real transaction with 70 confirmations,
  false for a wrong index, false when more confirmations are required than exist.

## Cost measurements (batches of 100 headers)

| Version | Storage layout | Gas / header | Storage / header |
|---|---|---|---|
| v1 | `[32]byte` fields, `*uint256` work, two AVL trees (by hash, by height) | 6.68 M | 7,576 B |
| v2 | raw header as string, work as 4×uint64, still two trees | 6.29 M | 5,219 B |
| **v3** | one tree by height, primitives only, pruning window | **2.58 M** (flat) | **3,153 B** |

Every array and pointed-to struct is persisted as its own object, which is why v1 was expensive.

With Onyx parameters (gas price 1 ugnot / 1000 gas, storage 100 ugnot / byte, `restricted_denoms` empty):

- Gas: ~0.0026 GNOT per header, ~0.37 GNOT per day at 144 blocks/day.
- Storage: ~0.32 GNOT locked per stored header. Old blocks are pruned, and the refund goes to the
  caller, so a relayer adding one block and pruning one is roughly deposit-neutral.
  A 2016-block window locks ~636 GNOT (measured: 6,385,956 bytes). Shrinking the window to
  432 blocks (3 days) would lock ~136 GNOT.
- A 100-header batch uses ~261 M gas, well under the block limit.

## Known limits / next steps

- Mainnet rules only; testnet4 (20-minute min-difficulty rule, BIP94 retarget) not implemented yet.
- Reorgs deeper than one batch (200 blocks) are not handled; a non-heavier fork is rejected, not stored.
- Median-time-past near the checkpoint uses fewer than 11 blocks.
- Storage could drop further by packing several headers per AVL node (not tried).
- Transaction parsing (outputs, amounts, addresses) and the swap realm are not written yet.

## Live on Onyx (deployed 2026-12-02)

**Current relay (v2, gas-optimized):**
https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2
— deployed at Onyx height 1554101, synced 603 headers (977761 → 978363) in 7 txs,
`VerifyTx` re-checked on chain (tx `bb2e278c…e2ca7f`: true; wrong index: false).
The relay bot now feeds v2. Balance after the switch: 98.8 GNOT.

**First relay (v1, no longer fed, frozen at 978363):** its ≈92 GNOT storage deposit stays
locked unless headers are submitted to it again.

- Realm: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay
- Package: `gno.land/p/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcspv`
- Deploy txs: btcspv at height 1553319, btcrelay at height 1553322.
- Synced 597 headers (977761 → 978357) in 6 txs; per-batch gas in `data/onyx_relay_gas.json`.
- `VerifyTx` checked on chain with tx `bb2e278c…e2ca7f` (block 978300, position 1070): true;
  wrong index: false; 100 confirmations required: false.
- Spent ≈ 101 GNOT (mostly the refundable storage deposit for the 288-block window).
- The relay only moves when someone submits headers: run the relay bot below.

## Relay bot

`scripts/relay_bot.py` (standard library only) polls every `--interval` seconds:
reads the realm's `Window()`, reads the Bitcoin tip from mempool.space (blockstream.info as
fallback), finds the last block both agree on (so Bitcoin reorgs are followed), downloads the
missing raw headers, checks each hash locally, dry-runs `SubmitHeaders` to measure gas, then
broadcasts with 30% headroom. The key must have no password (testnet-only key).

```bash
python3 scripts/relay_bot.py --gnokey ./bin/gnokey --key orangetap-onyx \
  --pkgpath gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2 \
  --address g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma --interval 120
python3 -m unittest scripts/test_relay_bot.py      # sync logic with a fake chain
```

Measured on Onyx with the first deployed version: one header per transaction costs ~25.7 M gas
(≈0.026 GNOT), so relaying every block costs ≈3.7 GNOT/day.

### Per-transaction gas optimization (local chain, same data)

Profiling with isolated probes (millions of gas, above the 3.0 M cost of an empty call):
first AVL tree read 4.3 (loads the root-to-leaf path), 11 reads for median-time-past 10.2,
one tree write ≈5, one delete ≈5, 15 `ufmt` key formats 2.9, header parse + proof-of-work 2.3.

Changes in the current source:
- the tip entry and the last 11 timestamps are kept in their own variables, so extending the
  tip reads nothing from the tree (the tree path is still used for reorgs and old parents);
- old blocks are deleted in batches of 32 (`pruneSlack`), sharing one rewrite of upper nodes;
- tree keys are 8-byte big-endian heights instead of `ufmt.Sprintf("%012d")`.

| Single-header submit | Before | After |
|---|---|---|
| New header extending the tip | 25.1 M | 16.2 – 16.7 M |
| Header already stored | 9.7 M | 8.6 M |

Every 32nd block also deletes 32 old blocks (≈1 M gas each when batched), so the average is
≈17.5 M per block, ≈2.5 GNOT/day. Realms cannot be replaced, so the optimized relay lives at a
new path: `REALM=btcrelay/v2 scripts/deploy_onyx.sh orangetap-onyx`.

`bin/gnokey` must match the chain: build it from the `chain/mainnet` branch of gnolang/gno
(commit `83648210e6097ad730fc133ab9a50826ea237fa1`, what `git clone --branch chain/mainnet`
checks out). A gnokey built from `chain/onyx`, or from the `chain/mainnet` tag, gets
`tx decode error` from the current Onyx nodes.

## Deploying to Onyx (testnet)

Onyx has no username namespaces yet, so packages go under the deployer's address:
`gno.land/p/<g1addr>/btcspv` and `gno.land/r/<g1addr>/btcrelay`. The deploy script rewrites
the `realmtap` paths into a temporary copy.

Testnet settings in the realm: checkpoint **977760** (start of the current difficulty period),
`keepWindow = 288` blocks (~2 days).

Rehearsed on a local chain with the same script (2026-12-01):

| Step | Gas | Storage | Cost |
|---|---|---|---|
| addpkg btcspv | 38.8 M | 19.3 KB | 2.2 GNOT |
| addpkg btcrelay | 45.6 M | 36.0 KB | 3.9 GNOT |
| relay 594 headers (977761 → 978354), 6 txs | ~1.77 B | ~0.92 MB until the window fills, then ~0 | ~1.8 GNOT gas + ~92 GNOT deposit |

Budget about 100 GNOT; the Onyx faucet gives up to 300 GNOT per request.

```bash
bin/gnokey add orangetap-onyx                     # create the deploy key (you choose the password)
scripts/deploy_onyx.sh orangetap-onyx             # gnokey asks for the password twice
python3 scripts/relay_headers.py data/onyx_headers.json --gnokey bin/gnokey --key orangetap-onyx \
  --pkgpath gno.land/r/<g1addr>/btcrelay --remote https://rpc.onyx.testnets.gno.land:443 \
  --chainid onyx-1 --interactive
```

Set `GNOKEY=bin/gnokey` for the deploy script if `gnokey` is not on your PATH.

## Run

```bash
export GNOROOT=/path/to/gno   # checkout of github.com/gnolang/gno at tag chain/onyx
cd gno && gno test ./p/btcspv ./r/btcrelay
```

## Security review (2026-12-02)

An internal review of btcspv, btcrelay, btcswap and btcinvoice found:

| Severity | Finding | Fix |
|---|---|---|
| Critical | testnet4: min-difficulty blocks (~2^32 hashes) let anyone fake 6 confirmations, since they were counted by height | `Confirmations` counts work on min-difficulty networks; testnet4 swap needs 2 blocks' worth of work; tested on real testnet4 headers |
| Medium | one Bitcoin tx paying two orders could settle only one (global txid set) | used-tx key is txid + order id |
| Medium | a relay ~2.5 h behind put the deadline in Bitcoin's past | window extended by the relay lag in blocks |
| Medium | one fake chain could settle every reserved order at once | `MaxReservedUgnot` total cap |
| Medium | btcinvoice: 0-sat invoices were "paid" by any tx; terms not visible | `MinSats`, `Terms(id)`, documented that consumers must check terms |
| Low | price could overflow the reserved amount to 0 | `MaxPriceSats` |
| Low | reorg near the bottom of the pruned window had a short MTP window | such parents are refused |
| Low | `VerifyTx` accepts inner Merkle nodes | documented, `VerifyRawTx` added |
| Low | coins attached to some calls were kept | those calls refuse coins |

The testnet4 relay and swap first deployed to Onyx (`testnet4/btcrelay`, `testnet4/btcswap`)
predate these fixes and are deprecated; the fixed ones go to `testnet4/btcrelay/v2` and
`testnet4/btcswap/v2`.

Local-chain check of the fixed testnet4 stack (2026-12-02): a real testnet4 payment in block
164286, followed only by min-difficulty blocks, has 0 confirmations by work (6 by height); the
bot does not claim and a manual Claim is refused.

gnodev quirk seen twice: on a fresh gnodev, a realm importing a package deployed earlier in the
same session can fail with "type check failed" (no details) until the package is added again.
Onyx does not show this.

## Correction: no real reorg was observed (2026-12-02)

Twice the bot logged a testnet4 "reorg" (fork points 164274 and 164325) and these notes first
called them real. They were not: both fork points are the last normal-difficulty block before a
run of min-difficulty blocks. The bot checked "is this block in the relay?" with
`Confirmations > 0`, which became 0 for such blocks once confirmations were counted by work, so
it saw a fork that did not exist and resubmitted headers the realm already had (the realm
skipped them; only gas was lost, about 25 M per cycle). The bot now compares the relay's tip hash
first and only walks back on a real mismatch (unit test `test_tip_check_ignores_zero_work_confirmations`).
Reorg handling is covered by unit tests with a fake chain; a real Bitcoin reorg has not been
observed by the relay yet.

## A real one-block reorg stopped the Gno.land mainnet relay (2026-12-15)

Bitcoin testnet4 replaced block 166614 after the relay on Gno.land mainnet had stored it. Every
later SubmitHeaders failed with "parent is older than the stored window", and the relay stayed at
166614 while Bitcoin reached 166685, so nothing could be reserved there.

The walk back to the fork point still asked `Confirmations > 0` (see the correction above). All the
blocks after 166598 were min-difficulty ones, so it stopped there instead of at 166613. On Onyx that
only wastes gas. On Gno.land mainnet the relay keeps as few as 24 blocks and refuses the lowest 10
as parents, so 166598 was out of reach. The bot now reads the stored hash of each block and finds
the exact fork point (unit test `test_one_block_reorg_under_a_run_of_easy_blocks`).

## Realms for real bitcoin (2026-12-16)

The realms can now be deployed with a relay that follows Bitcoin mainnet on Gno.land mainnet (done the
same day, see below). What changed, and why:

- **Pruned windows.** `used` read a window as over once the relay had deleted the block it opened at.
  With a relay of 24 blocks that expired invoices, posts and reservations that were paid in time. It
  now counts heights there, as it already did for a block lost in a reorg. Heights run at least as
  fast as work, so this cannot keep a window open for longer than its own length in blocks.
- **A window that outlives everything measured against it.** `networks/mainnet-gnoland.gno.txt` keeps
  72 blocks. The longest window is 12 blocks + 18 for the relay's lag + 36 of grace = 66. Counting
  heights alone would not be enough: a payment whose own block was pruned can no longer be proven.
- **The relay's lag.** btcpay and btcwall now do what btcswap did: no window opens while the relay is
  more than 3 hours behind, and the lag is added to the window. Before, a payment made at once could
  already be too late.
- **A cap of 10,000 sats** per invoice and per post when the relay follows Bitcoin mainnet.
- **Addresses at deploy time.** `WALL_PAY_TO` and `GNOMES_PAY_TO` set where the money goes. On real
  bitcoin the script refuses test addresses, missing ones, and the same one twice (the wall and btcpay
  keep amounts unique separately, so one payment could settle both).

The expiry is tested the way it failed: `scripts/test_real_bitcoin.sh` runs btcpay on a relay cut down to
24 blocks, and that test fails when the old line is put back.

Rehearsed with `scripts/rehearse_real_bitcoin.py` on a local chain (gnoland at 83648210, storage at
100 ugnot per byte as on gnoland-1), against live Bitcoin. Two payments strangers made in block 980384
(3,000 and 9,900 sats) stood in for customers: the deploy script deployed the five packages, the relay
took 607 headers, and one run of the relay bot proved both payments, published the post and minted the
gnome. An invoice of 10,001 sats was refused. Cost:

| | GNOT |
|---|---|
| Five packages (27.6 of it deposit; 3.9 less where btcspv/v2 is already on chain) | 29.1 |
| 607 headers from the checkpoint, 79 blocks kept (mostly deposit) | 28.3 |
| In all, less what the bot got back when it pruned | 56.7 |

### Deployed (2026-12-16)

Sent to gnoland-1 from commit e8740e0, blocks 2323251 to 2323263: `bitcoin/btcrelay`, `bitcoin/btcwall`,
`bitcoin/btcpay` and `bitcoin/btcgnomes`. The code in those transactions is the same, file by file, as
what `scripts/deploy_onyx.sh` builds from that commit. Sending them cost 0.6 GNOT in fees; the storage
deposit is not taken while a package waits for approval. One wallet receives the payments, at one
address for the wall and another for gnomes.

The relay key pays for two relays there, so the bot got `--reserve`: the one for real bitcoin pauses
below 6 GNOT and leaves the rest to the testnet4 one. Paused or behind by more than 3 hours, btcpay
and the wall open nothing new. A payment already under way stays provable for the rest of its window,
so the pause must end within that time.

## A relay for Bitcoin Cash (2026-12-16)

`r/bchrelay` is btcrelay with another difficulty rule (ASERT, `p/bchspv`), the same calls and no
difficulty periods to keep. It is a realm of its own, so the Bitcoin relay's code did not change.

- **Source of headers.** No Esplora serves Bitcoin Cash. `relay_bot.py --network bitcoin-cash` asks
  four public Electrum servers for their tip each pass and reads from the one furthest ahead. One call
  returns a whole batch.
- **Window.** A stored header locks about 0.32 GNOT, so a first build that kept 144 blocks cost
  46.7 GNOT to fill. The deployed one keeps 36.
- **Rehearsed** on a local chain, then deployed on Onyx: the two packages cost about 5 GNOT and the
  53 headers from checkpoint 981,890 cost 11. A package approver enabled both within a minute.
- **Checked on Onyx.** A real payment in block 981,933 (`955f04c4…1441`) is proven at 11 confirmations
  and refused at 12, or from another place in the block. The deployed code matches the repo.
