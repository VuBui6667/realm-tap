// Offline tests always run; the live ones read Gno.land Onyx and mempool.space (skip with OFFLINE=1).
import assert from "node:assert/strict"
import { test } from "node:test"
import { BtcPay, MAINNET, ONYX, parseBool, parseJSONString, parseString, parseUint } from "../src/index.ts"

const live = process.env.OFFLINE ? test.skip : test

test("parses what qeval prints", () => {
  assert.equal(parseString('("open" string)\n\n'), "open")
  assert.equal(parseString("( string)\n"), "")
  assert.deepEqual(parseJSONString('("{\\"id\\":1,\\"memo\\":\\"a \\\\\\"b\\\\\\"\\"}" string)'), { id: 1, memo: 'a "b"' })
  assert.equal(parseUint("(12 uint64)\n"), 12)
  assert.equal(parseBool("(true bool)"), true)
  assert.throws(() => parseUint('("x" string)'))
})

test("builds the call that opens an invoice", () => {
  const pay = new BtcPay()
  const msg = pay.openMsg("g1me", { btcAddress: "tb1qxyz0000000000000", sats: 5000, memo: "order 42" })
  assert.deepEqual(msg.value, { caller: "g1me", send: "", pkg_path: MAINNET.btcpay, func: "Open", args: ["tb1qxyz0000000000000", "5000", "order 42", "1"] })
  assert.match(pay.openCommand("shop", { btcAddress: "tb1qxyz0000000000000", sats: 5000, memo: "it's" }), /-args 'it'\\''s' -args 1 .* shop$/)
  assert.throws(() => pay.openMsg("g1me", { btcAddress: "tb1qmzn5kq06s7d0kzjsecnctwfarnh343ptqy99mg", sats: 999 }), /at least 1,000/)
  assert.throws(() => pay.openCommand("x; rm -rf ~", { btcAddress: "tb1qxyz0000000000000", sats: 5000 }), /keyName/)
  assert.throws(() => pay.openMsg("g1me", { btcAddress: "tb1q' -args 1", sats: 5000 }), /Bitcoin address/)
  assert.throws(() => pay.openMsg("g1me", { btcAddress: "tb1qmzn5kq06s7d0kzjsecnctwfarnh343ptqy99mg", sats: 5000, confirmations: 7 }), /1 to 6/)
  assert.equal(pay.checkoutUrl(7), MAINNET.checkout + "7")
  assert.equal(new BtcPay(ONYX).chainId, "onyx-1")
  assert.equal(new BtcPay(ONYX).checkoutUrl(7), "https://realm-tap.pages.dev/?network=onyx#/pay/7")
})

live("reads btcpay on Onyx", async () => {
  const pay = new BtcPay(ONYX)
  const cfg = await pay.config()
  assert.equal(cfg.network, "bitcoin-testnet4")
  assert.equal(cfg.pay_window, 12)
  const inv = await pay.invoice(1)
  assert.ok(inv)
  assert.equal(/\/testnet4\/btcnames\/v\d+$/.test(inv.merchant_pkg), true)
  assert.equal(await pay.status(1), inv.status)
  assert.equal(await pay.isPaid(1), inv.status === "paid")
  assert.ok((await pay.blocksLeft(1)) <= 12)
  assert.equal(await pay.invoice(999_999), null)
  const list = await pay.invoices("", 5)
  assert.ok(list.length >= 1 && list[0].id >= list[list.length - 1].id)
  await assert.rejects(pay.status(999_999), /no such invoice/)
})

live("finds btcpay events in Gno blocks", async () => {
  const v2 = new BtcPay({ ...ONYX, btcpay: ONYX.btcpay.replace(/v\d+$/, "v2") })
  const events = await v2.events(1568308, 1568308) // btcnames/v2 Register("realmtap")
  assert.equal(events.length, 1)
  assert.equal(events[0].type, "InvoiceOpened")
  assert.equal(events[0].attrs.id, "1")
  assert.equal(events[0].attrs.sats, "2000")
  assert.ok((await v2.latestHeight()) > 1568308)
})

live("looks for the payment on Bitcoin", async () => {
  const pay = new BtcPay(ONYX)
  const inv = (await pay.invoice(1))!
  const p = await pay.payment(inv)
  assert.ok(p === null || typeof p.txid === "string")
})
