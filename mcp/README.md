# btcpay MCP server

Lets an AI agent (Claude, Cursor, any MCP client) work with btcpay invoices on Gno.land: check
rules, look up invoices, tell whether a payment has arrived on Bitcoin, follow events, and prepare
the transaction that opens a new invoice.

It reads chains and prepares transactions; **it never holds a key**. Opening an invoice is a signed
Gno.land transaction, so `btcpay_prepare_invoice` returns the unsigned call (for Adena) and the
`gnokey` command for the user to run with their own key.

## Tools

| Tool | Does |
|---|---|
| `btcpay_config` | network, payment window, confirmations, minimum amount, counts |
| `btcpay_get_invoice` | one invoice with a one-line summary and its checkout link |
| `btcpay_list_invoices` | newest invoices, optionally open, paid or expired only |
| `btcpay_payment_status` | not seen, in the mempool, mined with N of M confirmations, or settled |
| `btcpay_prepare_invoice` | the unsigned `MsgCall` and the `gnokey` command that open an invoice |
| `btcpay_events` | `InvoiceOpened` / `InvoicePaid` events in up to 100 Gno.land blocks |

Resource `btcpay://guide` is the integration guide.

## Run it

Node 22.18 or later (it runs the TypeScript directly).

```bash
cd mcp && npm install
```

Claude Code:

```bash
claude mcp add btcpay -- node /path/to/realm-tap/mcp/server.ts
```

Claude Desktop, Cursor and other clients (`mcpServers` in their config):

```json
{ "mcpServers": { "btcpay": { "command": "node", "args": ["/path/to/realm-tap/mcp/server.ts"] } } }
```

Defaults point at Gno.land mainnet (gnoland-1) with Bitcoin testnet4; `BTCPAY_NETWORK=onyx` picks the
Onyx testnet. Override single values with `BTCPAY_RPC`,
`BTCPAY_CHAIN_ID`, `BTCPAY_REALM`, `BTCPAY_RELAY`, `BTCPAY_ESPLORA`, `BTCPAY_CHECKOUT`.

## Test

```bash
npm test         # starts the server over stdio with the official MCP client and calls every tool on Onyx (BTCPAY_NETWORK=mainnet for mainnet)
npm run typecheck
```

Built on [`sdk/`](../sdk), the zero-dependency TypeScript client. Reviews so far
and known limits: [SECURITY.md](../SECURITY.md).
