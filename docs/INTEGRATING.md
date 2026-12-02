# Take bitcoin in your realm

`btcpay` lets any Gno realm ask for a Bitcoin payment and know, on chain, when it has been made,
without a bridge, a custodian or an oracle. It checks the payment against Bitcoin headers that
the relay realm verified itself.

Live on Gno.land Onyx (Bitcoin testnet4):

| | Path |
|---|---|
| Invoices | [`gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay) |
| Example integration | [`gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames`](https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames) (source: `gno/r/btcnames`) |
| Checkout page | `https://vubui6667.github.io/realm-tap/#/pay/<invoice id>` |
| This guide on the web, with live invoices | https://vubui6667.github.io/realm-tap/#/build |

## Three steps

**1. Open an invoice from your realm.** Your realm becomes its merchant.

```go
import "gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay"

func Buy(cur realm, item string) uint64 {
	// a Bitcoin address you control, the price in sats, a memo, confirmations wanted (1 to 6)
	id := btcpay.Open(cross(cur), "tb1q…", 5_000, "item "+item, 1)
	orders.Set(itoa(id), item) // remember what it pays for
	return id
}
```

**2. Send the payer to the checkout page:** `https://vubui6667.github.io/realm-tap/#/pay/<id>`. It
shows the QR code and the exact amount, watches the address, and lets anyone submit the proof.
gnoweb also shows each invoice at `/r/…/testnet4/btcpay:<id>`.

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
`btcpay.IsPaid` for the name's invoice whenever someone looks it up.

## What btcpay guarantees

- **One payment settles one invoice.** Each open invoice to an address gets an exact amount of its
  own: the amount you asked, or up to 100 sats more when another open invoice to the same address
  already uses it. Read the exact amount with `btcpay.Get(id).Sats` (or `Terms`), not your price.
- **On time.** The payment must be one transaction mined within 12 blocks after the invoice
  opened. An unpaid invoice expires 36 blocks after that, and its amount is free again.
- **Real Bitcoin work.** `Pay` parses the raw transaction in Gno, checks the output to your
  address, and asks the relay for the Merkle proof and the confirmations you chose. On testnet4
  confirmations are counted by work, so free minimum-difficulty blocks don't count.
- **Anyone may submit the proof**, and the relay bot does it automatically. A submitter can
  delay a payment, never forge one.

## Your responsibilities

- **Trust only invoices you opened.** Anyone can open an invoice, so an id passed in by a user
  proves nothing by itself. Open invoices from your realm and store their ids, or check
  `btcpay.Get(id)`: `MerchantPkg` must be your realm, and `Address` and `AskedSats` must be yours.
- **Pick confirmations for the value at stake.** 1 for a message or a name, 6 for real money on
  mainnet. A miner who can outpace the network for that many blocks could fake a payment.
- **Use an address you control**, and preferably a fresh one per realm, so payments to it are
  easy to tell apart.
- Unaudited hackathon software on test networks.

## API

| Function | Does |
|---|---|
| `Open(cur, btcAddress, sats, memo, confirmations) uint64` | opens an invoice; the caller is its merchant |
| `IsPaid(id) bool` | whether it was paid |
| `Status(id) string` | `open`, `paid` or `expired` |
| `Get(id) Invoice` | a copy: `Merchant`, `MerchantPkg`, `Address`, `AskedSats`, `Sats`, `Memo`, `Confirmations`, `After`, `Deadline`, `PaidTx`, `PaidHeight` |
| `Terms(id) (merchant, btcAddress, sats, paidTx)` | the same shape as `btcinvoice.Terms` |
| `Pay(cur, id, rawTxHex, height, proofHex, index)` | settles it with a payment; anyone may call |
| `InvoiceJSON(id)`, `InvoicesJSON(status, max)`, `ConfigJSON()` | for web clients |

`proofHex` and `index` are what mempool.space's `/tx/<txid>/merkle-proof` returns (`merkle`
joined, and `pos`); `rawTxHex` is `/tx/<txid>/hex`. Lower level, any realm can also call the relay
directly: `btcrelay.VerifyTx(txid, height, proofHex, index, minConf)`.
