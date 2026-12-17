# Realm Tap

[![Tests](https://github.com/VuBui6667/realm-tap/actions/workflows/test.yml/badge.svg)](https://github.com/VuBui6667/realm-tap/actions/workflows/test.yml)
[![Relay status](https://realm-tap-watchdog.vubui6667.workers.dev/badge.svg)](https://realm-tap-watchdog.vubui6667.workers.dev/)

*Tap other chains from Gno realms.*

**A Bitcoin light client written in Gno.** Realms check Bitcoin's proof-of-work themselves, so a
realm can take bitcoin and release GNOT the moment a payment is proven, with no bridge, multisig,
oracle or custodian. **Live today on Gno.land mainnet and the Onyx testnet with testnet bitcoin**
(testnet4, free and without value). **On Gno.land mainnet the GNOT market, the Sats Gnomes and the
wall also take bitcoin (BTC)**, up to 10,000 sats at a time for now.

<p align="center">
  <a href="https://realm-tap.pages.dev/"><img src="docs/img/landing.jpg" alt="The Realm Tap front page: &quot;Open the tap. Let bitcoin in.&quot; Bitcoin pours from a golden tap into a barrel while four gnomes watch" width="100%"></a>
</p>

<p align="center">
  <a href="https://realm-tap.pages.dev/"><b>realm-tap.pages.dev</b></a> ·
  <a href="https://realm-tap.pages.dev/#/bitcoin/">Buy GNOT with BTC</a> ·
  <a href="https://realm-tap.pages.dev/#/try">Watch a payment, no wallet</a> ·
  <a href="https://vubui6667.github.io/realm-tap/demo.mp4">Demo video (2:19)</a> ·
  <a href="https://realm-tap.pages.dev/#/build">Build with it</a>
</p>

**Bitcoin is the first chain, not the only one.** The same idea, a realm that checks the other chain
itself, is meant for more:

| Chain | Status | What it takes |
|---|---|---|
| Bitcoin | **Live** | Testnet bitcoin on both networks, and BTC on Gno.land mainnet for GNOT, gnomes and the wall. Higher limits come after an outside audit |
| Bitcoin Cash | **Relay on the Onyx testnet** | It follows the real Bitcoin Cash chain and can prove a payment on it ([`bchrelay`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bchrelay), [code](gno/r/bchrelay)). Paying with it comes next |
| Cosmos chains | Planned | IBC on Gno.land |
| Ethereum, with USDC and USDT | Planned | BLS12-381 signatures in Gno |
| Solana, BNB Chain | Exploring | An affordable way to check validator votes |

## Try it in 3 minutes

No wallet needed for the first four.

1. **[Watch a payment get proven](https://realm-tap.pages.dev/#/try)** (one minute). It replays a testnet bitcoin payment with every check redone in your browser, then lets you ask the relay realm about any recent Bitcoin transaction, live.
2. **[The front page on gnoweb](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6)**, on Gno.land mainnet: the relays' tips, btcpay, the Sats Gnomes, the swap and the wall, with live counts ([the same page on Onyx](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6)).
3. **[The web app](https://realm-tap.pages.dev/)**: the front page explains it in pictures, and **Open the app** leads to the market. [Try to break the agent desk](https://realm-tap.pages.dev/#/desk), or open [Build](https://realm-tap.pages.dev/#/build): a realm takes bitcoin in about three calls, with a prompt you can paste into an AI assistant to do the integration for you.
4. **[Watch a real gnome get minted, no wallet](https://realm-tap.pages.dev/?network=onyx#/gnomes)**, on Onyx: press **Start and watch** under "Let us pay for one". A sponsor account orders a gnome on Gno.land and pays the exact sats on testnet4, then a page follows it live: the block, the relay checking its header, btcpay proving the payment, and the gnome appearing in 3D. The link can be shared and opened again later. With [Adena](https://adena.app) connected, the gnome is then sent to your address. One per visitor a day. It needs one confirmation, and testnet4's easy blocks hardly count, so it can take from minutes to a few hours; the replay in step 1 shows the same thing at once.
5. **Pay yourself.** Connect [Adena](https://adena.app).
   - With testnet bitcoin, which is free: on [Onyx](https://realm-tap.pages.dev/?network=onyx#/gnomes), mint a gnome for 3,000 sats from any testnet4 wallet (fee at least 1 sat/vB; free coins from a [testnet4 faucet](https://mempool.space/testnet4/faucet)). It is minted once the payment has a confirmation.
   - With BTC: [buy GNOT](https://realm-tap.pages.dev/#/bitcoin/), [mint a gnome](https://realm-tap.pages.dev/#/bitcoin/gnomes) or [post on the wall](https://realm-tap.pages.dev/#/bitcoin/wall), on Gno.land mainnet. It is real money and a payment can't be undone, so read what the page says before you pay.

## Is it real?

| Claim | Check it yourself |
|---|---|
| Gno checks Bitcoin itself | The [relay for BTC on Gno.land mainnet](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcrelay) shows the tip header it verified (proof-of-work, difficulty rules, chain work). Compare with [mempool.space](https://mempool.space/). On the Onyx testnet, relays follow [testnet4](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2) and [Bitcoin mainnet](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2) too. The [live status](https://realm-tap-watchdog.vubui6667.workers.dev/) shows them all. |
| BTC, taken by a realm | [Sats Gnome #1 for BTC](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcgnomes:1) was minted on Gno.land mainnet on 2026-12-16 because Bitcoin transaction [`489518…594c61`](https://mempool.space/tx/489518dff806a84fae9fc4b7875343b2d616f92bcf9120597998f279b5594c61) paid its invoice's exact 3,000 sats in block 980,420. We bought it ourselves, as the first test with real money. |
| A testnet4 payment, proven on chain | [Sats Gnome #1](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4:1) was minted because testnet4 transaction [`4f72bf…eac65c`](https://mempool.space/testnet4/tx/4f72bfaa8ea249518a951c280cbc22dd06dfb04592cb5107c9bd81c90eeac65c) paid the invoice's exact 3,001 sats, and only after the relay verified its Merkle proof against a header it had checked. Its art is drawn from that transaction's hash. |
| Tested on real Bitcoin data | 93 Gno tests on real headers and transactions: **every difficulty retarget since genesis** recomputed exactly (485 mainnet, 82 testnet4), 2,117 consecutive testnet4 blocks, **312 real transactions from 2009 to 2026 parsed exactly as Esplora parses them**, Merkle proofs of legacy, segwit and Taproot transactions, and **98 of 98 mutants killed** by [mutation testing](scripts/mutants.sh) ([details](#verified-against-real-bitcoin-data)). CI runs all of it on every push. |
| Threat model and review | [SECURITY.md](SECURITY.md): what is trusted, the SPV limits, and the review findings fixed in the current versions. |
| Kept alive | A relay bot submits headers from GitHub Actions: every 2 minutes on Onyx, less often on mainnet, where each block costs GNOT. A watchdog on Cloudflare (`watchdog/`) restarts it and opens an issue if any relay falls behind, on mainnet and on Onyx. On Onyx two more bots submit headers themselves when Actions stalls: one on Cloudflare (`sponsor/`, testnet4) for a block that waits 25 minutes, and a standby bot with its own key, on our own machine while it is awake, for one that waits 30. [Live status](https://realm-tap-watchdog.vubui6667.workers.dev/). A bot can be slow but cannot lie: the realm checks everything it sends. |
| Bought by someone else | The first two buyers who aren't us came on 2026-12-16 and 17, on Gno.land mainnet, in testnet bitcoin: 11 GNOT for 1,110 sats (order 4, [`0dc98d…1d8546`](https://mempool.space/testnet4/tx/0dc98d10f538e8cca946fc8c16cfd815572b534ee587117bf9bf446a7d1d8546)), released about five and a half hours after the payment, and 11 GNOT for 1,101 sats (order 7, [`85c2ea…3b98af`](https://mempool.space/testnet4/tx/85c2ea6c60a901c8d405417d406ef16578a01ce08b4be0796f9da21bed3b98af)), after about an hour and 40 minutes. |
| Activity so far | Honest note: almost everything else, invoices, gnomes, swaps and wall posts, was made by us while testing. The market for BTC opened on 2026-12-16 and nobody had traded on it as of 2026-12-17. |

Where the code is: [`gno/p/btcspv`](gno/p/btcspv) (Bitcoin in Gno) ·
[`gno/r/btcrelay`](gno/r/btcrelay) (the light client) · [`gno/r/btcpay`](gno/r/btcpay) (invoices
for any realm) · [`gno/r/btcgnomes`](gno/r/btcgnomes) (a 3,000-sat NFT built on it) ·
[`web/`](web) · [`sdk/`](sdk) · [`mcp/`](mcp) · [`watchdog/`](watchdog) · [`sponsor/`](sponsor) (pays the test sats for no-wallet mints).

## Architecture

<p align="center">
  <img src="docs/img/architecture.svg" alt="Architecture: Bitcoin headers flow through a relay bot into the btcrelay realm, which checks them with the btcspv package. btcpay, btcswap and btcwall use the relay to prove payments. Realms like Sats Gnomes and btcnames build on btcpay. The web app, gnoweb, the TypeScript SDK and AI assistants read and use these realms." width="100%">
</p>

The relay bot only carries data. Every header and every payment proof is checked by Gno code on
chain, so a bot can be slow but cannot lie; anyone can run another one.

## Live on Gno.land

Start with the front page on gnoweb, which shows live numbers from the realms paid in testnet bitcoin:
**[Gno.land mainnet](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6)** (`gnoland-1`) or **[Onyx](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6)**, the testnet.

| What | BTC, on Gno.land mainnet | Testnet bitcoin, on Gno.land mainnet | Testnet bitcoin, on Onyx |
|---|---|---|---|
| Front page on gnoweb | | [`realmtap/v6`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6) | [`realmtap/v6`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6) |
| **Market**: GNOT for bitcoin | [`bitcoin/btcswap`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcswap) | [`testnet4/btcswap/v6`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v6) (a trial run) | [`testnet4/btcswap/v6`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v6) |
| **Sats Gnomes**: GRC-721 collectibles, an example built on btcpay | [`bitcoin/btcgnomes`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcgnomes) | [`testnet4/btcgnomes/v4`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4) | [`testnet4/btcgnomes/v4`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4) |
| **Wall**: pay sats, post a message | [`bitcoin/btcwall`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcwall) | [`testnet4/btcwall/v4`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v4) | [`testnet4/btcwall/v4`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v4) |
| **btcpay**: take bitcoin in any realm ([how to integrate](docs/INTEGRATING.md)) | [`bitcoin/btcpay`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcpay) | [`testnet4/btcpay/v4`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4) | [`testnet4/btcpay/v4`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4) |
| Names, an example built on btcpay | | [`testnet4/btcnames/v4`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v4) | [`testnet4/btcnames/v4`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v4) |
| **Relay**, the light client | [`bitcoin/btcrelay`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcrelay) | [`testnet4/btcrelay/v2`](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2) | [`testnet4/btcrelay/v2`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2) |

Onyx also has a relay that follows Bitcoin **mainnet** ([`btcrelay/v2`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2)) and one that follows
**Bitcoin Cash** ([`bchrelay`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bchrelay), the real chain; nothing is paid with it yet). The light-client package is
`gno.land/p/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcspv/v2` on both networks.

Off chain: the **[web app](https://realm-tap.pages.dev/)** (source [`web/`](web); see [Run the web app](#run-the-web-app)),
the [`#/build`](https://realm-tap.pages.dev/#/build) guide with a prompt for AI assistants, the [TypeScript SDK](sdk/)
and the [MCP server](mcp/).

These are the **current paths**. Realms on Gno.land are immutable, so each fix ships as a new `vN`
path and the older ones stay on chain: unversioned `testnet4/btcrelay` and `testnet4/btcswap`
predate the security-review fixes and must not be used, and every other older `vN` is superseded
by the path in this table.

### What is different on Gno.land mainnet

- **`bitcoin/btcswap`, which takes BTC, is the official market.** Testnet bitcoin has no value, so
  `testnet4/btcswap/v6` there is a trial run: never sell GNOT on it for more than a test.
- **A paid reservation can end early on the testnet bitcoin market.** Its relay starts at testnet4 block
  165,312 and keeps only 24 blocks (`networks/testnet4-gnoland.gno.txt`), because each stored header
  locks about 0.3 GNOT of storage deposit. So a reservation there can end after 4 to 6 hours, sometimes
  sooner, even if it was paid, when the confirmations are slow ([details](SECURITY.md#known-limits)). The
  relay for BTC keeps 72 blocks, longer than a reservation lasts. We will deploy a new testnet bitcoin
  relay and market with the same fix in Q1 2027 ([roadmap](#roadmap)).
- **New versions wait for approval.** Mainnet uses the "inert" code policy: Gno.land's package approvers
  (GPAS) enable each package, as they did for all of these by 2026-12-16.
  `gnokey query vm/qpkgmeta_json -data <path> -remote https://rpc.gno.land:443` shows the status.

The web app reads mainnet by default; the switch in its header (or `?network=onyx`) moves it to
Onyx. A banner says when the chosen network's RPC stops answering, when the chain stops making
blocks, or while the realms wait for approval.

### Kept at the tip

The Bitcoin relays are kept at the tip by `scripts/relay_bot.py`, which makes a round every 2 minutes or so on
GitHub Actions (`.github/workflows/relay.yml`: each run loops for ~6 hours, then starts the next);
the testnet4 run also settles paid swaps, publishes paid wall posts and settles btcpay invoices.
Every fifth round also serves the testnet4 realms on Gno.land mainnet, in batches, and the Bitcoin Cash
relay, with headers from public Electrum servers. Every tenth, about every 22 minutes, serves the realms
for BTC on Gno.land mainnet; it pauses when the key has less than 6 GNOT left (`--reserve`), so the
testnet4 relay there keeps going.
Two more layers keep the Bitcoin relays alive through an outage:

- **Standby relay** (`scripts/relay_standby.sh`), on Onyx only: a second bot with its own key that
  relays any block the primary has left waiting 30 minutes (`relay_bot.py --standby 30`). It runs
  every 5 minutes on a Mac while it is awake (`scripts/install_standby.sh` sets it up with launchd)
  or from cron on another machine.
- **Watchdog** ([`watchdog/`](watchdog)): a Cloudflare Worker that compares each relay's tip with
  the chain's (the Bitcoin Cash one too) every 10 minutes. If a block has waited 45 minutes (2 hours for the BTC one on mainnet), or the relay key is low on
  GNOT, it dispatches the relay workflow and opens a GitHub issue, which it closes once the relay
  catches up. It serves the [live status](https://realm-tap-watchdog.vubui6667.workers.dev/) and the badge at the top of this page.

## An agent that sells, on a leash the chain holds

[`desk/`](desk) is a program that keeps GNOT for sale on the swap at the market price. It signs with
a Gno.land **session key**, so it never holds its owner's key: the chain lets it call the swap and
nothing else, up to a spend limit, until a date or until the owner revokes it. On Gno.land mainnet
each market, testnet bitcoin and BTC, has a desk of its own, with its own key and limit.
[`#/desk`](https://realm-tap.pages.dev/#/desk) reads that permission from the chain and lists the
desk's orders and everything it did, each step linked to its transaction. Press **Try to break it** there
and the page asks the chain to let the desk's key send the owner's GNOT away, call another realm, overspend
or allow another key, then shows each refusal in the chain's own words: dry runs, so no wallet and no
fee. From a terminal, `desk.py guardrails` also tries to run its own code. A session can't check a price
or a payout address, so those two rules are the desk's own, and the limit is the most its owner can lose.
[How it works and how to run one](desk/README.md).

## Screenshots

<table>
  <tr>
    <td width="50%"><a href="https://realm-tap.pages.dev/#/bitcoin/"><img src="docs/img/market.png" alt="The market for BTC: two orders for sale, 12 GNOT for 1,090 sats and 11 GNOT for 1,038 sats, and what a buyer needs before reserving one"></a></td>
    <td width="50%"><a href="https://realm-tap.pages.dev/?network=onyx#/gnomes"><img src="docs/img/gnomes.png" alt="The Sats Gnomes page: gnome 11 in 3D next to the latest of the 11 minted so far on Onyx"></a></td>
  </tr>
  <tr>
    <td><b>Market.</b> GNOT for BTC, straight from the seller, with what you need and what can go wrong said before you reserve.</td>
    <td><b>Sats Gnomes.</b> Hat, coat, what it holds and the sky all come from the Bitcoin transaction that paid for it.</td>
  </tr>
  <tr>
    <td><a href="https://realm-tap.pages.dev/#/desk"><img src="docs/img/desk.png" alt="The Agent desk page: 38.41 of 50 GNOT left to sell, its two orders, and a table of what Gno.land lets its key do and refuses"></a></td>
    <td><a href="https://realm-tap.pages.dev/#/build/live"><img src="docs/img/checkout.png" alt="btcpay checkout page: 2,000 sats for a name, with a QR code, the exact amount, the testnet4 address and the time left to pay"></a></td>
  </tr>
  <tr>
    <td><b>Agent desk.</b> What its key may do, read from the chain, with a button to try breaking it.</td>
    <td><b>Checkout.</b> One page for every realm that uses btcpay: exact amount, QR code, a payment window counted in blocks of work, and a fee hint.</td>
  </tr>
</table>

<p align="center">
  <a href="https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4:1"><img src="docs/img/gnoweb-gnome.png" alt="Sats Gnome #1 on gnoweb: its 3D render, owner, the 3,001-sat Bitcoin transaction that paid for it, invoice and token id" width="70%"></a><br>
  <sub>On gnoweb, the realm's own page shows the same 3D gnome as the app, the Bitcoin transaction that paid for it, and the SVG it computes on chain from the same traits.</sub>
</p>

<p align="center">
  <a href="https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v4"><img src="docs/img/gnoweb-wall.png" alt="The Bitcoin wall on gnoweb: post #1, gm from Bitcoin testnet4, paid with 1,282 sats in block 164,377" width="70%"></a><br>
  <sub>The first paid wall post: 1,282 sats in testnet4 block 164,377, published by the realm once the payment was proven (on the wall's earlier version, <code>btcwall/v2</code>; the live wall is <code>v4</code>).</sub>
</p>

## How it works

```mermaid
sequenceDiagram
    participant S as Seller
    participant B as Buyer
    participant W as btcswap realm
    participant R as btcrelay realm
    participant BTC as Bitcoin
    participant Bot as Relay bot
    S->>W: CreateOrder(price in sats, fresh tb1/bc1 address) + lock GNOT
    B->>W: Reserve(order) + 1% deposit
    W-->>B: pay exactly N sats within 12 blocks (24 for BTC)
    B->>BTC: pay N sats to the seller's address (any wallet)
    loop every Bitcoin block
        Bot->>R: SubmitHeaders (realm checks PoW, difficulty, timestamps, chain work)
    end
    Bot->>W: Claim(raw tx, height, Merkle proof) — anyone may do this
    W->>W: parse tx, exact amount to seller's script, txid never used
    W->>R: VerifyTx(txid, height, proof, 2 confirmations of work)
    R-->>W: true
    W->>B: GNOT + deposit (always to the reserving buyer)
```

- **`p/btcspv`** — pure Gno: block headers, proof-of-work, nBits ↔ target, chain work, Bitcoin
  Core's `GetNextWorkRequired` for mainnet and testnet4 (BIP94, 20-minute rule, time-warp
  limit), Merkle proofs (CVE-2012-2459 and 64-byte-tx defenses), raw transaction parsing
  (legacy + segwit, txid), bech32/bech32m address → output script.
- **`r/btcrelay`** — the best Bitcoin header chain from a hard-coded checkpoint: every header is
  checked; heaviest chain wins; reorgs up to 200 blocks; last `keepWindow` blocks kept, older ones
  deleted (refunding storage). Answers `Tip`, `Window`, `Confirmations`, `VerifyTx`, `Status`.
- **`r/btcswap`** — the order book. Payment windows are counted in Bitcoin blocks *of work* read
  from the relay, so testnet4's free minimum-difficulty blocks can't run a buyer's window out.
  The exact amount (price + n sats on the n-th reservation) binds a payment to one reservation,
  so buyers pay from any wallet — no OP_RETURN needed.
- **`r/btcinvoice`** — a ~100-line example: any realm can accept bitcoin with
  `btcspv.ParseTx` + `btcrelay.VerifyTx` and expose `IsPaid(id)`.
- **`r/btcpay`** — the integration layer: any realm opens an invoice (`btcpay.Open`), sends the
  payer to the shared checkout page, and checks `btcpay.IsPaid`. btcpay keeps each open invoice's
  amount unique, enforces the window, and asks the relay for the confirmations the merchant chose.
  [docs/INTEGRATING.md](docs/INTEGRATING.md) is the guide; **`r/btcnames`** (names) and
  **`r/btcgnomes`** (Sats Gnomes: GRC-721 NFTs whose art is drawn from the paying Bitcoin
  transaction) are examples that never touch a Bitcoin transaction themselves.
- **`r/btcwall`** — that idea, live: post a message, pay a few sats from any Bitcoin wallet, and
  the realm publishes it once the relay has the payment confirmed. Each waiting post holds its own
  amount, so one payment can only publish one post. Payments go to the address in `PayTo`.

Security model, trust assumptions and known limits: [SECURITY.md](SECURITY.md). An internal
review found one critical issue (cheap testnet4 confirmations, now counted by work) and eight
lesser ones, all fixed; see the end of [docs/ENGINEERING_LOG.md](docs/ENGINEERING_LOG.md).

## Verified against real Bitcoin data

| Check | Data |
|---|---|
| **Every difficulty retarget since genesis** recomputed exactly by `RequiredBits` | all 485 mainnet retargets (heights 2,016–977,760) and all 82 testnet4 retargets so far (BIP94: 59 of them follow a min-difficulty block and come out wrong without it); `scripts/gen_retarget_fixtures.py` |
| **Differential parsing against Esplora**: txid, inputs, coinbase flag, every output's value, script and address | 312 real mainnet transactions (1,029 outputs, 938 addresses) from 42 blocks, 2009–2026 (coinbase, P2PK, P2PKH, P2SH, bare multisig, OP_RETURN, P2WPKH, P2WSH, Taproot); bech32 addresses through `AddressScript`, Base58 ones through an independent decoder in the test; `scripts/gen_diff_tx_fixtures.py` |
| **Mutation testing**: each safety check flipped, removed or moved by one must fail a test | `scripts/mutants.sh`: 98 mutants in `header.gno`, `difficulty.gno`, `merkle.gno`, `tx.gno`, `address.gno` and the relay's `relay.gno`, 98 killed (CI runs it) |
| Relay rules, each pinned by a test | 360 consecutive mainnet headers (977761–978120) driven past the pruning window: batch limit, parent window, wrong bits, 2-hour future limit, median-time-past, less-work branch, accumulated work, `VerifyTx` / `VerifyRawTx` on a real Taproot proof |
| Header hash, PoW, retarget to `1701f0a3` computed exactly | mainnet blocks 975744–977769 |
| `RequiredBits` predicts every block's nBits | 2,117 consecutive testnet4 blocks (>1,000 min-difficulty, one BIP94 retarget) |
| txid, outputs, addresses, Merkle proof | 4 real transactions (coinbase, legacy, P2WPKH, Taproot), block 977780 |
| Full swap settled by a real payment | mainnet tx `786b63ff…ffec7` (176,301,027 sats), local chain |
| Full testnet4 swap, payment mined after the reservation | testnet4 tx `7f59609f…e441b` (6,904,200 sats, block 164286): claim refused at 4 confirmations, accepted at 6; buyer received 5 GNOT + 1 GNOT deposit |
| Fixed testnet4 relay refuses fake depth | same payment, followed only by min-difficulty blocks: 0 confirmations by work (a height count says 6), claim refused |
| Fixed testnet4 stack on Onyx | `testnet4/btcrelay/v2` synced 1,038 real testnet4 headers (163297–164334) and is kept at the tip by the bot |
| Relay on Onyx | 600+ mainnet and 990+ testnet4 real headers accepted; `VerifyTx` true for real txs, false for wrong index / too few confirmations |

`gno test ./p/btcspv ./p/bchspv ./r/btcrelay ./r/bchrelay ./r/btcswap ./r/btcinvoice ./r/btcwall ./r/realmtap ./r/btcpay ./r/btcnames ./r/btcgnomes` — 93 tests (about 20 s);
`scripts/mutants.sh` — 98 mutants, 98 killed (about 2 min with 4 jobs);
`scripts/test_testnet4.sh` — the relay with the testnet4 config (work-based confirmations on real
testnet4 headers); `scripts/test_real_bitcoin.sh` — the deployment for BTC: a real
3,000-sat payment through relay, btcpay and Sats Gnomes, and windows that outlive pruning; `python3 -m unittest scripts/test_relay_bot.py` — 29 tests for the bot.

## Cost on Onyx

| Operation | Gas |
|---|---|
| Relay one header (extending the tip) | ~16.5 M (≈0.017 GNOT) |
| Relay a batch of 100 headers | ~230–330 M |
| CreateOrder / Reserve / Claim | ~16 M / ~9 M / ~24 M |

Storage is ~3.1 KB per stored header, refunded when the block is pruned, so a relay at steady
state costs only gas (≈2.5 GNOT/day for one block per transaction). The per-transaction
profile and the three storage layouts that got here are in
[docs/ENGINEERING_LOG.md](docs/ENGINEERING_LOG.md).

## Repository

```
gno/p/btcspv/            light-client package (+ tests on real data)
gno/p/bchspv/            Bitcoin Cash difficulty rule (+ tests on real data)
gno/r/btcrelay/          header relay; network.gno = mainnet config, networks/testnet4.gno.txt
gno/r/bchrelay/          header relay for Bitcoin Cash
gno/r/btcswap/           GNOT <-> BTC order book
gno/r/btcinvoice/        integration example
gno/r/btcwall/           Bitcoin wall: a second realm that takes bitcoin
gno/r/realmtap/          front page on gnoweb (reads the other realms)
gno/r/btcpay/            invoices any realm can open: the integration layer
gno/r/btcnames/          example btcpay integration: names paid in bitcoin
gno/r/btcgnomes/         example btcpay integration: Sats Gnomes, GRC-721 NFTs paid in bitcoin
web/                     web app: React + shadcn/ui (Gno.land RPC + mempool.space + Adena); src/landing/ is its front page
sdk/                     @realmtap/btcpay: zero-dependency TypeScript client for btcpay
mcp/                     MCP server on the SDK, for AI agents (claude mcp add btcpay -- node mcp/server.ts)
desk/                    agent desk: sells GNOT on the swap with a limited session key
sponsor/                 Cloudflare Worker: pays the test sats for no-wallet mints, backs up the testnet4 relay
watchdog/                Cloudflare Worker: relay status page, restarts the relay bot when it falls behind
scripts/relay_bot.py     keeps a relay at the tip; --swap also settles reservations
scripts/deploy_onyx.sh   deploys under your address namespace (NETWORK, SPV, REALM, SWAP)
scripts/mutants.sh       mutation testing of btcspv and the relay
scripts/rehearse_real_bitcoin.py   deploys the BTC realms on a local chain and settles live payments
scripts/*                fixture generators, batch relayer, local end-to-end run
docs/                    integration guide, engineering log, demo script, submission text
```

## Run the tests

```bash
git clone --depth 1 --branch chain/mainnet https://github.com/gnolang/gno.git ../gno
(cd ../gno/gnovm && go install ./cmd/gno)
cd gno && GNOROOT=../../gno gno test ./p/btcspv ./p/bchspv ./r/btcrelay ./r/bchrelay ./r/btcswap ./r/btcinvoice ./r/btcwall ./r/realmtap ./r/btcpay ./r/btcnames ./r/btcgnomes
```

Mutation testing: `GNOROOT=../gno scripts/mutants.sh` applies each mutant to a temporary copy,
runs the package's tests and prints `N mutants, N killed` (any survivor fails the run).

Also `python3 scripts/test_relay_bot.py` (bot), `python3 -I desk/test_desk.py` (agent desk), `cd sdk && npm test` (SDK, live against Onyx) and
`cd mcp && npm install && npm test` (MCP server over stdio). CI (`.github/workflows/test.yml`) runs
the Gno, bot, desk, SDK, MCP and web checks on every pull request.

Build `gnokey` from the same checkout: the `chain/mainnet` branch (commit `83648210`). Builds from
`chain/onyx`, or from the `chain/mainnet` tag, get `tx decode error` from current Onyx nodes.

## Deploy your own (Onyx)

```bash
gnokey add mykey                                   # fund it at https://faucet.gno.land (Onyx)
NETWORK=testnet4 SPV=btcspv/v2 REALM=testnet4/btcrelay/v2 SWAP=testnet4/btcswap/v6 \
  WALL=testnet4/btcwall/v4 PAY=testnet4/btcpay/v4 NAMES=testnet4/btcnames/v4 GNOMES=testnet4/btcgnomes/v4 \
  HUB=realmtap/v6 GNOKEY_EMPTY_PASSWORD=1 scripts/deploy_onyx.sh mykey   # set PayTo in btcwall and btcgnomes first
python3 scripts/relay_bot.py --network testnet4 --key mykey \
  --pkgpath gno.land/r/<g1addr>/testnet4/btcrelay/v2 --swap gno.land/r/<g1addr>/testnet4/btcswap/v6
```

Budget ~75 GNOT for the testnet4 stack (packages ~12 GNOT, header storage ~55 GNOT refundable,
initial sync gas ~3 GNOT). `BCH_RELAY=bchrelay` adds the Bitcoin Cash relay (~17 GNOT, mostly
header storage); feed it with `relay_bot.py --network bitcoin-cash`. Onyx paths must end in the package name or `vN`, hence
`testnet4/btcrelay`. Packages and realms are immutable: new versions need new paths. A new package
shows "Not Yet Enabled" on gnoweb until Onyx's package approver enables it, which took about a minute.

### Gno.land mainnet

```bash
REMOTE=https://rpc.gno.land:443 CHAINID=gnoland-1 GNOWEB=https://gno.land \
  CHAIN_LABEL="Gno.land mainnet" BTC_MAINNET_RELAY= NETWORK=testnet4-gnoland \
  GAS_WANTED=150000000 GAS_FEE=150000ugnot \
  SPV=btcspv/v2 REALM=testnet4/btcrelay/v2 SWAP=testnet4/btcswap/v6 WALL=testnet4/btcwall/v4 \
  PAY=testnet4/btcpay/v4 NAMES=testnet4/btcnames/v4 GNOMES=testnet4/btcgnomes/v4 HUB=realmtap/v6 \
  GNOKEY_EMPTY_PASSWORD=1 scripts/deploy_onyx.sh mykey
```

The eight `addpkg` transactions cost 1.2 GNOT in gas (2026-12-13); the storage deposit is taken
when an approver enables each package.

### Taking BTC

The same realms take BTC when their relay follows Bitcoin mainnet. They are separate
deployments at their own paths, so the testnet4 ones keep running. They were sent to Gno.land mainnet
with the command below and approved by GPAS the same day, 2026-12-16; the web app asks the chain
whether they are live, then offers "Pay with bitcoin (BTC)" by itself. The wall and the gnomes each need a
`bc1…` address of their own; the script refuses testnet addresses, and one address for both. The market
needs none, as each seller names one: it went up the same way later that day, with
`SWAP=bitcoin/btcswap`.

```bash
REMOTE=https://rpc.gno.land:443 CHAINID=gnoland-1 GNOWEB=https://gno.land NETWORK=mainnet-gnoland \
  GAS_WANTED=150000000 GAS_FEE=150000ugnot SPV=btcspv/v2 REALM=bitcoin/btcrelay PAY=bitcoin/btcpay \
  WALL=bitcoin/btcwall WALL_PAY_TO=bc1… GNOMES=bitcoin/btcgnomes GNOMES_PAY_TO=bc1… \
  scripts/deploy_onyx.sh mykey
```

`DRY_RUN=1` builds the packages without sending anything. Invoices and wall posts are limited to
10,000 sats each, and orders on the market to 10,000 sats and 100 GNOT (see [SECURITY.md](SECURITY.md)). `scripts/rehearse_real_bitcoin.py` runs all of it
on a local chain against live Bitcoin, using payments other people made, so it spends nothing.

## Run the web app

Live at https://realm-tap.pages.dev/ (Cloudflare Pages, deployed by `deploy-web.yml` on every push
to `main`). The same build is also published to GitHub Pages at https://vubui6667.github.io/realm-tap/
(the `gh-pages` branch), because the realms deployed on chain link there and gnoweb only loads
images (the 3D gnome renders) from `*.github.io`. To run it locally:

```bash
cd web && npm install
npm run dev            # http://localhost:5173
npm run build          # static site in web/dist (relative paths: any static host works)
```

The bare address opens the landing page (`web/src/landing/`), which loads none of the app; `#/` is the
market, and a link with `?network=` opens the app too.

Screens: Market (orders for sale, in progress and sold), Sell, an order's reserve / pay / confirm / released pages,
My orders (everything the connected account is buying, selling or minting), Agent desk, Gnomes, Wall,
Relay (Bitcoin mainnet and testnet4), Chains (what comes after Bitcoin), Learn, Build and Try it (replay
a payment, or check any one). The market, gnomes, the wall and their payment pages have a twin for BTC under
`#/bitcoin/`. It reads the realms straight from the chain's RPC and watches payments on mempool.space, both from the
browser (no backend). It follows the system's light or dark theme, on the palette in
`web/src/theme.css`; the layout is in `web/src/app.css`. `npm run build:canvas` bundles the shadcn/ui
components on the same palette for the design canvas.

Point it elsewhere with URL parameters, e.g.
`?rpc=http://127.0.0.1:26657&chain=dev&ns=<g1addr>`. Signing uses the Adena wallet.

## Roadmap

<p align="center">
  <img src="docs/img/roadmap.svg" alt="Roadmap in five stages. Live now, December 2026: Bitcoin tapped. Q1 2027: BTC for more realms. Q2 2027: harden. H2 2027: pay and trade. Next taps: Bitcoin Cash, Cosmos through IBC, Ethereum." width="100%">
</p>

Every step keeps the rule the project is built on: a realm checks the other chain itself, with no
bridge, multisig or oracle in between. Today the code is tested against real Bitcoin data and has
had two internal security reviews. It is paid in testnet bitcoin, or in BTC on Gno.land mainnet with
low limits until the external audit planned for Q2 2027.

**Live now (December 2026): Bitcoin, tapped.** Everything above runs on Onyx and on Gno.land mainnet,
where the market, gnomes and the wall take BTC: the light client, relays for Bitcoin mainnet and testnet4, btcpay, the GNOT ↔ BTC market, the wall, Sats Gnomes,
btcnames, the SDK, the MCP server and the web app.

**Q1 2027: BTC for more realms.**
- A new testnet bitcoin relay and market on Gno.land mainnet, where a paid reservation no longer ends
  early. The fix is written and tested, and the market for BTC already runs with it. Our agent desk
  moves there.
- `btcpay` for BTC is live and open to any realm. The cap of 10,000 sats per invoice stays
  until the audit is done, so a mistake can only cost a little. Testnet4 stays for testing.
- Faster release. The bot serves the BTC relay on mainnet about every 22 minutes today. It will check for paid
  orders in between, and submit the blocks and the proof as soon as a payment has its confirmations.
  By our estimate the usual wait drops from about 30 minutes to about 20, with the same two
  confirmations.
- Research into faster ways to check a payment, to build only what keeps the rule above:
  - Lightning: the GNOT is locked to the hash of a payment's secret. Paying reveals the secret, the
    realm checks it against the hash, and the GNOT could be released in seconds.
  - One confirmation for small orders, when the seller agrees to the extra risk of a reorg.
- The relay bot in one command (a container image and a reusable GitHub Action), so independent
  operators can each run one. Today only our own bots do; we will help the first operators set theirs up.
- The first realms we didn't write, selling for bitcoin through btcpay. The integration guide, the
  SDK and the AI prompt on [`#/build`](https://realm-tap.pages.dev/#/build) are made for this.

**Q2 2027: Harden.**
- An external security audit of `btcspv`, `btcrelay`, `btcpay` and `btcswap`, after which the caps
  on BTC go up, on the market too. So far the code has had two internal reviews.
- Close the limits still open in [SECURITY.md](SECURITY.md): reservations that fill the swap's
  global cap, and invoice spam against realms that let anyone open invoices (a refundable deposit
  becomes the default in the integration guide).
- **Proof bounties.** An invoice or order can carry a small GNOT tip for whoever submits its
  payment proof, so settlement doesn't depend on one bot staying up.
- Longer proof windows: several headers per storage node, so the relay keeps more than the one to
  two days of blocks it keeps now for the same storage.

**H2 2027: Pay and trade.**
- **Price in dollars, pay in sats.** A merchant sets a price in USD; the checkout converts it to an
  exact amount of sats when the invoice opens and shows the rate. The realm still checks only
  sats, so there is no price oracle on chain.
- Subscriptions: a realm opens one invoice per period and checks `IsPaid` for the current one.
- A checkout widget: one script tag puts the btcpay checkout on any website, not only Gno apps.
- The swap for any GRC-20 token, not only GNOT, with partial fills and a price history on gnoweb.

**Next taps: more chains.** Bitcoin is the first tap, not the last.
- Bitcoin Cash: the same 80-byte headers and SHA-256 proof-of-work, so `btcspv` carries over. Its own
  difficulty rule (ASERT) is in [`gno/p/bchspv`](gno/p/bchspv), and the relay that uses it,
  [`gno/r/bchrelay`](gno/r/bchrelay), runs on Onyx. Next: btcpay on top of it.
- Cosmos chains through IBC, as Gno.land adds it.
- Ethereum, once Gno can check BLS12-381 signatures for a sync-committee light client. ERC-20 coins
  such as USDC and USDT come with it.
- Solana and BNB Chain are being explored: their blocks are agreed by validator votes, which have to
  be checked on Gno.land at a cost that makes sense.
- One interface for every tap, so a realm asks "was this invoice paid?" the same way whichever
  chain paid it.

License: MIT.
