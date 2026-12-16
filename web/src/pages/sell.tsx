import { useMemo, useState } from "react"
import { Action, Pager, usePages } from "@/components/kit"
import { useMarket, useMarkets } from "@/hooks/use-realms"
import { go } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { GAS_UGNOT } from "@/hooks/use-reserve"
import { CONFIG } from "@/lib/config"
import { isDeskOrder } from "@/lib/desk"
import { decimalOnly, digitsOnly, gnot, num, rateText } from "@/lib/format"
import { cn } from "@/lib/utils"

// The realm takes native segwit (P2WPKH, P2WSH) and taproot addresses.
const ADDRESS = { "bitcoin-mainnet": /^bc1[qp][02-9ac-hj-np-z]{38,58}$/, "bitcoin-testnet4": /^tb1[qp][02-9ac-hj-np-z]{38,58}$/ }
const PER_PAGE = 10

export function SellPage() {
  const { realms: { real, base, swap, network }, config, orders, loading } = useMarket()
  const markets = useMarkets()
  const { account, balance, busy, connecting, connect, call } = useWallet()
  const [amount, setAmount] = useState("10")
  const [typedPrice, setPrice] = useState<string | null>(null)
  const [address, setAddress] = useState("")
  const [sure, setSure] = useState(false)
  const [closed, setClosed] = useState(false)

  const open = useMemo(() => orders.filter((o) => o.status === "open").map((o) => ({ key: String(o.id), rate: o.price_sats / (o.ugnot / 1e6), ugnot: o.ugnot, price: o.price_sats })).sort((a, b) => a.rate - b.rate), [orders])
  const lowest = open[0]
  const middle = open[Math.floor((open.length - 1) / 2)]
  // With no price here to go by, the agent desk's on the market for test coins follows the exchanges.
  const desk = real && !lowest ? markets.flatMap((m) => m.orders).filter((o) => o.status === "open" && isDeskOrder(o)).sort((a, b) => a.price_sats / a.ugnot - b.price_sats / b.ugnot)[0] : undefined
  // Undercutting by rounding down keeps the quick choices whole numbers, as the field takes.
  const quick = [
    desk && { label: "Near exchange prices", value: String(Math.round(desk.price_sats / (desk.ugnot / 1e6))) },
    lowest && { label: "Cheapest", value: String(Math.max(1, Math.floor(lowest.rate))) },
    middle && middle.rate > lowest.rate * 1.1 && { label: "Middle", value: String(Math.round(middle.rate)) },
  ].filter((q) => !!q)
  const price = typedPrice ?? quick[0]?.value ?? ""

  const main = CONFIG.network === "mainnet"
  const min = config?.min_order_ugnot ?? 1e6
  const max = config?.max_order_ugnot ?? 1e9
  const minSats = config?.min_price_sats ?? 1000
  const maxSats = config?.max_price_sats ?? Infinity
  const room = (config?.max_locked_ugnot ?? Infinity) - (config?.locked_ugnot ?? 0)
  const ugnot = Math.round(Number(amount) * 1e6)
  const perGnot = Number(price)
  const total = Math.round((perGnot * ugnot) / 1e6)
  const deposit = Math.max(config?.min_deposit_ugnot ?? 1e6, Math.floor((ugnot * (config?.deposit_bps ?? 100)) / 10_000))
  const typed = address.trim()
  const to = typed === typed.toUpperCase() ? typed.toLowerCase() : typed // some wallets' QR codes give it in capitals
  const prefix = network === "bitcoin-mainnet" ? "bc1" : "tb1"
  const goodAddress = ADDRESS[prefix === "bc1" ? "bitcoin-mainnet" : "bitcoin-testnet4"].test(to)
  const used = orders.some((o) => o.btc_address === to)
  const why = !(ugnot >= min && ugnot <= max) ? `Enter ${gnot(min)} to ${gnot(max)} GNOT to continue.`
    : !perGnot ? "Enter a price to continue."
    : total < minSats ? `An order has to be worth ${num(minSats)} sats or more. Raise the price or sell more GNOT.`
    : total > maxSats ? `An order can ask for ${num(maxSats)} sats at most for now. Sell less GNOT or lower the price.`
    : ugnot > room ? `The market can take ${gnot(Math.max(0, room))} GNOT more right now. Sell less, or try again later.`
    : account && balance !== null && balance < ugnot + GAS_UGNOT ? `You have ${gnot(Math.floor(balance / 1e5) * 1e5)} GNOT, and gas needs a little of it.`
    : !to ? "Add your Bitcoin address to continue."
    : !goodAddress || used ? "Fix the Bitcoin address to continue."
    : main && !sure ? "Tick the box above to continue."
    : null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!account) return void connect()
    if (why) return
    setClosed(false)
    const result = await call({ name: `List ${gnot(ugnot)} GNOT`, func: "CreateOrder", args: [total, to], send: ugnot, pkg: swap })
    if (result === "done") go(real ? "/orders/listed-bitcoin" : "/orders/listed")
    else setClosed(result === "closed")
  }

  // Where the new order would stand. Same price goes after the ones already there.
  const book = [...open.map((o) => ({ ...o, yours: false })), ...(perGnot > 0 ? [{ key: "yours", rate: perGnot, ugnot, price: total, yours: true }] : [])].sort((a, b) => a.rate - b.rate || Number(a.yours) - Number(b.yours))
  const place = book.findIndex((o) => o.yours)
  const highest = Math.max(...book.map((o) => o.rate))
  const pages = usePages(book, PER_PAGE, Math.max(0, Math.floor(place / PER_PAGE)))
  const edit = (set: (v: string) => void, clean: (v: string) => string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(clean(e.target.value))
    pages.setPage(null)
  }
  const listing = !!busy?.startsWith("List")

  return (
    <main>
      <div className="page-head"><div><p className="quiet small"><a className="link" href={`#${base}/`}>Market</a></p><h1>Sell GNOT for {real && "real "}bitcoin</h1><p className="quiet">Your GNOT is locked until a buyer’s payment is proven. You can cancel until someone reserves it.</p></div></div>
      <div className="sell">
        <form className="stack" style={{ gap: 22 }} aria-label="Sell GNOT" onSubmit={submit} noValidate>
          <div className="pair">
            <div className="field"><label htmlFor="sell-gnot">You sell</label><div className="input"><input id="sell-gnot" inputMode="decimal" autoComplete="off" value={amount} onChange={edit(setAmount, decimalOnly)} aria-describedby="sell-gnot-help" /><span>GNOT</span></div><p className="quiet small" id="sell-gnot-help">{gnot(min)} to {gnot(max)}</p></div>
            <div className="field"><label htmlFor="sell-price">Sats for 1 GNOT</label><div className="input"><input id="sell-price" inputMode="numeric" autoComplete="off" maxLength={12} value={price} onChange={edit(setPrice, digitsOnly)} aria-describedby="sell-price-help" /><span>sats</span></div><p className="quiet small" id="sell-price-help">{!lowest ? "Nobody else is selling" : open.length > 1 ? `Others ask ${rateText(lowest.price, lowest.ugnot)} to ${rateText(open.at(-1)!.price, open.at(-1)!.ugnot)}` : `The other order asks ${rateText(lowest.price, lowest.ugnot)}`}</p></div>
          </div>
          {quick.length > 0 && (
            <div className="row" role="group" aria-label="Set the price">
              {quick.map((q) => <button key={q.label} type="button" className="chip" aria-pressed={price === q.value} onClick={() => { setPrice(q.value); pages.setPage(null) }}>{q.label}, {num(Number(q.value))}</button>)}
            </div>
          )}
          <div className="field">
            <label htmlFor="sell-address">Your Bitcoin {!real && "testnet4 "}address</label>
            <div className="input"><input id="sell-address" className="mono" placeholder={`${prefix}q…`} autoComplete="off" spellCheck={false} value={address} onChange={(e) => setAddress(e.target.value)} aria-describedby="sell-address-help" /></div>
            <p className={cn("small", !to ? "quiet" : goodAddress && !used ? "good" : "warn")} id="sell-address-help" aria-live="polite">{!to ? "Use a fresh one. Each address works for one order." : used ? "Another order already uses this address. Make a new one." : goodAddress ? (real ? "This address has the right form. Check that it’s yours." : "This address works.") : `It should start with ${prefix}q or ${prefix}p and be complete.`}</p>
          </div>
          {main && (
            <div className="note warm"><input type="checkbox" id="sell-sure" checked={sure} onChange={(e) => setSure(e.target.checked)} /><label htmlFor="sell-sure">{real ? <><b>This address is mine, and I can spend from it.</b><br /><span className="warn">Sats sent to a wrong address are gone. This code has had no outside audit, so sell only what you could lose.</span></> : <><b>I’m giving real GNOT for test bitcoin.</b><br /><span className="warn">On mainnet GNOT has value. The testnet4 coins you get have none.</span></>}</label></div>
          )}
          <div className="card pad stack">
            <div className="between"><span className="quiet">You receive</span><span className="big">{num(total || 0)} <small>sats{real && " of real bitcoin"}</small></span></div>
            {account ? (
              <Action type="submit" className="xl full" busy={listing} disabled={!!why || !!busy}>{listing ? "Waiting for Adena" : `Lock ${gnot(ugnot || 0)} GNOT and list it`}</Action>
            ) : (
              <Action type="submit" className="xl full" busy={connecting}>Connect wallet to sell</Action>
            )}
            {listing ? <p role="status"><b>Approve sending {gnot(ugnot)} GNOT in Adena.</b> <span className="quiet">No window? Click the Adena icon in your browser’s toolbar.</span></p>
              : account && why ? <p className="small warn" role="status">{why}</p>
              : closed ? <p className="small" role="status">You closed Adena, so nothing was listed. No GNOT left your wallet.</p> : null}
            <p className="quiet small">Sats go straight to your address. A buyer is asked for a sat or more extra, so no two payments look the same. If they reserve and don’t pay, you keep their {gnot(deposit || 1e6)} GNOT deposit.</p>
          </div>
        </form>
        <section className="card" aria-labelledby="book-h">
          <div style={{ padding: "16px 18px" }}><h2 id="book-h">{loading ? "Reading the other orders…" : place < 0 ? "Enter a price to see your place" : book.length === 1 ? "Yours would be the only order" : place === 0 ? "Yours would be listed first" : `Yours would be number ${place + 1} of ${book.length}`}</h2><p className="quiet small">Buyers see the cheapest first, and can pick any order.</p></div>
          <ol className="book">
            {pages.rows.map((o) => (
              <li key={o.key} className={cn(o.yours && "yours")}>
                <span>{o.yours ? num(o.rate) : rateText(o.price, o.ugnot)} <span className="quiet small">sats</span></span>
                <span className="bar" style={{ width: `${Math.max(3, (o.rate / highest) * 100)}%` }} />
                <span className="nowrap">{gnot(o.ugnot || 0)} GNOT{o.yours && ", yours"}</span>
              </li>
            ))}
          </ol>
          <Pager of={pages} unit="orders" label="Pages of orders" />
        </section>
      </div>
    </main>
  )
}
