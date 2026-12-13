// Starts the server over stdio with the official MCP client and calls every tool against Onyx.
import assert from "node:assert/strict"
import { test } from "node:test"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

type TextResult = { isError?: boolean; content: { type: string; text: string }[] }
const json = (r: unknown) => JSON.parse((r as TextResult).content[0].text)

test("the btcpay MCP server answers over stdio", async () => {
  const client = new Client({ name: "smoke", version: "0" })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [new URL("./server.ts", import.meta.url).pathname], env: { ...process.env, BTCPAY_NETWORK: process.env.BTCPAY_NETWORK ?? "onyx" } as Record<string, string> }))
  try {
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      "btcpay_config", "btcpay_events", "btcpay_get_invoice", "btcpay_list_invoices", "btcpay_payment_status", "btcpay_prepare_invoice",
    ])

    const cfg = json(await client.callTool({ name: "btcpay_config", arguments: {} }))
    assert.equal(cfg.network, "bitcoin-testnet4")

    const one = json(await client.callTool({ name: "btcpay_get_invoice", arguments: { id: 1 } }))
    assert.match(one.summary, /^Invoice #1 is (open|paid|expired)/)

    const missing = (await client.callTool({ name: "btcpay_get_invoice", arguments: { id: 999999 } })) as TextResult
    assert.equal(missing.isError, true)

    const list = json(await client.callTool({ name: "btcpay_list_invoices", arguments: { status: "any", max: 3 } }))
    assert.ok(Array.isArray(list) && list.length >= 1)

    const st = json(await client.callTool({ name: "btcpay_payment_status", arguments: { id: 1 } }))
    assert.equal(typeof st.stage, "string")

    const prep = json(await client.callTool({
      name: "btcpay_prepare_invoice",
      arguments: { btc_address: "tb1qmzn5kq06s7d0kzjsecnctwfarnh343ptqy99mg", sats: 5000, memo: "order 42", caller: "g1me", key_name: "shop" },
    }))
    assert.match(prep.gnokey_command, /-func Open .* shop$/)
    assert.deepEqual(prep.adena_msg.value.args, ["tb1qmzn5kq06s7d0kzjsecnctwfarnh343ptqy99mg", "5000", "order 42", "1"])

    const bad = (await client.callTool({ name: "btcpay_prepare_invoice", arguments: { btc_address: "tb1qmzn5kq06s7d0kzjsecnctwfarnh343ptqy99mg", sats: 10 } })) as TextResult
    assert.equal(bad.isError, true)

    const ev = json(await client.callTool({ name: "btcpay_events", arguments: {} }))
    assert.ok(Array.isArray(ev.events) && ev.to - ev.from === 50)

    const guide = await client.readResource({ uri: "btcpay://guide" })
    const doc = guide.contents[0]
    assert.ok("text" in doc && /Take bitcoin in your realm/.test(doc.text))
  } finally {
    await client.close()
  }
})
