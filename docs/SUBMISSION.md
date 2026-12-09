# DoraHacks submission (Gnome Tavern)

Submitted on 3 December 2026: https://dorahacks.io/build/53005 (under review; editable until
judging). The text below is what the BUIDL page says, kept here so edits start from one place.

**Project name:** Realm Tap
(No "Gno" prefix, per the hackathon rules.)

**One-liner:** Any Gno realm can take bitcoin, and anyone can trade GNOT for bitcoin, with no
custodian, bridge or oracle: a Bitcoin light client written in Gno checks the proof-of-work itself.
Live on Gno.land's Onyx testnet with Bitcoin testnet4 today; Gno.land mainnet planned for Q1 2027.

**Type:** dApp + realms + package + developer tools (DeFi / infrastructure)

**Links**
- GitHub: https://github.com/VuBui6667/realm-tap
- Start here (front page on gnoweb, live numbers): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6
- Web app: https://realm-tap.pages.dev/
- Try it with no wallet (one minute): https://realm-tap.pages.dev/#/replay, a real payment replayed
  with every check redone in the browser, then a live read-only query to the relay realm
- 41-second clip of that page: https://github.com/VuBui6667/realm-tap/releases/download/demo-video-2026-12-03/realm-tap-replay-1080p.mp4
- Demo video (2:28): https://vubui6667.github.io/realm-tap/demo.mp4 (DoraHacks counts a video
  only from YouTube, Vimeo, Loom or a direct file off github.com, so the deploy-web workflow
  copies the 1080p release asset to Pages; 4K: https://github.com/VuBui6667/realm-tap/releases/tag/demo-video-2026-12-03)
- For builders (guide, AI prompt, SDK, MCP): https://realm-tap.pages.dev/#/build
- btcpay, take bitcoin in any realm: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4 (guide: https://github.com/VuBui6667/realm-tap/blob/main/docs/INTEGRATING.md)
- Sats Gnomes, GRC-721 NFTs paid in bitcoin (example integration): https://realm-tap.pages.dev/#/gnomes · https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcgnomes/v4
- Example integration, names paid in bitcoin: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v4
- Swap (Bitcoin testnet4): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v6
- Bitcoin wall (testnet4, post straight from gnoweb): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v4
- Relay, Bitcoin mainnet (real headers): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2
- Relay, Bitcoin testnet4: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2

**Description**

Gno.land had no trustless way to touch Bitcoin. Realm Tap adds one, in Gno, and builds on it:
a payment service any realm can use, a peer-to-peer GNOT ↔ BTC market, and tools for builders
and their AI assistants.

1. `btcspv` (package) is what a Bitcoin light client needs: header parsing, proof-of-work, Bitcoin
   Core's difficulty rules for mainnet and testnet4 (BIP94), chain work, Merkle proofs, raw
   transaction parsing, and segwit/taproot addresses.
2. `btcrelay` (realm) keeps the best Bitcoin header chain. Anyone may submit headers; the realm
   checks each one and follows the heaviest chain, reorgs included. It runs on Onyx for Bitcoin
   mainnet and testnet4, kept at the tip by an open-source bot on GitHub Actions. On testnet4,
   where anyone can mine a minimum-difficulty block in minutes, confirmations are counted by work.
3. `btcpay` (realm) is payments as a service. A realm (or an app) opens an invoice, the payer
   pays an exact amount from any Bitcoin wallet on a shared checkout page, the bot submits the
   proof, and the realm asks `btcpay.IsPaid`. Off-chain apps follow `InvoiceOpened` /
   `InvoicePaid` events. Two example integrations never touch a Bitcoin transaction themselves:
   `btcnames` sells names, and `btcgnomes` sells **Sats Gnomes**, standard GRC-721 NFTs whose art
   is drawn from the Bitcoin transaction that paid for each one: an SVG kept on chain, and the
   same gnome in 3D with three.js on the web app. The gnoweb page shows the 3D render (taken by
   the web app's own scene when the site deploys) above the on-chain SVG.
4. `btcswap` (realm) is the market. A seller locks GNOT and names a Bitcoin address; a buyer
   reserves with a deposit and pays an amount unique to the reservation; after 6 confirmations
   (2 of work on testnet4) anyone submits the proof and the realm releases the GNOT.
5. `btcwall` (realm) publishes a message once it's paid for in sats, straight from gnoweb.
6. **Payment windows are counted in Bitcoin work, not blocks.** On the first live run, a burst of
   empty minimum-difficulty blocks nearly expired two real payments. Windows now read the relay's
   work count, so easy blocks don't use them up and a stalled network doesn't either; on mainnet
   it equals the block count.
7. **For builders:** a `#/build` guide with one prompt to paste into an AI assistant, a
   zero-dependency TypeScript SDK (`sdk/`), and an MCP server (`mcp/`) so agents can check
   invoices and payments and prepare new ones without ever holding a key.

**What makes it Gno-native**
- Readable Go-like consensus code anyone can audit on chain (gnoweb Source tab).
- Cross-realm composition: btcpay, the swap and the wall call the relay; btcnames and btcgnomes call btcpay (btcgnomes on top of the standard GRC-721 package),
  and btcpay records which realm opened each invoice.
- Realms render their own gnoweb pages, forms included (post to the wall, register a name), and
  expose JSON getters and events for apps.
- Storage-deposit aware: pruning old headers refunds their deposit, so a relay at steady state
  costs only gas. Profiling cut the per-header cost from 25M to 16.5M gas and storage from
  7.5 KB to 3.1 KB.

**Ran for real (2 December 2026, Bitcoin testnet4 → Onyx)**
- Wall post #1 paid with 1,282 sats
  ([tx d4057919…](https://mempool.space/testnet4/tx/d4057919f94571d9fd9ef64d6023c34c7e74519a05129c0c483b6b0bc2bf8a67)),
  published by the bot.
- Swap order #1: 5 GNOT for 5,001 sats
  ([tx 536a6dfa…](https://mempool.space/testnet4/tx/536a6dfae8b45f640a2195e5bde19dfe1b93100bb73bc57140b6e04f0ede8cd9)),
  settled after 2 confirmations of work.

**Tested against real Bitcoin data**: mainnet headers across a retarget, 2,117 testnet4 blocks,
real coinbase/legacy/segwit/taproot transactions, and swaps and invoices settled by real mainnet
payments. 40 Gno tests (including fuzzing of the transaction, header and address parsers), 14 bot
tests, 5 SDK tests (live against Onyx) and an MCP smoke test that calls every tool over stdio.
Two independent security reviews: the first found 1 critical and 8 lesser issues; the second, of
btcpay, the work-counted windows and the off-chain tools, found a checkout-blocking amount
squat, a way to escape a payment window by reorging its first block, a reorg double-settle, and
client issues (a late duplicate hiding the real payment, URL overrides on the published site).
All are fixed; what remains is listed in SECURITY.md.

**Roadmap: from one tap to many** (replaces the earlier "Next taps" paragraph; the image is
pinned to a commit so the link keeps working)

![Realm Tap roadmap](https://raw.githubusercontent.com/VuBui6667/realm-tap/02c9509e5f19561abdae6827ba03452f7f483f9d/docs/img/roadmap.png)

Every step keeps the one rule: a realm checks the other chain itself. No bridge, no multisig, no
oracle.

- **Live now (December 2026): Bitcoin, tapped.** Light client, mainnet and testnet4 relays,
  btcpay, the GNOT ↔ BTC market, the wall, Sats Gnomes, btcnames, SDK, MCP server and web app,
  all running on Onyx.
- **Q1 2027: Mainnet.** btcrelay and btcpay on Gno.land mainnet by March, with real bitcoin and
  low caps per order and invoice until the audit is done; the relay bot in one command for
  independent operators; the first outside realms selling for bitcoin through btcpay.
- **Q2 2027: Harden.** An external security audit, then higher caps; close the limits still open
  in SECURITY.md; **proof bounties**, so an invoice or order can tip whoever proves its payment and
  settlement never depends on one bot; longer proof windows (several headers per storage node).
- **H2 2027: Pay and trade.** **Price in dollars, pay in sats**: the checkout converts a USD price
  to exact sats when the invoice opens, and the realm still checks only sats, so no oracle on
  chain. Subscriptions (one invoice per period), a one-tag checkout widget for any website, and
  the swap for any GRC-20 token with partial fills.
- **Next taps: more chains.** Bitcoin Cash (same SHA-256 headers, its own difficulty rule), Cosmos
  chains through IBC as Gno.land adds it, and Ethereum once Gno can check BLS12-381 signatures.
  One light client per chain, one interface for all of them: a realm asks "was this paid?" the
  same way whichever chain paid it.

**Security**: see SECURITY.md (SPV assumptions, order cap, stale-relay guard, known limits).
Hackathon software, unaudited, test networks only.

**Team**: solo, VuBui6667 on GitHub.
