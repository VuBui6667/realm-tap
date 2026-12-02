# Demo video script (about 3 minutes)

Goal: show real Bitcoin (testnet4) payments acting on Gno.land with nothing trusted in between:
one realm publishes a message, another releases GNOT. Record at 1080p; speed up the waits.

## Before recording

- **Gno side.** Two Adena accounts on Onyx, **Seller** and **Buyer**, each with a few GNOT from
  https://faucet.gno.land (Onyx). Add the network in Adena if asked (chain id `onyx-1`,
  RPC `https://rpc.onyx.testnets.gno.land:443`; the web app offers it on Connect).
- **Bitcoin side.** A testnet4 wallet with about 50,000 tBTC sats from a testnet4 faucet, for
  example Electrum started with `--testnet4`, or Sparrow on testnet4. The **seller** needs a
  fresh receive address in a second wallet or account.
- **Check the relays are current:** https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v3
  should show a tip checked within the last ~10 minutes. The bots run every 10 minutes on
  GitHub Actions (Actions tab › Relay bots); "Run workflow" there forces a run.
- Open in tabs: the front page above, https://vubui6667.github.io/realm-tap/ , the Actions tab.
- Testnet4 blocks are irregular. Record the wall first (1 confirmation), then the swap
  (2 confirmations counted by work, often 20–40 minutes). Time-lapse the waits.

## Shots

| Time | Screen | Say |
|---|---|---|
| 0:00 | gnoweb: the `realmtap` front page | "Realm Tap taps other chains from Gno realms. This is a Bitcoin light client written in Gno: realms check Bitcoin's proof-of-work themselves. No bridge, no custodian, no oracle." |
| 0:15 | gnoweb: mainnet relay `btcrelay/v2` | "This relay follows real Bitcoin mainnet. Every header was checked inside the realm: it links to its parent, has exactly the difficulty Bitcoin requires, meets it, and follows the heaviest chain." |
| 0:30 | gnoweb: `testnet4/btcwall/v3`, fill the form (message, 1,337 sats), sign with Adena | "Any realm can accept bitcoin. Here's a wall: I post a message from gnoweb and ask to pay 1,337 sats." |
| 0:45 | Bitcoin wallet: pay exactly 1,337 sats to the wall's address | "From any Bitcoin wallet. The exact amount ties the payment to my post." |
| 0:55 | Web app › Wall, your post's card (time-lapse to "Confirmed") | "Gno doesn't trust a server about this: it waits for the payment to be in a block the relay verified." |
| 1:05 | Actions log `published wall post #…`, then the message on the wall | "Anyone can submit the proof; the bot did. The realm parsed the Bitcoin transaction itself and published the message." |
| 1:20 | Web app › Market, Seller: List GNOT, 5 GNOT for 5,000 sats, seller's tb1 address | "The same light client runs a GNOT-for-bitcoin market. The seller's GNOT is now locked in the realm." |
| 1:35 | Buyer: Reserve | "The buyer reserves with a 1 GNOT deposit and gets an exact amount, unique to this reservation." Show the QR code and the payment window. |
| 1:50 | Bitcoin wallet: pay exactly that amount | "Paid straight to the seller. No escrow on the Bitcoin side." |
| 2:00 | Pay page, time-lapse of the window and "1 of 2 confirmations" | "On testnet4 anyone can mine free minimum-difficulty blocks, so the relay counts confirmations by proof-of-work, not by blocks." |
| 2:20 | Actions log `claimed order #…`, the order page "Settled", Buyer's balance in Adena | "The bot submitted the proof; the realm checked amount, address, window and work, and released the GNOT. The buyer has GNOT, the seller has bitcoin." |
| 2:40 | gnoweb: Source tab of `btcwall/v3`, the `Confirm` function | "Accepting bitcoin in your own realm is a few dozen lines: parse the transaction, check it, ask the relay." |
| 2:50 | Front page, "What you are trusting" | "You trust Bitcoin's proof-of-work and code you can read. Hackathon software, test networks only, and Bitcoin is only the first tap." |

## If something stalls

- **No new blocks for a while:** testnet4 sometimes pauses. Record the post or the
  reservation, stop, and record the confirmation in a second session.
- **Payment confirmed but not published or claimed after 10 minutes:** run the Relay bots
  workflow by hand, or press **Publish my message** / **Claim GNOT for the buyer** in the web
  app; anyone may submit the proof.
- **Last resort:** `scripts/e2e_local.py` replays a real mainnet payment on a local chain.
