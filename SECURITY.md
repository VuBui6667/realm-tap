# Security model

Realm Tap moves GNOT on Gno.land when a Bitcoin payment is proven. This page says what that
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
- the block is on the relay's best chain with enough confirmations: 2 blocks for BTC, where
  orders are capped low (see "BTC is capped"); on testnet4, 2 blocks' worth of **work** at
  the period's difficulty (see below);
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

- **SPV security.** A miner (or group) with enough hash power could build fake-but-valid blocks
  containing a fake payment, as many as the confirmations asked for: 2 for the markets, 1 for the
  gnomes and the wall, 1 to 6 for a btcpay invoice. On Bitcoin mainnet each one costs a block
  reward, so the BTC realms cap what it could win (see "BTC is capped" below); on testnet4 the cost
  is low. `MaxOrderUgnot` caps what one proof can release. Use testnet4 only with test value.
- **Relay liveness.** If nobody submits headers, claims wait. `Reserve` refuses while the relay's
  tip header is more than 3 hours old, and otherwise extends the payment window by the relay's
  lag (in 10-minute blocks), so a lagging relay cannot put the deadline in Bitcoin's past.
- **Payment windows are counted in work.** Windows, grace and expiry (btcswap, btcwall, btcpay)
  are measured through `btcrelay.Confirmations` from the block that was the relay tip when the
  window opened, so testnet4's minimum-difficulty blocks barely count and a stalled network
  doesn't use a window up. On mainnet this is exactly the block count. Testnet4-only limits:
  - *The window's first block leaves the best chain.* This is cheap to force when that block is
    itself a minimum-difficulty block. The window then falls back to counting heights, as windows
    did before work was used, so forcing it never lengthens a window or keeps a reservation
    locked (an earlier version read such a window as unused until pruning). A seller who forces
    it can then use easy blocks to bring the window's end closer, as anyone could before.
  - *Pruning ends every window.* Once the relay has deleted the block a window opened at, the realms
    treat the window as over. On Onyx the testnet4 relay keeps 144 heights (up to 176 between
    deletions). When easy blocks are frequent that is fewer than the 48 to 50 blocks of work a
    window plus its grace may span, so windows end at pruning, about a day after they open. The
    relay bot settles within minutes of the confirmations, far inside that. **On Gno.land mainnet
    the margin is much smaller; see the next point.**
- **On Gno.land mainnet a buyer who paid in time can lose the deposit.** The relay there keeps only
  24 heights (up to 32 between deletions), because each stored header locks about 0.3 GNOT. Over
  the 330 blocks before 2026-12-16 that was 4 to 5 hours at the median, and 24 blocks once took only 1.
  A swap needs 2 confirmations of work, which often come within a few hours, but not always: on
  2026-12-16 a gnome and a wall post we paid for in time expired this way. If they take longer than the stored window,
  `used` reports the reservation as over and anyone may call `Expire`: the order reopens and the
  deposit goes to the seller, who has the sats too. Until somebody calls it, `Claim` still works
  (the window is then counted in heights). The same limit applies to btcpay invoices and wall posts,
  which can expire although they were paid.
  - *What is done about it now:* the web app says so before a reservation and while a payment
    confirms, and doesn't offer the seller the deposit of a buyer who paid in time. The agent desk
    looks for the payment before it ends a reservation, and keeps one that was paid in time. Other
    sellers can still call `Expire`.
  - *The fix* is in the source, runs in the realms for BTC, and comes to testnet bitcoin on mainnet with new
    realm versions in Q1 2027 (the ones deployed can't change): a
    window whose first block was pruned now counts heights instead of reading as over, and the relay
    config for BTC (`mainnet-gnoland`) keeps 72 blocks, more than the longest window plus its
    grace (66), so a payment stays provable for as long as it may still be submitted.
    `scripts/test_real_bitcoin.sh` checks both on real headers.
  - *A difficulty retarget inside a window* measures the work before and after it in different
    units, which moves the window's end by up to the difficulty ratio. A valid payment submitted
    much later could read as late; prompt submission keeps this well inside the window.
- **BTC is capped.** btcpay and btcwall accept one confirmation, and one
  forged block could pay every open invoice at once. Forging one costs a miner the reward of a real
  block, about 3 BTC. When their relay follows Bitcoin mainnet they therefore refuse invoices and
  posts above 10,000 sats. The cap is per invoice, not in total: a realm that sells something worth
  more should ask for up to 6 confirmations and limit how many invoices it keeps open.
  The market takes 2 confirmations, and at most 10,000 sats and 100 GNOT per order and 5,000 GNOT in
  all orders together, which is the most a bug in it could lose.
- **The market for BTC: what a buyer risks.** A payment can't be undone. One that is late,
  or of another amount, goes to the seller and releases nothing.
  - *A long relay outage.* A reservation lasts 50 to 68 Bitcoin blocks (about 8 to 11 hours) and the relay
    keeps 72, so a payment stays provable for as long as it may be claimed. But both are counted at the
    relay. If nobody submits headers for that long, a seller can submit them and call `Expire` in one
    transaction, before a payment made in time was claimed. The bot runs every half hour, goes on when
    the key is low on GNOT while anyone may have paid, and settles after every 20 headers. Anyone else
    can submit headers and claims too.
  - *The total cap can be filled.* Somebody with 5,000 GNOT can lock it in orders of their own, and no
    new order fits until they take them back. Existing orders, payments and cancellations go on.
  - Sellers' addresses are stored in lower case and must be ones any wallet can pay (segwit v0 or
    taproot). In btcswap/v6, which takes testnet bitcoin, an address typed in capitals was kept as typed and
    the bot and the web app didn't recognize payments to it; they do now.
- **A lagging relay and btcpay or the wall.** The versions on chain today open invoices and posts
  whatever the relay's lag, so a window can start in Bitcoin's past. The source now does what
  `Reserve` does: it refuses when the relay is more than 3 hours behind, and adds the lag to the window.
- **Late payment.** A buyer who pays after the deadline loses that bitcoin to the seller
  (the seller received it on Bitcoin) and cannot claim. The web page shows the block window.
- **Reorg depth.** Reorganizations deeper than one batch (200 blocks), or forking within 10
  blocks of the bottom of the pruned window (where the median-time-past rule would lack
  history), are refused; the relay would need a manual redeploy.
- **Pruning.** Only the last `keepWindow` blocks are stored: 288 for Bitcoin mainnet and 144 for
  testnet4 on Onyx, 24 for testnet4 on Gno.land mainnet. A payment must be claimed while its block
  is stored: one to two days on Onyx, usually 4 to 6 hours on Gno.land mainnet.
- **Bitcoin Cash (`bchrelay`, Onyx only; nothing is paid with it yet).** Bitcoin Cash has far less
  mining power than Bitcoin, and the same machines mine both, so its blocks are cheaper to fake: an
  app should ask for more confirmations than on Bitcoin. Nodes such as Bitcoin Cash Node also refuse
  reorganizations deeper than 10 blocks whatever their work, while the relay follows work alone.
  It stores the last 36 to 42 blocks.
- **Seller address reuse.** Each Bitcoin address can serve one order only, ever, so unrelated
  payments to a reused address cannot be mistaken for a reservation.
- **btcpay amounts are unique per merchant.** Anyone can open an invoice to any address, so
  btcpay keeps each merchant's open invoices to an address at distinct amounts, rather than all
  invoices, which let a stranger block a merchant's checkout by filling its amounts (fixed in
  btcpay/v4). Invoices of two merchants to one address may share an amount, and one payment then
  settles both; a merchant is only exposed to that by using an address it doesn't control.
  Integrators should still trust only the invoices they opened, and a realm that opens invoices
  for its users (like btcnames) inherits the per-merchant limit of 101 open invoices per amount.
  A transaction settles at most one invoice per merchant and address, so a reorg that re-mines a
  payment later can't settle a second invoice of the same merchant.
- **Integrators must gate who opens invoices for them.** The example btcnames lets anyone
  `Register` for gas: 101 unpaid registrations fill its amounts for a few hours, and a name can be
  held unpaid by registering it again each time its invoice expires. A real integration should
  take a refundable deposit or limit callers.
- **The swap's global reservation cap can be filled.** `MaxReservedUgnot` caps the GNOT any one
  fake chain could release, but one party with an order and a second account can reserve up to the
  cap and block other reservations, getting the deposit back on expiry. Per-buyer limits don't
  stop several accounts; this is open.
- **Off-chain clients.** The bot, the web app and the SDK pick the *oldest* exact payment in the
  window and page back through the address's history, so a later duplicate or a flood of dust
  can't hide the payment that counts. The published web app ignores URL overrides of its RPC,
  chain and realm paths (they work in development builds only), so a link to the real site can't
  make it show another realm's invoice or send a wallet call elsewhere.
- **`VerifyTx` takes a txid.** An inner Merkle node with a shorter proof also verifies, so an
  integrator must derive the txid by parsing a transaction (`btcspv.ParseTx` rejects 64-byte
  transactions) or call `VerifyRawTx` with the raw transaction.
- **The agent desk can be robbed up to its limit.** The desk (`desk/`) signs with a session key that
  the chain restricts to the swap realm, a spend limit and an end date. A session cannot check a
  call's arguments, so whoever steals that key can post orders at any price, paid to any address,
  and can withdraw the owner's open orders (that GNOT returns to the owner). The loss is bounded by
  the spend limit, and the owner can revoke the session at any time.
- **Coins sent by mistake.** Calls that never pay coins out (`Claim`, `Expire`, `CancelOrder`,
  invoice calls) refuse attached coins instead of keeping them.
- **Reviews so far.** The code has tests against real Bitcoin data, fuzz tests of the
  transaction, header and address parsers, and two internal reviews: the first found
  one critical and eight lesser issues (all fixed, see docs/ENGINEERING_LOG.md); the second, of
  btcpay, the work-counted windows and the off-chain tools, found the issues fixed in btcpay/v4,
  btcswap/v6 and btcwall/v4 and the limits listed above. Both
  reviews were internal; an external audit is planned for Q2 2027.

## Reporting

Open an issue or contact the maintainer privately for anything that could cost user funds.
