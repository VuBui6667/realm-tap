# @realmtap/btcpay

Take bitcoin in any app through [btcpay](../docs/INTEGRATING.md), a realm on Gno.land that checks
Bitcoin payments against headers it verified itself. No bridge, no custodian, no oracle.

- **No dependencies.** Runs anywhere `fetch` does: browsers, Node 18+, Deno, Bun, workers.
- Reads btcpay over Gno.land's JSON-RPC, follows its events, looks for payments on Bitcoin
  (mempool.space by default), and builds the transaction that opens an invoice.
- Signing stays with a wallet (Adena) or your server's key (gnokey). The SDK never sees a key.

Defaults point at the live deployment on Gno.land mainnet (gnoland-1), with Bitcoin testnet4 payments.
`new BtcPay(ONYX)` uses the same realms on the Onyx testnet, where GNOT is free.

## Use it

Not on npm yet: copy `src/index.ts` into your project, or build `dist/` with `npm run build`.

```ts
import { BtcPay, ONYX } from "@realmtap/btcpay"

const pay = new BtcPay() // Gno.land mainnet + testnet4; new BtcPay(ONYX) for the testnet, or pass { rpc, btcpay, esplora, … }

// 1. Open an invoice. In the browser, the user's Adena wallet signs and becomes the merchant:
const id = await pay.openWithAdena(window.adena, { btcAddress: "tb1q…", sats: 5_000, memo: "order 42" })
//    On a server, run the gnokey command with your own key (from any language):
console.log(pay.openCommand("shop-key", { btcAddress: "tb1q…", sats: 5_000, memo: "order 42" }))

// 2. Send the payer to the checkout page (QR code, exact amount, live status).
location.href = pay.checkoutUrl(id)

// 3. Know when it's paid.
const stop = pay.watch(id, (invoice) => {
  if (invoice.status === "paid") deliver(invoice)
  else if (invoice.status === "open") showBlocksLeft(invoice.blocks_left)
})
```

## API

| Method | Does |
|---|---|
| `invoice(id)` | one invoice, or `null` |
| `invoices(status?, max?)` | newest first; status `open`, `paid`, `expired` or `""` |
| `status(id)`, `isPaid(id)`, `blocksLeft(id)` | single answers |
| `config()` | btcpay's rules and counters |
| `checkoutUrl(id)` | the payer's page |
| `openMsg(caller, params)` | the unsigned `MsgCall` (Adena, gno-js-client) |
| `openWithAdena(adena, params)` | opens with the Adena wallet, returns the id |
| `openCommand(keyName, params)` | the `gnokey` command for a server |
| `payment(invoice)` | where the payment stands on Bitcoin: `null`, mempool, or mined with N confirmations |
| `watch(id, onChange, intervalMs?)` | calls back on every change until paid or expired; returns `stop` |
| `events(fromHeight, toHeight?)` | `InvoiceOpened` / `InvoicePaid` events in Gno.land blocks |
| `qeval(pkgPath, expr)` | any read-only expression, raw |

`params` is `{ btcAddress, sats, memo?, confirmations? }`: sats at least 1,000, memo up to 140
characters, confirmations 1 to 6 (default 1).

## Rules worth knowing

- **Show the payer `invoice.sats`, not your price.** It can be up to 100 sats more, so that two
  open invoices to one address never share an amount.
- **About 12 blocks to pay**, counted by proof-of-work, so testnet's easy blocks don't use them up.
  `blocks_left` says how many remain.
- **Trust only invoices you opened**: check `merchant` (or `merchant_pkg`) and `address`.
- You never submit the proof: the Realm Tap relay bot does, and anyone may.

## Test

```bash
npm test             # Node 22.18+: offline tests, plus live reads of Onyx and mempool.space
OFFLINE=1 npm test   # offline only
```

Reviews so far and known limits: [SECURITY.md](https://github.com/VuBui6667/realm-tap/blob/main/SECURITY.md).
