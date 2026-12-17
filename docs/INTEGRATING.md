# Take bitcoin in your realm

`btcpay` lets any Gno realm ask for a Bitcoin payment and know, on chain, when it has been made,
without a bridge, a custodian or an oracle. It checks the payment against Bitcoin headers that
the relay realm verified itself.

Live on Gno.land mainnet (gnoland-1) and on the Onyx testnet, under the same paths, paid in Bitcoin
testnet4. Start on Onyx: its GNOT is free, and its relay keeps blocks longer (see
[On time](#what-btcpay-guarantees)). The links below open Onyx; on mainnet replace
`onyx.testnets.gno.land` with `gno.land`.

| | Path |
|---|---|
| Invoices | [`gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4) |
| Example integration | [`gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v4`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v4) (source: `gno/r/btcnames`) |
| Checkout page | `https://realm-tap.pages.dev/#/pay/<invoice id>` |
| This guide on the web, with live invoices and a prompt to hand to an AI assistant | https://realm-tap.pages.dev/#/build |

## Three steps

**1. Open an invoice from your realm.** Your realm becomes its merchant.

```go
import "gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4"

func Buy(cur realm, item string) uint64 {
	// a Bitcoin address you control, the price in sats, a memo, confirmations wanted (1 to 6)
	id := btcpay.Open(cross(cur), "tb1q…", 5_000, "item "+item, 1)
	orders.Set(itoa(id), item) // remember what it pays for
	return id
}
```

**2. Send the payer to the checkout page:** `https://realm-tap.pages.dev/#/pay/<id>`. It
shows the QR code and the exact amount, watches the address, and lets anyone submit the proof.
gnoweb also shows each invoice at `/r/…/testnet4/btcpay/v4:<id>`.

**3. Act once it's paid.** No callback is needed: ask btcpay when your realm needs to know.

```go
func Deliver(cur realm, id uint64) {
	if !btcpay.IsPaid(id) {
		panic("not paid yet")
	}
	// hand over orders[id]
}
```

`btcnames` goes one step further and needs no Deliver call: `Owner(name)` simply asks
`btcpay.IsPaid` for the name's invoice whenever someone looks it up. `btcgnomes` (Sats Gnomes,
source `gno/r/btcgnomes`) mints a standard GRC-721 token once its invoice is paid, with `Claim`
(anyone may call it; the relay bot does), and draws each gnome from the paying transaction.

## What btcpay guarantees

- **One payment settles one invoice.** Each open invoice to an address gets an exact amount of its
  own: the amount you asked, or up to 100 sats more when another open invoice to the same address
  already uses it. Read the exact amount with `btcpay.Get(id).Sats` (or `Terms`), not your price.
- **On time.** The payment must be one transaction mined within about 12 blocks after the invoice
  opened. An unpaid invoice expires about 36 blocks after that, and its amount is free again. Blocks
  are counted by proof-of-work, read from the relay: on testnet4 the minimum-difficulty blocks anyone
  can mine in minutes don't use a window up, and a stalled network doesn't either. `BlocksLeft(id)`
  says how many remain. If the relay was behind when the invoice opened, the window is longer by as
  much (next version; `window` in `InvoiceJSON`). On Gno.land mainnet the relay keeps only 24 blocks, so an invoice can expire
  4 to 6 hours after it opened, sometimes sooner, even if it was paid, when its confirmations are slow: ask for 1
  confirmation there.
- **Real Bitcoin work.** `Pay` parses the raw transaction in Gno, checks the output to your
  address, and asks the relay for the Merkle proof and the confirmations you chose. On testnet4
  confirmations are counted by work, so free minimum-difficulty blocks don't count.
- **Anyone may submit the proof**, and the relay bot does it automatically. A submitter can
  delay a payment, never forge one.

## Your responsibilities

- **Trust only invoices you opened.** Anyone can open an invoice, so an id passed in by a user
  proves nothing by itself. Open invoices from your realm and store their ids, or check
  `btcpay.Get(id)`: `MerchantPkg` must be your realm, and `Address` and `AskedSats` must be yours.
- **Stay under the cap with BTC.** A btcpay whose relay follows Bitcoin mainnet (`bitcoin/btcpay`,
  live on Gno.land mainnet) refuses invoices above 10,000 sats; read `max_sats` in `ConfigJSON`. Testnet
  bitcoin has no such cap.
- **Pick confirmations for the value at stake.** 1 for a message, a name or a small sale (a BTC
  invoice takes at most 10,000 sats), more, up to 6, when you sell a lot at once. A
  miner who can outpace the network for that many blocks could fake a payment.
- **Use an address you control**, and preferably a fresh one per realm, so payments to it are
  easy to tell apart.
- On Gno.land mainnet the GNOT is real, and `bitcoin/btcpay` takes BTC. Start with small amounts, and
  read the reviews so far and the known limits in [SECURITY.md](../SECURITY.md).

## From an app off chain, in any language

A web shop, a bot or a backend can use btcpay without writing a realm. Everything goes through
Gno.land's JSON-RPC (`https://rpc.onyx.testnets.gno.land:443` on Onyx).

**Read an invoice.** `abci_query` on the path `vm/qeval` runs a read-only expression; `data` is the
expression in base64. The reply's `result.response.ResponseBase.Data` is base64 of
`("<the JSON, Go-quoted>" string)`.

```bash
EXPR='gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4.InvoiceJSON(1)'
curl -s https://rpc.onyx.testnets.gno.land:443 -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qeval","data":"'"$(printf %s "$EXPR" | base64 | tr -d '\n')"'"}}'
```

`qevalJSON` in [`web/src/lib/gno.ts`](../web/src/lib/gno.ts) does the same in a dozen lines of
TypeScript, unquoting included.

**Open an invoice.** This one is a transaction: a `MsgCall` to `Open`, signed by an account with a
little GNOT (about 17M gas, plus a ~0.55 GNOT storage deposit for the new invoice). The signer
becomes the merchant, so check `merchant` against your own address before you trust an invoice.

- In the browser, the payer's or the shop's Adena wallet signs it: `adena.DoContract` with a
  `/vm.m_call` message (see `callSwap` in [`web/src/lib/adena.ts`](../web/src/lib/adena.ts)).
- On a server, sign with the server's own key: `gnokey` from any language (the relay bot shells
  out to it), Go's `gnoclient` package, or TypeScript's `@gnolang/gno-js-client`.

```bash
gnokey maketx call -pkgpath gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4 -func Open \
  -args tb1q… -args 5000 -args "order 42" -args 1 \
  -gas-wanted 25000000 -gas-fee 25001ugnot -max-deposit 1000000ugnot \
  -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 shop-key
```

The new id is in the transaction's result and in its `InvoiceOpened` event. Send the payer to
the checkout page; the relay bot submits the proof once the payment confirms.

**Learn that it was paid.** btcpay emits two events, readable from every block's
`block_results` on the RPC or from a tx-indexer:

| Event | Attributes |
|---|---|
| `InvoiceOpened` | `id`, `merchant`, `merchant_pkg`, `address`, `sats`, `after`, `pay_window` |
| `InvoicePaid` | `id`, `merchant`, `merchant_pkg`, `sats`, `tx`, `height` |

Or simply poll `Status(id)`: Bitcoin makes a block every ten minutes, so once a minute is plenty.
Expiry is not a transaction and has no event: `Status(id)` turns `expired` about 48 blocks of work
after the invoice opened. Show the payer `blocks_left` from `InvoiceJSON`; its `deadline` is only an
estimate (relay tip + `blocks_left`) that moves out as minimum-difficulty blocks arrive.

If none of your logic lives on Gno.land, a Bitcoin payment processor is the simpler tool. btcpay
earns its place when something on chain (a name, a token, an NFT, GNOT in escrow) should change
because bitcoin was paid, with no one trusted in between.

## Tools: a TypeScript SDK and an MCP server

- [`sdk/`](../sdk): `@realmtap/btcpay`, a zero-dependency TypeScript client for browsers and Node.
  It reads invoices, watches one until it is paid, reads events, looks for the payment on Bitcoin,
  and opens invoices with Adena (or prints the `gnokey` command for a server).
- [`mcp/`](../mcp): an MCP server built on it, so an AI agent can check invoices and payments and
  prepare new invoices. It never holds a key. Add it to Claude Code with
  `claude mcp add btcpay -- node /path/to/realm-tap/mcp/server.ts`.

```ts
import { BtcPay } from "@realmtap/btcpay"
const pay = new BtcPay() // Onyx + testnet4
const id = await pay.openWithAdena(window.adena, { btcAddress: "tb1q…", sats: 5_000, memo: "order 42" })
pay.watch(id, (inv) => inv.status === "paid" && deliver(inv))
```

## API

| Function | Does |
|---|---|
| `Open(cur, btcAddress, sats, memo, confirmations) uint64` | opens an invoice; the caller is its merchant |
| `IsPaid(id) bool` | whether it was paid |
| `Status(id) string` | `open`, `paid` or `expired` |
| `BlocksLeft(id) uint64` | about how many blocks remain to pay, counted by work (0 once the window passed) |
| `Get(id) Invoice` | a copy: `Merchant`, `MerchantPkg`, `Address`, `AskedSats`, `Sats`, `Memo`, `Confirmations`, `After`, `PaidTx`, `PaidHeight` |
| `Terms(id) (merchant, btcAddress, sats, paidTx)` | the same shape as `btcinvoice.Terms` |
| `Pay(cur, id, rawTxHex, height, proofHex, index)` | settles it with a payment; anyone may call |
| `InvoiceJSON(id)`, `InvoicesJSON(status, max)`, `ConfigJSON()` | for web clients |

`proofHex` and `index` are what mempool.space's `/tx/<txid>/merkle-proof` returns (`merkle`
joined, and `pos`); `rawTxHex` is `/tx/<txid>/hex`. Lower level, any realm can also call the relay
directly: `btcrelay.VerifyTx(txid, height, proofHex, index, minConf)`.
