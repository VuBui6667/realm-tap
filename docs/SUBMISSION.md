# DoraHacks submission (Gnome Tavern)

Submitted on 3 December 2026: https://dorahacks.io/build/53005 (editable until 18 December 2026,
01:00 UTC). The text for the BUIDL page, kept here so edits start from one place.

**Project name:** Realm Tap
(No "Gno" prefix, per the hackathon rules.)

**One-liner** (DoraHacks allows 256 characters): Any Gno realm can take bitcoin, and anyone can trade
GNOT for bitcoin, with no custodian, bridge or oracle: a Bitcoin light client written in Gno checks the
proof-of-work itself. Next: Bitcoin Cash (relay live on Onyx), then Cosmos chains and Ethereum.

**Type:** dApp + realms + package + developer tools (DeFi / infrastructure)

**Links**
- GitHub: https://github.com/VuBui6667/realm-tap
- Start here, on mainnet (front page on gnoweb, live numbers): https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6
- Web app: https://realm-tap.pages.dev/
- Try it with no wallet (one minute): https://realm-tap.pages.dev/#/try, a real payment replayed
  with every check redone in the browser, then a live read-only query to the relay realm
- 41-second clip of that page: https://github.com/VuBui6667/realm-tap/releases/download/demo-video-2026-12-03/realm-tap-replay-1080p.mp4
- Demo video (2:19): https://vubui6667.github.io/realm-tap/demo.mp4 (DoraHacks counts a video
  only from YouTube, Vimeo, Loom or a direct file off github.com, so the deploy-web workflow
  copies the 1080p release asset to Pages; the first video: https://github.com/VuBui6667/realm-tap/releases/tag/demo-video-2026-12-03)
- For builders (guide, AI prompt, SDK, MCP): https://realm-tap.pages.dev/#/build
- btcpay, take bitcoin in any realm: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4 (guide: https://github.com/VuBui6667/realm-tap/blob/main/docs/INTEGRATING.md)
- Sats Gnomes, GRC-721 NFTs paid in bitcoin (example integration): https://realm-tap.pages.dev/#/gnomes · https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4
- Example integration, names paid in bitcoin: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v4
- Swap (Bitcoin testnet4): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v6
- Bitcoin wall (testnet4, post straight from gnoweb): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v4
- Relay, Bitcoin mainnet (real headers): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2
- Relay, Bitcoin Cash (real headers): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bchrelay
- Relay, Bitcoin testnet4: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2

**Description**

Mainnet deployment link: [https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6)

Mainnet realm or package path: gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6

![Realm Tap: Open the tap. Let bitcoin in. Pay from any Bitcoin wallet and Gno.land checks the payment itself. GNOT market, Sats Gnomes, the wall, btcpay and the agent desk, live on Gno.land mainnet.](https://raw.githubusercontent.com/VuBui6667/realm-tap/e8ad35bd373a4572c576c01c7e7753c091d334de/docs/img/overview.jpg)

## What it is

Gno.land had no trustless way to touch Bitcoin. **Realm Tap** adds one, written in Gno, and builds on it: a payment service any realm can use, a peer-to-peer GNOT ↔ BTC market, Sats Gnome NFTs paid in bitcoin, and tools for builders and their AI assistants. No bridge, no custodian, no oracle: realms check Bitcoin's proof-of-work themselves. Live today on Gno.land mainnet (gnoland-1) and the Onyx testnet, under the same paths, paid in testnet bitcoin (testnet4), which is free. **On Gno.land mainnet, the GNOT market, Sats Gnomes and the wall also take bitcoin (BTC)**, checked by a relay there that follows Bitcoin mainnet.

**Live with bitcoin (BTC) on Gno.land mainnet:** [Sats Gnome #1](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcgnomes:1), minted for 3,000 sats we paid ourselves, and the [GNOT market for BTC](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcswap), with no trade yet.

**Real GNOT, already bought by others:** on the testnet bitcoin market on Gno.land mainnet, two buyers who aren't us paid in testnet bitcoin and got 11 GNOT each: orders [#4](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v6:order/4) and [#7](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v6:order/7).

**No wallet? One minute:** [watch a bitcoin payment get proven on Gno](https://realm-tap.pages.dev/#/try). It replays a real testnet4 payment with the proof-of-work and Merkle checks redone in your browser, then asks the relay realm about any recent Bitcoin transaction, live, and shows it refusing a tampered proof ([41-second clip](https://github.com/VuBui6667/realm-tap/releases/download/demo-video-2026-12-03/realm-tap-replay-1080p.mp4)).

**No wallet, a real gnome:** on [https://realm-tap.pages.dev/#/gnomes](https://realm-tap.pages.dev/#/gnomes) press "Get one on the testnet", then "Start and watch". A sponsor account orders a gnome on Gno.land and pays the exact sats on testnet4, then a shareable page follows it live: the block, the relay checking its header, btcpay proving the payment, and the gnome appearing in 3D. It needs one confirmation of real work on testnet4, which can take from minutes to a few hours; one per visitor a day. Connect Adena first and the gnome is then sent to your own wallet with the realm's TransferFrom: Sats Gnome #6 went that way to g1wfpq…clma.

**Try it in 3 minutes:** [front page on gnoweb](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6) · [web app](https://realm-tap.pages.dev/) · [Sats Gnome #1](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4:1) · [demo video](https://github.com/VuBui6667/realm-tap/releases/download/demo-video-2026-12-17/realm-tap-demo-1080p.mp4)

Live relay status: [https://realm-tap-watchdog.vubui6667.workers.dev](https://realm-tap-watchdog.vubui6667.workers.dev) (each relay's tip against its chain's). Two layers keep every relay at the tip through judging, on mainnet and on Onyx: a bot on GitHub Actions (every 2 minutes on Onyx, less often on mainnet, where each block costs GNOT) and a watchdog on Cloudflare that restarts it and opens a GitHub issue if a relay falls behind or its key runs low. On Onyx two more bots step in: a Cloudflare Worker for a testnet4 block that has waited 25 minutes, and a standby bot with its own key for any block that has waited 30.

## Bitcoin first, then more chains

Realm Tap is built to tap other chains, one light client each. Only Bitcoin can be paid with today. [What comes next](https://realm-tap.pages.dev/#/chains), and what each one takes:

- **Bitcoin Cash, on the Onyx testnet.** Another relay follows the real Bitcoin Cash chain: the realm checks every block against that chain's own difficulty rule, and has proven a real Bitcoin Cash payment ([bchrelay](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bchrelay)). Paying with it comes next.
- **Cosmos chains, planned**, through IBC once it runs on Gno.land.
- **Ethereum, with USDC and USDT, planned**, once Gno can check BLS12-381 signatures.
- **Solana and BNB Chain, exploring.** No promise yet.

## How it works

1. **`btcspv` (package)**: what a Bitcoin light client needs. Header parsing, proof-of-work, Bitcoin Core's difficulty rules for mainnet and testnet4 (BIP94), chain work, Merkle proofs, raw transaction parsing, segwit/taproot addresses.
2. **`btcrelay` (realm)** keeps the best Bitcoin header chain. Anyone may submit headers; the realm checks each one and follows the heaviest chain, reorgs included. It follows **Bitcoin mainnet and testnet4** on both Gno.land mainnet and Onyx, kept at the tip by an open-source bot on GitHub Actions. On testnet4, where anyone can mine a minimum-difficulty block in minutes, confirmations are counted by work.
3. **`btcpay` (realm)** is payments as a service. A realm or app opens an invoice, the payer pays an exact amount from any Bitcoin wallet on a shared checkout page, the bot submits the proof, and the realm asks `btcpay.IsPaid`. Two example integrations never touch a Bitcoin transaction themselves: `btcnames` sells names, and `btcgnomes` sells **Sats Gnomes**, GRC-721 NFTs whose look is drawn from the Bitcoin transaction that paid for each one: in 3D in the app and on its gnoweb page, and as an SVG the realm computes on chain.
4. **`btcswap` (realm)** is the market. A seller locks GNOT and names a Bitcoin address; a buyer reserves with a deposit and pays an amount unique to the reservation; after the confirmations (2 of work on testnet4) anyone submits the proof and the realm releases the GNOT. Paid in BTC, the GNOT should usually arrive about half an hour later, sometimes over an hour; on testnet4 it can take a few hours.
5. **`btcwall` (realm)** publishes a message once it's paid for in sats, straight from gnoweb.
6. **Payment windows are counted in Bitcoin work, not blocks**, so testnet's free easy blocks rarely use them up (they still can after a reorg; SECURITY.md has the details).
7. **For builders:** a [#/build](https://realm-tap.pages.dev/#/build) guide with one prompt to paste into an AI assistant, a zero-dependency TypeScript SDK, and an MCP server so agents can check invoices and payments without ever holding a key.
8. **An agent that sells, on a leash the chain holds.** [desk/](https://realm-tap.pages.dev/#/desk) keeps GNOT for sale at the market price with a Gno.land session key: the chain lets it call the swap and nothing else, up to a spend limit, until a date or until its owner revokes it. On Gno.land mainnet each market has a desk of its own, one selling for testnet bitcoin and one for BTC, each with its own key and limit. Press **Try to break it** on that page: it asks Gno.land to let the desk's key do what it must not, and shows the chain's refusals word for word. No wallet, no fee.

## Why it's Gno-native

- Readable Go-like consensus code anyone can audit on chain (gnoweb Source tab).
- Cross-realm composition: btcpay, the swap and the wall call the relay; btcnames and btcgnomes call btcpay (btcgnomes on the standard GRC-721 package).
- Realms render their own gnoweb pages, forms included, and expose JSON getters and events for apps.
- Storage-deposit aware: pruning old headers refunds their deposit; profiling cut per-header cost from 25M to 16.5M gas.

## Ran for real

On Gno.land mainnet, paid in **bitcoin (BTC)** (2026-12-16):

- [Sats Gnome #1](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcgnomes:1) minted for exactly 3,000 sats ([tx 489518df…](https://mempool.space/tx/489518dff806a84fae9fc4b7875343b2d616f92bcf9120597998f279b5594c61)), paid in block 980,420. We bought it ourselves; the relay, btcpay and the gnome realm did the rest.
- The [GNOT market for BTC](https://gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/bitcoin/btcswap) opened on 2026-12-16. Nobody has traded on it yet.

On Gno.land mainnet, paid in Bitcoin testnet4 (2026-12-16):

- Swap order #3: 11 GNOT for 1,068 sats ([tx 569dc798…](https://mempool.space/testnet4/tx/569dc798de98c9e3760a3560e126a9b3b023a510ef34a5fd24acbb0369fe207e)). The realm released the GNOT and the deposit by itself. The seller was our agent desk and the buyer our own test wallet.

On Onyx, paid in Bitcoin testnet4:

- Swap order #1: 5 GNOT for 5,001 sats ([tx 536a6dfa…](https://mempool.space/testnet4/tx/536a6dfae8b45f640a2195e5bde19dfe1b93100bb73bc57140b6e04f0ede8cd9)), settled after 2 confirmations of work (on btcswap/v3; the live market is v6).
- Wall post #1 paid with 1,282 sats ([tx d4057919…](https://mempool.space/testnet4/tx/d4057919f94571d9fd9ef64d6023c34c7e74519a05129c0c483b6b0bc2bf8a67)), published by the bot (on btcwall/v2; the live wall is v4).
- Sats Gnome #1 minted for a 3,001-sat payment ([tx 4f72bfaa…](https://mempool.space/testnet4/tx/4f72bfaa8ea249518a951c280cbc22dd06dfb04592cb5107c9bd81c90eeac65c)) proven through btcpay.
- Honest note: almost all the activity so far (invoices, gnomes, swaps, wall posts) was made by us while testing. The first two buyers who aren't us came on 2026-12-16 and 17, both on mainnet, in testnet bitcoin: swap order #4, 11 GNOT for 1,110 sats ([tx 0dc98d10…](https://mempool.space/testnet4/tx/0dc98d10f538e8cca946fc8c16cfd815572b534ee587117bf9bf446a7d1d8546)), released about five and a half hours after the payment, and order #7, 11 GNOT for 1,101 sats ([tx 85c2ea6c…](https://mempool.space/testnet4/tx/85c2ea6c60a901c8d405417d406ef16578a01ce08b4be0796f9da21bed3b98af)), released after about an hour and 40 minutes. The realm released the GNOT and the deposit both times. Try one yourself with any testnet4 wallet; free coins at [https://mempool.space/testnet4/faucet](https://mempool.space/testnet4/faucet)

## Tested and reviewed

Tested against real Bitcoin data: every difficulty retarget since genesis recomputed exactly (485 on mainnet, 82 on testnet4, where 59 come out wrong without BIP94); 312 real mainnet transactions from 2009 to 2026 parsed exactly as Esplora parses them (txid, inputs, all 1,029 outputs and 938 addresses); 2,117 consecutive testnet4 blocks; and mutation testing, 98 of 98 mutants killed, run on every push. 93 Gno tests including fuzzing of the parsers, bot tests, SDK tests live against Onyx, and an MCP smoke test. Two internal security reviews; every finding is fixed, and what remains is listed in [SECURITY.md](https://github.com/VuBui6667/realm-tap/blob/main/SECURITY.md). An external audit is planned for Q2 2027. On mainnet the GNOT is real, and the market, gnomes and the wall take BTC as well as testnet bitcoin, at most 10,000 sats at a time.

## Two limits, and what we promise

- **A paid reservation can end early on the testnet bitcoin market on mainnet.** Its relay keeps only 24 Bitcoin blocks, so when confirmations are slow a reservation can end after 4 to 6 hours, sometimes sooner, and the buyer can lose the deposit. The market for BTC doesn't have this limit: its relay keeps 72 blocks, longer than any reservation there lasts. **Our promise: in Q1 2027 we deploy a new testnet bitcoin relay and market with the same fix, which is already written and tested, and move our agent desk there.** Until then the app warns you before you reserve, and our desk never ends a reservation that was paid in time.
- **Today only our own bots run the relays.** They can be slow, but they can't fake a payment, and anyone may already submit blocks and proofs. **Our promise: in Q1 2027 we release the relay bot as one command and help the first outside operators run it; in Q2 2027 we add proof bounties, so whoever proves a payment can earn a tip and settlement doesn't depend on our bots.**

## Roadmap: from one tap to many

![Realm Tap roadmap: live now, BTC for more realms (Q1 2027), harden (Q2 2027), pay and trade (H2 2027), next taps](https://raw.githubusercontent.com/VuBui6667/realm-tap/e79507d3b8a8db84a06e0782c8e197bdb101c146/docs/img/roadmap.png)

Every step keeps the one rule: a realm checks the other chain itself. No bridge, no multisig, no oracle.

- **Live now (December 2026): Bitcoin, tapped.** The light client, mainnet and testnet4 relays, btcpay, the GNOT ↔ BTC market, the wall, Sats Gnomes, btcnames, the SDK, the MCP server and the web app, on Gno.land mainnet and Onyx. The market, gnomes and the wall take BTC on Gno.land mainnet, at most 10,000 sats at a time.
- **Q1 2027: BTC for more realms.** A new testnet bitcoin relay and market on mainnet, where a paid reservation no longer ends early; btcpay for BTC is open to any realm already, with a low cap per invoice until the audit is done; faster release: the bot will prove a BTC payment as soon as it has its confirmations, not on its next round (about every 22 minutes today), which should cut the usual wait from about 30 minutes to about 20, and we will research faster ways to check a payment (Lightning, where the realm would check the payment's secret itself and could release in seconds, and one confirmation for small orders when the seller agrees); the relay bot in one command, so independent operators can each run one; the first outside realms selling for bitcoin through btcpay.
- **Q2 2027: Harden.** An external security audit, then higher caps on everything paid in BTC, the market included; close the limits still open in SECURITY.md; proof bounties, so an invoice or order can tip whoever proves its payment and settlement never depends on one bot; longer proof windows (several headers per storage node).
- **H2 2027: Pay and trade.** Price in dollars, pay in sats: the checkout converts a USD price to an exact amount of sats when the invoice opens, and the realm still checks only sats, so there is no oracle on chain. Subscriptions (one invoice per period), a one-tag checkout widget for any website, and the swap for any GRC-20 token with partial fills.
- **Next taps: more chains.** Bitcoin Cash (its relay already runs on Onyx; btcpay comes next), Cosmos chains through IBC as Gno.land adds it, and Ethereum once Gno can check BLS12-381 signatures. One light client per chain, one interface for all of them: a realm asks "was this paid?" the same way whichever chain paid it.

**Team**: solo, VuBui6667 on GitHub.
