# Demo video script (~3 minutes)

Goal: show a real Bitcoin (testnet4) payment releasing GNOT on Gno.land, with nothing trusted
in between. Record at 1080p; speed up the waits.

## Before recording

- Two Adena accounts on Onyx: **Seller** and **Buyer**, each with a few GNOT from
  https://faucet.gno.land (Onyx).
- A Bitcoin testnet4 wallet with some tBTC from a testnet4 faucet, and a **fresh receive
  address** in a second wallet (or account) for the seller.
- `python3 -m http.server 8765 --directory web`, open http://localhost:8765.
- The testnet4 relay bot running (`scripts/relay_bot.py --network testnet4 ... --swap ...`),
  visible in a terminal.

## Shots

| Time | Screen | Say |
|---|---|---|
| 0:00 | gnoweb: `btcrelay/v2` page | "This is Bitcoin mainnet, verified by Gno. Every header here was checked inside this realm: proof-of-work, difficulty, timestamps, chain work. No oracle." |
| 0:20 | Source tab of the realm, `RequiredBits` in btcspv | "Bitcoin Core's difficulty rules, in Gno, tested against thousands of real blocks." |
| 0:35 | Web app, Seller connected | "Orange Tap uses it to trade GNOT for bitcoin with no custodian." Create order: 5 GNOT for 5,000 sats, seller's tb1 address. |
| 0:55 | Order book | "The GNOT is now locked in the realm." |
| 1:05 | Switch to Buyer, Reserve | "The buyer reserves with a small deposit and gets an exact amount: 5,001 sats, unique to this reservation." Show QR. |
| 1:20 | Bitcoin wallet | Scan or paste, pay exactly 5,001 sats. "Any wallet works." |
| 1:35 | Web app, confirmation blocks filling (time-lapse) | "The relay bot feeds new Bitcoin headers to Gno. Six confirmations." |
| 2:05 | Bot terminal: `claimed order #1 …` | "Anyone can submit the proof; the bot does it. The realm parses the Bitcoin transaction, checks the amount and address, and asks the relay." |
| 2:20 | Buyer's Adena balance, order page `filled` with the txid link | "The buyer has the GNOT. The seller has the bitcoin." |
| 2:35 | `btcinvoice` source | "Any realm can accept bitcoin the same way: parse, check, VerifyTx." |
| 2:50 | README costs table | "16 million gas per header, storage refunded as old blocks are pruned." |

## Backup plan

If testnet4 is slow (it sometimes stalls for an hour), record the payment and the claim in
two sessions, or show `scripts/e2e_local.py` replaying a real mainnet payment on a local chain.
