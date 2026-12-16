# Demo video script (about 3½ minutes)

Goal: show real Bitcoin (testnet4) payments acting on Gno.land with nothing trusted in between,
then show how another builder plugs in. Three payments: a wall post, a GNOT-for-bitcoin swap, and
a name bought through btcpay. Record at 1080p; time-lapse the waits.

## Before recording

- **Gno side.** Two Adena accounts on Onyx, **Seller** and **Buyer**, each with a few GNOT. Add
  the network in Adena if asked (chain id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`;
  the web app offers it on Connect).
- **Bitcoin side.** Sparrow (Tools › Restart in Testnet4, server: public mempool.space) or
  Electrum `--testnet4`, with about 20,000 tBTC sats in the Buyer's wallet. The Seller needs a
  receive address in a second wallet.
- **Fees.** Use at least the fee the payment card suggests (mempool.space's half-hour rate, usually
  1 sat/vB on testnet4). A 0.5 sat/vB payment can sit in the mempool for hours.
- **Relays current:** the front page
  https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v6 shows a
  tip checked in the last few minutes. The bot runs every 2 minutes on GitHub Actions (Actions ›
  Relay bots); "Run workflow" starts it if the chain of runs ever stops.
- **MCP (for the last part):** `cd mcp && npm install`, then
  `claude mcp add btcpay -- node "$PWD/server.ts"`.
- Tabs: the front page, https://realm-tap.pages.dev/ , the Actions tab, and
  https://realm-tap.pages.dev/#/gnomes . (btcnames/v4 works the same way, if you'd rather
  show a name: Register from gnoweb, then its invoice's Pay link.)
- **Testnet4 is irregular.** Real blocks can be 20 to 60 minutes apart, with runs of easy blocks in
  between. Start all three payments early, then record each part once its payment confirms.

## Shots

| Time | Screen | Say |
|---|---|---|
| 0:00 | gnoweb: the `realmtap/v6` front page | "Realm Tap taps other chains from Gno realms. It's a Bitcoin light client written in Gno: realms check Bitcoin's proof-of-work themselves. No bridge, no custodian, no oracle." |
| 0:15 | gnoweb: mainnet relay `btcrelay/v2` | "This relay follows real Bitcoin mainnet. Every header is checked in the realm: it links to its parent, carries the difficulty Bitcoin requires, meets it, and the heaviest chain wins." |
| 0:30 | gnoweb: `testnet4/btcwall/v4`, fill the form (message, 1,337 sats), sign with Adena | "Any realm can take bitcoin. This wall publishes a message once it's paid. I post from gnoweb and ask to pay 1,337 sats." |
| 0:45 | Web app › Wall, your post's card: "About 12 blocks left · use at least 1 sat/vB"; pay from the wallet | "Any Bitcoin wallet. The exact amount ties the payment to my post. The window is counted in proof-of-work, so the free blocks anyone can mine on testnet don't run it out." |
| 1:00 | Time-lapse to "Confirmed", Actions log `published wall post #…`, the message on the wall | "Gno waits for the payment to be in a block the relay verified. Anyone can submit the proof; the bot did, and the realm parsed the Bitcoin transaction itself." |
| 1:15 | Web app › Market, Seller: **Sell GNOT**, 5 GNOT at 1,000 sats each, seller's tb1 address, **Lock 5 GNOT and list it** | "The same light client runs a GNOT-for-bitcoin market. The seller's GNOT is locked in the realm." |
| 1:30 | Buyer: Reserve; the order page with the QR code and the window of 12 blocks of work | "The buyer reserves with a 1 GNOT deposit and gets an amount unique to this reservation." |
| 1:40 | Wallet: pay exactly that amount | "Paid straight to the seller. No escrow on the Bitcoin side." |
| 1:50 | Time-lapse: "1 of 2 confirmations", then Actions log `claimed order #…`, the order "Settled", Buyer's balance in Adena | "Confirmations are counted by work too. Once there are two, the realm checks amount, address, window and work, and releases the GNOT. The buyer has GNOT, the seller has bitcoin." |
| 2:10 | Web app › Gnomes: **Mint a gnome** (3,000 sats), sign with Adena; it opens the checkout page | "Now the part for builders. btcpay turns this into invoices any realm can open. Sats Gnomes is a standard GRC-721 collection that never touches a Bitcoin transaction: it opens an invoice and asks btcpay whether it's paid." |
| 2:30 | Checkout page `#/pay/<id>`: pay, time-lapse to Paid; the gallery shows the new gnome, click it and turn it in 3D, then its gnoweb page | "A shared checkout page; the bot settles the invoice and mints the gnome. Its look is drawn from my Bitcoin transaction, so anyone can check where it came from: in 3D here, as an SVG on chain." |
| 2:45 | Web app › Build: **Copy prompt**, paste into Claude with "My app: …" filled in | "To integrate, copy one prompt into your AI assistant. It has the live paths, the rules and working code for a realm, a web app or a backend." |
| 3:00 | Claude Code with the MCP server: "Has invoice <id> been paid?" → `btcpay_payment_status` | "Or give your agent the MCP server: it can check invoices and payments and prepare new ones, and it never holds a key. There's a zero-dependency TypeScript SDK too." |
| 3:15 | Front page, "What you are trusting" | "You trust Bitcoin's proof-of-work and code you can read. Hackathon software on test networks, and Bitcoin is only the first tap." |

## Proof it already ran (2 December 2026)

If the network stalls on recording day, show these real runs on testnet4 and Onyx:

- **Wall post #1**, "gm from Bitcoin testnet4 🧡", paid with 1,282 sats in
  [d4057919…](https://mempool.space/testnet4/tx/d4057919f94571d9fd9ef64d6023c34c7e74519a05129c0c483b6b0bc2bf8a67)
  (block 164,377) and published by the relay bot:
  https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v2
- **Swap order #1**, 5 GNOT for 5,001 sats, paid in
  [536a6dfa…](https://mempool.space/testnet4/tx/536a6dfae8b45f640a2195e5bde19dfe1b93100bb73bc57140b6e04f0ede8cd9)
  (block 164,377), settled after 2 confirmations of work:
  https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v3:1

Those two ran on the earlier versions, whose windows were counted in blocks. A run of empty
minimum-difficulty blocks nearly expired both that day, which is why windows are now counted by
work (wall v4, swap v6, btcpay v4).

## If something stalls

- **No new blocks for a while:** testnet4 pauses sometimes. Record up to the payment, stop, and
  record the confirmation later. Windows counted by work don't run out while the network is quiet.
- **Confirmed but not published, claimed or settled after 10 minutes:** run the Relay bots
  workflow by hand, or press **Publish my message**, **Claim GNOT for the buyer** or **Settle the
  invoice** in the web app. Anyone may submit the proof.
- **Last resort:** `scripts/e2e_local.py` replays a real mainnet payment on a local chain.
