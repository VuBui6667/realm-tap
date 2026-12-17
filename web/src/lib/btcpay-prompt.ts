import { CONFIG } from "@/lib/config"

const REPO = "https://github.com/VuBui6667/realm-tap"

/** Everything an AI coding assistant needs to integrate btcpay, as one Markdown document. */
export function btcpayPrompt(checkoutBase: string) {
  const pay = CONFIG.btcpay
  return `# Integrate btcpay (Realm Tap): context for an AI coding assistant

I want my app to accept Bitcoin payments through **btcpay**, a realm on Gno.land. Use only the facts
below. Do not invent functions, parameters or endpoints; if something I need is not covered here,
say so instead of guessing.

## My app

<!-- Fill this in before sending -->
- What it is: (a Gno realm / a web frontend / a backend in LANGUAGE)
- What should happen once a payment is confirmed:
- Price and what is being sold:

## What btcpay does

1. The app opens an **invoice**: a Bitcoin address the app controls, an amount in sats, a memo, and
   how many confirmations it wants (1 to 6). Whoever opens it is the invoice's **merchant**.
2. btcpay gives the invoice an **exact amount** (the price, or up to 100 sats more so that no two open
   invoices to the same address share an amount). The payer must send exactly that.
3. The payer pays from any Bitcoin wallet, in one transaction.
4. Anyone (normally the Realm Tap relay bot) submits the transaction and its Merkle proof. btcpay
   checks it against Bitcoin headers that the relay realm verified on Gno.land. No oracle or custodian.
5. The invoice becomes **paid**. The app checks this with \`IsPaid(id)\` (on chain) or an event / a
   query (off chain).

## Live deployment

- Network: ${CONFIG.place} (chain id \`${CONFIG.chainId}\`), Bitcoin **testnet4** (addresses start with \`tb1\`)
- btcpay realm: \`${pay}\`
- RPC: \`${CONFIG.rpc}\`
- Checkout page for the payer: \`${checkoutBase}#/pay/<invoice id>\` (QR code, exact amount, live status)
- Example integrations: btcnames (names), ${REPO}/blob/main/gno/r/btcnames/names.gno, and btcgnomes
  (GRC-721 NFTs minted once paid), ${REPO}/blob/main/gno/r/btcgnomes/gnomes.gno
- Full guide: ${REPO}/blob/main/docs/INTEGRATING.md
- TypeScript SDK (no dependencies, browser and Node): ${REPO}/tree/main/sdk. If my app is JavaScript or
  TypeScript, prefer it: \`new BtcPay()\`, \`openWithAdena\`, \`checkoutUrl\`, \`watch\`, \`invoice\`, \`events\`.
- MCP server for AI agents: ${REPO}/tree/main/mcp

## Rules

- **Pay the exact amount**: read \`Get(id).Sats\`; never assume it equals the price.
- **Time window**: the payment must be mined within about 12 Bitcoin blocks (~2 h) after the invoice
  opened. Blocks are counted by proof-of-work, so testnet's easy minimum-difficulty blocks don't use the
  window up. \`BlocksLeft(id)\` says how many remain. An unpaid invoice expires about 36 blocks after that.
- **Trust only invoices you opened.** Anyone can open an invoice. Store the ids your app opened, or
  check \`Get(id).MerchantPkg\` (realm) / \`Get(id).Merchant\` (account), plus \`Address\` and \`AskedSats\`.
- **Confirmations**: 1 for a small sale (a BTC invoice takes at most 10,000 sats), more, up to 6, when you sell a lot at once. On testnet4 they are counted by work.
- **Coins**: \`Open\` and \`Pay\` take no coins. Opening an invoice costs gas plus a storage deposit
  (about 17M gas and ~0.55 GNOT).
- Payments use Bitcoin testnet4, whose coins have no value.

## API (Gno)

\`\`\`go
import "${pay}" // package name: btcpay

func Open(cur realm, btcAddress string, sats uint64, memo string, confirmations uint64) uint64 // memo up to 140 chars; sats >= 1000
func Pay(cur realm, id uint64, rawTxHex string, height uint64, proofHex string, index uint32)  // anyone may call
func IsPaid(id uint64) bool
func Status(id uint64) string    // "open", "paid" or "expired"
func BlocksLeft(id uint64) uint64 // about how many blocks remain to pay, counted by work
func Get(id uint64) Invoice      // ID, Merchant, MerchantPkg, Address, AskedSats, Sats, Memo, Confirmations, After, PaidTx, PaidHeight
func Terms(id uint64) (merchant address, btcAddress string, sats uint64, paidTx string)
func InvoiceJSON(id uint64) string                 // "null" when there is no such invoice
func InvoicesJSON(status string, max int) string   // newest first; status "" for all
func ConfigJSON() string
\`\`\`

## Path A: from a Gno realm

Gno is Go-like. A public function whose first parameter is \`cur realm\` is a crossing function; call
another realm's crossing function with \`cross(cur)\`. When a realm calls \`btcpay.Open\`, that realm
is the merchant (\`MerchantPkg\` is its package path).

\`\`\`go
func Buy(cur realm, item string) uint64 {
	id := btcpay.Open(cross(cur), "tb1q...", 5_000, "item "+item, 1)
	orders.Set(strconv.FormatUint(id, 10), item) // remember what the invoice pays for
	return id // send the payer to ${checkoutBase}#/pay/<id>
}

func Deliver(cur realm, id uint64) {
	if !btcpay.IsPaid(id) {
		panic("not paid yet")
	}
	// hand over what orders[id] says; mark it delivered so it can't be claimed twice
}
\`\`\`

There is no callback into your realm: ask \`IsPaid\` whenever you need to know.

## Path B: from a web app or backend (any language)

**Read** with JSON-RPC \`abci_query\`, path \`vm/qeval\`. \`data\` is base64 of an expression such as
\`${pay}.InvoiceJSON(1)\`. The reply's \`result.response.ResponseBase.Data\` is base64 of the printed
result, e.g. \`("{\\"id\\":1,...}" string)\`: strip \`("\` and \`" string)\`, unquote it as a Go/JSON
string, then parse the JSON. A \`uint64\` prints as \`(12 uint64)\`.

\`\`\`bash
EXPR='${pay}.InvoiceJSON(1)'
curl -s ${CONFIG.rpc} -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qeval","data":"'"$(printf %s "$EXPR" | base64 | tr -d '\\n')"'"}}'
\`\`\`

Invoice JSON fields: \`id, merchant, merchant_pkg, address, asked_sats, sats, memo, confirmations,
after, deadline, blocks_left, status, paid_tx, paid_height\`. \`deadline\` is an estimate (relay tip +
\`blocks_left\`) that moves out as easy testnet blocks arrive; \`blocks_left\` is what to show the payer.

**Open an invoice** with a signed transaction (\`MsgCall\` to \`Open\`). The signing account becomes the
merchant and pays the gas. Arguments are strings.

- Browser, with the Adena wallet extension (\`window.adena\`):

\`\`\`ts
await adena.DoContract({
  messages: [{
    type: "/vm.m_call",
    value: { caller: myAddress, send: "", pkg_path: "${pay}", func: "Open",
             args: ["tb1q...", "5000", "order 42", "1"] },
  }],
  networkInfo: { chainId: "${CONFIG.chainId}", rpcUrl: "${CONFIG.rpc}" },
})
\`\`\`

- Server, with the server's own key: the \`gnokey\` CLI from any language, Go's \`gnoclient\` package, or
  TypeScript's \`@gnolang/gno-js-client\`.

\`\`\`bash
gnokey maketx call -pkgpath ${pay} -func Open \\
  -args tb1q... -args 5000 -args "order 42" -args 1 \\
  -gas-wanted 25000000 -gas-fee 25001ugnot -max-deposit 1000000ugnot \\
  -broadcast -chainid ${CONFIG.chainId} -remote ${CONFIG.rpc} shop-key
\`\`\`

The new id is in the transaction result (\`(7 uint64)\`) and in its \`InvoiceOpened\` event.

**Learn that it was paid**: either poll \`Status(id)\` (once a minute is plenty), or read events from
each block's \`block_results\` on the RPC (\`result.results.deliver_tx[].ResponseBase.Events\`), keeping
those whose \`pkg_path\` is \`${pay}\`:

| Event | Attributes |
|---|---|
| \`InvoiceOpened\` | id, merchant, merchant_pkg, address, sats, after, pay_window |
| \`InvoicePaid\` | id, merchant, merchant_pkg, sats, tx, height |

Expiry is not a transaction and has no event: \`Status(id)\` turns \`expired\` about 48 blocks of work
after the invoice opened.

## What I want from you

Write the integration for my app as described above: open an invoice when the user buys, send them to
the checkout page, and act once the invoice is paid. Follow the rules, keep the ids the app opened, and
point out anything I must decide (address, price, confirmations, where to keep the key).
`
}
