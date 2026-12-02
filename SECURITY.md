# Security model

Orange Tap moves GNOT on Gno.land when a Bitcoin payment is proven. This page says what that
proof does and does not guarantee, so users and reviewers can judge the risk.

## What is trusted

| Component | Trusted for | If it misbehaves |
|---|---|---|
| Bitcoin proof-of-work | Which chain is real | An attacker must out-mine the honest chain from the payment block onward (see SPV below) |
| The hard-coded checkpoint | The starting block of the relay | Anyone can read it in `network.gno` and compare with any Bitcoin explorer |
| `btcrelay` realm code | Checking every header | Code is public on chain and immutable once deployed |
| Relay bot / any header submitter | Liveness only | It cannot forge headers (the realm checks them); it can only stop submitting, which delays claims |
| mempool.space / Esplora | Convenience data for the bot and web page | A lying API cannot make the realm accept a false header or payment; it can only stall |
| Claim submitter | Nothing | GNOT always goes to the buyer recorded in the reservation |

No multisig, federation, oracle or custodian holds funds. GNOT sits in the `btcswap` realm until
the rules release it.

## What the relay checks (per header)

- links to its parent (`prevHash`);
- carries exactly the `nBits` Bitcoin Core would require at that height
  (`GetNextWorkRequired`): mainnet retargets every 2016 blocks with the ×4 clamp; testnet4 adds
  the 20-minute min-difficulty rule, BIP94 retarget from the period's first block, and the
  600-second time-warp limit;
- hash ≤ target, target ≤ proof-of-work limit, compact encoding not negative or overflowing;
- timestamp > median of the previous 11 blocks (the 10 blocks before the checkpoint are part of
  the network config) and ≤ Gno block time + 2 hours;
- the best chain is the one with the most accumulated work; a heavier branch (up to 200 blocks
  deep) replaces the stored blocks from its fork point.

Not checked, by design of a header relay: transactions other than the one being proven,
scripts, signatures, coinbase rules, block size and weight. These do not affect whether a header
chain has the claimed work.

## What a claim checks (`btcswap.Claim`)

- the transaction parses fully (legacy or segwit), its txid is computed from the non-witness
  serialization, 64-byte transactions are refused (CVE-2017-12842);
- the Merkle proof links that txid to the stored block's Merkle root; duplicated-sibling tricks
  are refused (CVE-2012-2459);
- the block is on the relay's best chain with enough confirmations: 6 blocks on mainnet; on
  testnet4, 2 blocks' worth of **work** at the period's difficulty (see below);
- the block is after the reservation started and no later than its deadline;
- outputs to the seller's script sum to exactly the reserved amount (price + n sats for the
  n-th reservation, so an old or unrelated payment never matches a new reservation);
- this txid was never used for this order (one transaction may pay several orders, each to its
  own address).

## Test networks: confirmations by work

On testnet4 a block dated 20 minutes after its parent may use the minimum difficulty, about
2^32 hashes: a laptop mines one in minutes. Counting blocks would let anyone fake six
confirmations on a made-up payment. `btcrelay.Confirmations` therefore measures, on networks
with that rule, the work from the payment block to the tip in units of one block at the
period's difficulty. Min-difficulty blocks add next to nothing. Tested on real testnet4 headers:
a block followed by 74 blocks has 9 confirmations by work (the 9 normal-difficulty blocks), and a
block followed only by min-difficulty blocks has 0.

## Limits on what a fake chain could take

- `MaxOrderUgnot` (1,000 GNOT) per order and `MaxReservedUgnot` (5,000 GNOT) for all reserved
  orders together, so one fake chain cannot drain the whole book.
- `MaxPriceSats` (21 million BTC) keeps the reservation amount from overflowing.

## Known limits

- **SPV security.** A miner (or group) with enough hash power could build 6 fake-but-valid
  blocks containing a fake payment. The cost on mainnet is several block rewards; on testnet4 it
  is low. `MaxOrderUgnot` (1,000 GNOT) caps what one proof can release. Use testnet4 only with
  test value.
- **Relay liveness.** If nobody submits headers, claims wait. `Reserve` refuses while the relay's
  tip header is more than 3 hours old, and otherwise extends the payment window by the relay's
  lag (in 10-minute blocks), so a lagging relay cannot put the deadline in Bitcoin's past.
- **Testnet4 heights move fast.** Deadlines and expiry are counted in block heights. On testnet4
  anyone can add min-difficulty blocks (at most about six ahead of real time, since each must be
  dated 20 minutes after its parent and no more than 2 hours ahead). That can bring an expiry
  forward by roughly two hours; the testnet4 claim grace is 36 blocks to absorb it.
- **Late payment.** A buyer who pays after the deadline loses that bitcoin to the seller
  (the seller received it on Bitcoin) and cannot claim. The web page shows the block window.
- **Reorg depth.** Reorganizations deeper than one batch (200 blocks), or forking within 10
  blocks of the bottom of the pruned window (where the median-time-past rule would lack
  history), are refused; the relay would need a manual redeploy.
- **Pruning.** Only the last `keepWindow` blocks are stored (288 on mainnet, 144 on testnet4).
  A payment must be claimed while its block is in the window (about one to two days); the claim
  grace (12 blocks after the deadline + 6 confirmations) is far inside it.
- **Seller address reuse.** Each Bitcoin address can serve one order only, ever, so unrelated
  payments to a reused address cannot be mistaken for a reservation.
- **`VerifyTx` takes a txid.** An inner Merkle node with a shorter proof also verifies, so an
  integrator must derive the txid by parsing a transaction (`btcspv.ParseTx` rejects 64-byte
  transactions) or call `VerifyRawTx` with the raw transaction.
- **Coins sent by mistake.** Calls that never pay coins out (`Claim`, `Expire`, `CancelOrder`,
  invoice calls) refuse attached coins instead of keeping them.
- **Unaudited.** This is hackathon code. It has tests against real Bitcoin data and an
  independent internal review (one critical and eight lesser findings, all fixed, see
  docs/ENGINEERING_LOG.md), and no external audit.

## Reporting

Open an issue or contact the maintainer privately for anything that could cost user funds.
