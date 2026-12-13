#!/usr/bin/env node
// MCP server for btcpay: lets an AI agent open, check and follow Bitcoin invoices on Gno.land.
//
// It reads chains and prepares transactions; it never holds a key. Opening an invoice is a signed
// Gno.land transaction, so the open tool returns the unsigned call and the gnokey command for the
// user (or their wallet) to sign.
//
// Run: node server.ts (Node 22.18+). Environment: BTCPAY_NETWORK=mainnet (default) or onyx picks the
// Gno.land network; BTCPAY_RPC, BTCPAY_CHAIN_ID, BTCPAY_REALM, BTCPAY_RELAY, BTCPAY_ESPLORA,
// BTCPAY_CHECKOUT override single values. Payments use Bitcoin testnet4 on both networks.
import { readFileSync } from "node:fs"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"
import { BtcPay, MAINNET, ONYX, type Invoice } from "../sdk/src/index.ts"

const env = process.env
const base = env.BTCPAY_NETWORK === "onyx" ? ONYX : MAINNET
const pay = new BtcPay({
  rpc: env.BTCPAY_RPC ?? base.rpc,
  chainId: env.BTCPAY_CHAIN_ID ?? base.chainId,
  btcpay: env.BTCPAY_REALM ?? base.btcpay,
  relay: env.BTCPAY_RELAY ?? base.relay,
  esplora: env.BTCPAY_ESPLORA ?? base.esplora,
  checkout: env.BTCPAY_CHECKOUT ?? base.checkout,
})

const server = new McpServer({ name: "btcpay", version: "0.1.0" })

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
})
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }] })
const readOnly = { readOnlyHint: true, openWorldHint: true }

function summary(inv: Invoice): string {
  if (inv.status === "paid") return `Invoice #${inv.id} is paid: ${inv.sats} sats in Bitcoin tx ${inv.paid_tx} (block ${inv.paid_height}).`
  if (inv.status === "expired") return `Invoice #${inv.id} expired unpaid. Open a new one; nobody should pay this one.`
  return `Invoice #${inv.id} is open: pay exactly ${inv.sats} sats to ${inv.address} within about ${inv.blocks_left} Bitcoin blocks. Checkout: ${pay.checkoutUrl(inv.id)}`
}

server.registerTool(
  "btcpay_config",
  {
    title: "btcpay rules",
    description: "btcpay's network, payment window, confirmations allowed, minimum amount and invoice counts.",
    annotations: readOnly,
  },
  async () => {
    try {
      return text({ realm: pay.btcpay, rpc: pay.rpc, chain_id: pay.chainId, ...(await pay.config()) })
    } catch (e) {
      return fail(e)
    }
  },
)

server.registerTool(
  "btcpay_get_invoice",
  {
    title: "Get an invoice",
    description: "One btcpay invoice: merchant, Bitcoin address, exact amount in sats, status (open, paid, expired) and blocks left to pay.",
    inputSchema: { id: z.number().int().nonnegative().describe("Invoice id") },
    annotations: readOnly,
  },
  async ({ id }) => {
    try {
      const inv = await pay.invoice(id)
      return inv ? text({ summary: summary(inv), checkout: pay.checkoutUrl(id), invoice: inv }) : fail(`There is no invoice ${id}.`)
    } catch (e) {
      return fail(e)
    }
  },
)

server.registerTool(
  "btcpay_list_invoices",
  {
    title: "List invoices",
    description: "The newest btcpay invoices, optionally only open, paid or expired ones.",
    inputSchema: {
      status: z.enum(["open", "paid", "expired", "any"]).default("any"),
      max: z.number().int().min(1).max(100).default(20),
    },
    annotations: readOnly,
  },
  async ({ status, max }) => {
    try {
      return text(await pay.invoices(status === "any" ? "" : status, max))
    } catch (e) {
      return fail(e)
    }
  },
)

server.registerTool(
  "btcpay_payment_status",
  {
    title: "Where a payment stands",
    description:
      "For an invoice: whether its payment is unseen, in the Bitcoin mempool, mined with N confirmations (counted by work), or settled on Gno.land. " +
      "Use it to answer 'did they pay?'. Settling needs no action: the Realm Tap relay bot submits the proof once confirmations are reached.",
    inputSchema: { id: z.number().int().nonnegative() },
    annotations: readOnly,
  },
  async ({ id }) => {
    try {
      const inv = await pay.invoice(id)
      if (!inv) return fail(`There is no invoice ${id}.`)
      const payment = inv.status === "open" ? await pay.payment(inv) : null
      const stage =
        inv.status !== "open"
          ? inv.status
          : !payment
            ? "not seen on Bitcoin yet"
            : payment.height === null
              ? "in the mempool, not mined yet"
              : payment.confirmations >= inv.confirmations
                ? "confirmed; the relay bot will settle it within minutes"
                : `mined in block ${payment.height}, ${payment.confirmations} of ${inv.confirmations} confirmations`
      return text({ summary: summary(inv), stage, payment, invoice: inv })
    } catch (e) {
      return fail(e)
    }
  },
)

server.registerTool(
  "btcpay_prepare_invoice",
  {
    title: "Prepare an invoice",
    description:
      "Builds (does not send) the Gno.land transaction that opens a btcpay invoice. Returns the unsigned MsgCall for a wallet such as Adena " +
      "(when caller is given) and the gnokey command to run with the user's own key. Whoever signs becomes the merchant and pays about 0.6 GNOT. " +
      "After it is sent, find the new id in the transaction result or with btcpay_list_invoices.",
    inputSchema: {
      btc_address: z.string().min(14).describe("A Bitcoin address the merchant controls (tb1… on testnet4)"),
      sats: z.number().int().min(1000).describe("Price in sats; the invoice may ask up to 100 more to stay unique"),
      memo: z.string().max(140).default(""),
      confirmations: z.number().int().min(1).max(6).default(1),
      caller: z.string().optional().describe("The g1… address that will sign, for the MsgCall"),
      key_name: z.string().default("your-key").describe("gnokey key name for the command"),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ btc_address, sats, memo, confirmations, caller, key_name }) => {
    try {
      const params = { btcAddress: btc_address, sats, memo, confirmations }
      return text({
        gnokey_command: pay.openCommand(key_name, params),
        adena_msg: caller ? pay.openMsg(caller, params) : "pass caller to get the MsgCall for Adena",
        network: { chain_id: pay.chainId, rpc: pay.rpc },
        next: "Sign and send it, then share the checkout link for the new invoice id.",
      })
    } catch (e) {
      return fail(e)
    }
  },
)

server.registerTool(
  "btcpay_events",
  {
    title: "Invoice events",
    description: "InvoiceOpened and InvoicePaid events from btcpay in a range of Gno.land blocks (at most 100 blocks per call). Omit to_height for the latest.",
    inputSchema: {
      from_height: z.number().int().positive().optional().describe("Defaults to 50 blocks before the latest"),
      to_height: z.number().int().positive().optional(),
    },
    annotations: readOnly,
  },
  async ({ from_height, to_height }) => {
    try {
      const to = to_height ?? (await pay.latestHeight())
      const from = from_height ?? Math.max(1, to - 50)
      if (to < from || to - from > 100) return fail("Ask for 1 to 100 blocks at a time.")
      return text({ from, to, events: await pay.events(from, to) })
    } catch (e) {
      return fail(e)
    }
  },
)

server.registerResource(
  "btcpay-guide",
  "btcpay://guide",
  { title: "How to take bitcoin with btcpay", description: "The integration guide: steps, rules, API and events.", mimeType: "text/markdown" },
  async (uri) => {
    let guide: string
    try {
      guide = readFileSync(new URL("../docs/INTEGRATING.md", import.meta.url), "utf8")
    } catch {
      guide = "See https://github.com/VuBui6667/realm-tap/blob/main/docs/INTEGRATING.md"
    }
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: guide }] }
  },
)

await server.connect(new StdioServerTransport())
