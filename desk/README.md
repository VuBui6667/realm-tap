# Agent desk

A program that keeps GNOT for sale on [btcswap](../gno/r/btcswap) at the market price, without
holding its owner's key. See it live at [`#/desk`](https://realm-tap.pages.dev/#/desk).

It signs with a **Gno.land session key**. The owner opens the session once; after that the chain,
not this code, decides what the desk may do:

| If someone stole the desk's key and tried to | What stops them |
|---|---|
| send the owner's GNOT somewhere | the chain: only calls to the swap realm are allowed |
| call another realm, run code or deploy as the owner | the chain, same rule |
| spend more than the limit (orders, storage deposits and gas together) | the chain: the spend limit |
| carry on after the end date, or after the owner revokes | the chain |
| sell under the floor price | **only this code** |
| have buyers pay an address of their own | **only this code** |

[`#/desk`](https://realm-tap.pages.dev/#/desk) lets anyone check this: **Try to break it** asks the chain, from
your browser, what would happen if the desk's key signed a transfer, a call to another realm, an order
past the limit or a permission for another key, and shows the chain's own words. These are dry runs
(`.app/simulate`), for which the node checks everything but the signature, so the page needs no key.
Running code and deploying do need a real signature: `desk.py guardrails` covers running code.

The last two matter: a session cannot check a call's arguments, so a thief could sell the owner's
GNOT to themselves for next to nothing. **The spend limit is the most the owner can lose.** Set it
to an amount you could lose.

Payments on this swap are Bitcoin **testnet4** coins, which have no value. GNOT the desk sells on
Gno.land mainnet is in effect given away, up to the limit.

## What it does

Every five minutes it:

1. reads its session from the chain, and stops if there is none, it ended or its limit is used up;
2. takes the median GNOT price of KuCoin, Kraken, MEXC and HTX, and the median BTC price of
   mempool.space, Coinbase and Kraken. It does nothing if fewer than two answer or they disagree
   by more than `max_price_gap_pct`;
3. ends lapsed reservations of its own orders, and withdraws orders that fell under the market.
   It first looks for the payment on mempool.space: a reservation that was paid in time stays until
   the GNOT is released, even when the swap already lets anyone end it
   ([why that can happen](../SECURITY.md#known-limits));
4. posts one order per spread in the policy, while the limit and the owner's balance allow.

It never touches orders the owner posted by hand. Its own are the owner's orders that pay an address
in `payouts.<network>.txt`. It keeps no state: the order book is its memory. It reads the swap's
newest 100 orders, so it loses sight of one of its own once 100 newer ones exist.

[`policy.json`](policy.json):

| Field | Meaning |
|---|---|
| `spreads_pct` | percent over the market, one order for each |
| `order_gnot`, `max_order_gnot` | order size; it grows up to the maximum when 1,000 sats, the swap's minimum, needs it |
| `min_sats_per_gnot` | the floor: it never asks less |
| `reprice_below_pct`, `reprice_above_pct` | withdraw an order this far under its market; replace one this far over its target |
| `keep_owner_gnot` | leave at least this much in the owner's account |
| `max_price_gap_pct` | how far the exchanges may disagree |

## Run one

Python 3 (standard library only) and `gnokey`, built as in the [main README](../README.md#run-the-tests).
For your own desk pass `--owner <g1addr>`, and start with empty payout lists.

```bash
python3 desk/desk.py keygen                       # the desk's key, in ~/.realm-tap/desk
python3 desk/desk.py payouts --count 20           # testnet4 addresses; their keys stay in ~/.realm-tap
python3 desk/desk.py grant --limit 50 --owner-key mykey   # prints the command the owner runs, and the one that ends it
python3 desk/desk.py guardrails                   # tries what must be refused; sends nothing, costs nothing
python3 desk/desk.py run                          # or: run --once
python3 desk/desk.py status
```

All of them take `--network mainnet|onyx|local` (mainnet by default). Try Onyx first: its GNOT is free.

**Choosing the limit.** An order uses it up by its GNOT plus about 0.6 GNOT of storage deposit and
gas, and withdrawing the order does not give that back. 50 GNOT is about four orders of 11.

**Payout addresses.** btcswap accepts each address once, so every order uses one up, withdrawn or
not. Keep a separate list for each Gno.land network.

**Around the clock.** [`desk.yml`](../.github/workflows/desk.yml) runs it on GitHub Actions for
mainnet and Onyx. [`to_github.sh`](to_github.sh) gives the workflow the desk's key as a secret,
never the owner's. Without that secret the workflow does nothing.

## Tests

`python3 -I desk/test_desk.py`: 29 tests of the pricing, the ladder, the limit and the address code.
