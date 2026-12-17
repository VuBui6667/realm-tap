import { BitcoinIcon, ChevronRightIcon, CirclePlayIcon, ClockIcon, HourglassIcon, InfoIcon, TriangleAlertIcon, WalletIcon } from "lucide-react"
import { useEffect, useMemo, useState, type MouseEvent } from "react"
import { Action, Ext, Pager, Select, Tabs, useDismiss, usePages } from "@/components/kit"
import { BackToTestnet } from "@/components/which-bitcoin"
import { orderStage, readOrderPayment } from "@/hooks/use-activity"
import { useBitcoin, useMarket } from "@/hooks/use-realms"
import { GAS_UGNOT, useReserve } from "@/hooks/use-reserve"
import { go } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, explorerFor, GNOT_FAUCET, SATS_FAUCET } from "@/lib/config"
import { isDeskOrder } from "@/lib/desk"
import { blocksToTime, gnot, num, rateText, short, shortAddress } from "@/lib/format"
import { relayFresh } from "@/lib/relay"
import type { Order, Payment } from "@/lib/types"
import { cn } from "@/lib/utils"

const PER_PAGE = 10
const rateOf = (o: Order) => o.price_sats / o.ugnot
/** What the next buyer of an order has to send: the price, plus one sat for each reservation so far. */
export const nextSats = (o: Order) => o.price_sats + o.reservations + 1

const SORTS = {
  rate: { label: "Cheapest first", by: (a: Order, b: Order) => rateOf(a) - rateOf(b) || a.id - b.id },
  sats: { label: "Fewest sats first", by: (a: Order, b: Order) => nextSats(a) - nextSats(b) },
  gnot: { label: "Most GNOT first", by: (a: Order, b: Order) => b.ugnot - a.ugnot || rateOf(a) - rateOf(b) },
}
type Sort = keyof typeof SORTS
const SORT_OPTIONS = (Object.keys(SORTS) as Sort[]).map((value) => ({ value, label: SORTS[value].label }))

/** An order's price next to the cheapest one, in words. */
function compare(o: Order, lowest: number) {
  const times = rateOf(o) / lowest
  if (times === 1) return { text: "Cheapest", tone: "good" }
  if (times < 1.005) return { text: "About the same", tone: "quiet" }
  if (times < 1.95) return { text: `${Math.round((times - 1) * 100)}% more`, tone: "quiet" }
  return { text: `${num(Math.round(times))} times the cheapest`, tone: "quiet" }
}

export function MarketPage() {
  const { realms, orders, relay, loading, updatedAt } = useMarket()
  const { real, base } = realms
  const trial = !real && CONFIG.network === "mainnet"
  const { swap, refresh } = useBitcoin()
  const { account, restoring } = useWallet()
  const [tab, setTab] = useState<"sale" | "going" | "sold">("sale")
  const [sort, setSort] = useState<Sort>("rate")
  const [picked, setPicked] = useState<number | null>(null)
  const [sheet, setSheet] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const open = orders.filter((o) => o.status === "open").sort(SORTS[sort].by)
  const going = useMemo(() => orders.filter((o) => o.status === "reserved"), [orders])
  const sold = orders.filter((o) => o.status === "filled")
  const lowest = Math.min(...open.map(rateOf))
  // Nobody can buy their own order, so the one picked for them is somebody else's.
  const cheapest = [...open].sort(SORTS.rate.by)
  const current = open.find((o) => o.id === picked) ?? cheapest.find((o) => o.seller !== account) ?? cheapest[0]
  const pages = usePages(open, PER_PAGE)

  const state = updatedAt === null ? (loading ? "loading" : "error") : open.length === 0 ? "empty" : "open"
  const behind = !!relay && !relayFresh(relay.time)
  const pick = (id: number, onPhone = false) => {
    setPicked(id)
    if (onPhone) setSheet(true)
  }
  const retry = async () => {
    setRetrying(true)
    await refresh()
    setRetrying(false)
  }

  return (
    <main>
      <BackToTestnet page="market" />
      <div className="page-head head-side">
        <div><h1>{real ? "Buy GNOT with bitcoin" : <>Buy GNOT with testnet bitcoin</>}</h1>{trial && (swap === "open" ? <a className="trial" href="#/bitcoin/"><b>Trial</b>Go to the official BTC market<ChevronRightIcon /></a> : <span className="trial"><b>Trial</b></span>)}<p className="quiet">{real ? "You send BTC straight to the seller. Gno.land checks the payment itself and releases the GNOT." : CONFIG.network === "mainnet" ? "This is a trial run: the GNOT is real, but you pay in testnet bitcoin (testnet4), which is free. Gno.land checks the payment and releases the GNOT."
          : <>Practice for free: you pay in testnet bitcoin (testnet4) and get test GNOT, and neither has value. <a href="#/chains">More chains are planned.</a></>}</p></div>
        {(state === "open" || state === "loading") && <div className="row"><a className="btn line" href={`#${base}/sell`}>Sell GNOT</a></div>}
      </div>
      {!account && !restoring && !real && (
        <section className="card first-time" aria-label="Try it without a wallet">
          <div><h2>No wallet? See how it works first</h2><p className="quiet">Follow a testnet bitcoin payment and watch your browser repeat every check Gno.land made. It takes about a minute.</p></div>
          <a className="btn" href="#/try"><CirclePlayIcon />Watch a payment</a>
        </section>
      )}
      <div className="market">
        <section className="card" aria-label="Orders">
          {state === "open" && (
            <div className="between" style={{ flexWrap: "wrap", padding: "0 16px", borderBottom: "1px solid var(--border)" }}>
              <Tabs label="Show" value={tab} onChange={setTab} options={[{ value: "sale", label: "For sale", count: open.length }, { value: "going", label: "In progress", count: going.length }, { value: "sold", label: "Sold", count: sold.length }]} />
              {tab === "sale" && (
                <Select label="Sort orders" value={sort} options={SORT_OPTIONS} onChange={(v) => { setSort(v); pages.setPage(0) }} />
              )}
            </div>
          )}
          {behind && state === "open" && (
            <div className="note warm" style={{ borderRadius: 0 }}><span className="warn"><ClockIcon /></span><p><b>You can’t reserve an order right now.</b> <span className="warn">Gno.land is more than 3 hours behind Bitcoin, so it couldn’t check your payment. Reserving opens again once it catches up.</span></p></div>
          )}
          {state === "loading" && (
            <div role="status" aria-label="Reading the orders from Gno.land">
              <p className="quiet small" style={{ padding: "12px 16px" }}>Reading the orders from Gno.land…</p>
              {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton-row"><i style={{ width: 18 }} /><i style={{ width: "22%" }} /><i style={{ width: "18%", marginLeft: "auto" }} /><i style={{ width: "12%" }} /></div>)}
            </div>
          )}
          {state === "error" && (
            <div className="stack" role="alert" style={{ padding: "28px 16px 30px", alignItems: "flex-start" }}>
              <div className="stack tight"><h2 className="lead">The orders can’t be read right now</h2><p className="quiet" style={{ maxWidth: 560 }}>Gno.land isn’t answering this page. Nothing has happened to the orders or the GNOT in them. This page tries again every 30 seconds.</p></div>
              <Action busy={retrying} onClick={retry}>Try again now</Action>
            </div>
          )}
          {state === "open" && tab === "sale" && (
            <>
              <div className={cn("desktop-only", pages.pages > 1 && "rows-10")}>
                <table>
                  <thead><tr>
                    <th scope="col" style={{ width: "6%" }}><span className="sr">Choose</span></th>
                    <th scope="col" style={{ width: "18%" }}>You get</th>
                    <th scope="col" className="end" style={{ width: "20%" }}>You send</th>
                    <th scope="col" className="end" style={{ width: "16%" }}>Sats for 1 GNOT</th>
                    <th scope="col" style={{ width: "22%" }}><span className="sr">Compared</span></th>
                    <th scope="col" style={{ width: "18%" }}>Seller</th>
                  </tr></thead>
                  <tbody>
                    {pages.rows.map((o) => {
                      const on = o.id === current?.id
                      const price = compare(o, lowest)
                      return (
                        <tr key={o.id} className={cn("pick", on && "on")} onClick={() => pick(o.id)}>
                          <td><input type="radio" name="order" aria-label={`Order ${o.id}: ${gnot(o.ugnot)} GNOT for ${num(nextSats(o))} sats`} checked={on} onChange={() => pick(o.id)} /></td>
                          <th scope="row"><b className="large">{gnot(o.ugnot)} GNOT</b></th>
                          <td className="end nowrap"><span className="large">{num(nextSats(o))}</span> <span className="quiet">sats</span></td>
                          <td className="end">{rateText(o.price_sats, o.ugnot)}</td>
                          <td><span className={price.tone}>{price.text}</span></td>
                          <td><Seller order={o} account={account} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <ul className={cn("phone-only orders", pages.pages > 1 && "rows-10")}>
                {pages.rows.map((o) => {
                  const price = compare(o, lowest)
                  return (
                    <li key={o.id}>
                      <button type="button" onClick={() => pick(o.id, true)}>
                        <span><b>{gnot(o.ugnot)} GNOT</b><span className="quiet small">{rateText(o.price_sats, o.ugnot)} sats each</span></span>
                        <span className="end"><b>{num(nextSats(o))} sats</b><span className={cn("small", price.tone)}>{price.text}</span></span>
                        <ChevronRightIcon />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <Pager of={pages} unit="orders" label="Pages of orders for sale" />
            </>
          )}
          {state === "open" && tab === "going" && (going.length ? <Going orders={going} /> : <p className="quiet" style={{ padding: "22px 16px" }}>Nobody has an order reserved right now.</p>)}
          {state === "open" && tab === "sold" && (sold.length ? <Sold orders={sold} /> : <p className="quiet" style={{ padding: "22px 16px" }}>Nothing has sold on {CONFIG.network === "mainnet" ? "mainnet" : "the testnet"} yet.</p>)}
          {state === "empty" && (
            <>
              <div className="stack tight" style={{ padding: "24px 16px 26px" }}><h2 className="lead">{real ? "Nobody sells GNOT for BTC right now" : "Nothing is for sale right now"}</h2>{real ? <p className="quiet" style={{ maxWidth: 560 }}>Orders here come from people, so check back later, or put up your own. The <a href="#/">market for testnet bitcoin</a> is open too.</p> : <p className="quiet" style={{ maxWidth: 560 }}>The <a href="#/desk">agent desk</a> usually keeps two orders open. It waits when exchanges disagree on the price, so check back a little later.</p>}</div>
              {going.length > 0 && <><h3 style={{ padding: "14px 16px 4px", borderTop: "1px solid var(--border)" }}>In progress</h3><Going orders={going} /></>}
              {sold.length > 0 && <><h3 style={{ padding: "14px 16px 4px", borderTop: "1px solid var(--border)" }}>Sold recently</h3><Sold orders={sold} /></>}
            </>
          )}
          <div className="card-foot quiet small">
            <span>
              <span className={cn("dot", state === "loading" ? "idle" : (state === "error" || behind) && "warm")} style={{ display: "inline-block", marginRight: 8 }} />
              {state === "loading" ? "Looking up the newest Bitcoin block"
                : state === "error" || !relay ? "Trying again every 30 seconds"
                : behind ? `Gno.land has checked Bitcoin up to block ${num(relay.tip)}`
                : `Payments can be checked, up to Bitcoin block ${num(relay.tip)}`}
            </span>
            {!real && <a className="link" href="#/desk">Who runs the agent desk?</a>}
          </div>
        </section>

        {state === "loading" && <TicketSkeleton />}
        {state === "error" && (
          <aside className="card" aria-label="If you already reserved an order"><div className="card-body"><div className="stack tight"><h2>Already reserved an order?</h2><p className="quiet">Your time to pay keeps running. If you copied the address and the exact amount, you can still send it. Gno.land finds the payment without this page.</p></div></div></aside>
        )}
        {state === "empty" && <Otherwise sold={sold} />}
        {state === "open" && current && (
          <Ticket
            order={current}
            behind={behind}
            open={sheet}
            onClose={() => setSheet(false)}
            onTaken={() => setPicked(null)}
          />
        )}
      </div>
    </main>
  )
}

function Seller({ order, account }: { order: Order; account: string | null }) {
  if (order.seller === account) return <span className="tag">You</span>
  if (isDeskOrder(order)) return <span className="tag">Agent desk</span>
  return <span className="mono quiet" title={order.seller}>{shortAddress(order.seller)}</span>
}

/** A click anywhere on a row opens it, except on a link, which does what it says. */
const rowTo = (path: string) => (e: MouseEvent) => {
  if (!(e.target as Element).closest("a")) go(path)
}

/** Orders somebody has reserved: who looks at the market sees that it moves, and why they can't buy these. */
function Going({ orders }: { orders: Order[] }) {
  const { realms, config, relay } = useMarket()
  const { account } = useWallet()
  const pages = usePages(orders, PER_PAGE)
  // Each needs a look at its address on Bitcoin, so only the ones on screen are looked up.
  const [found, setFound] = useState<Record<number, Payment | null>>({})
  const key = pages.rows.map((o) => o.id).join()
  useEffect(() => {
    let gone = false
    for (const o of orders.filter((o) => key.split(",").includes(String(o.id)))) {
      // No answer keeps the last one, or leaves the row saying only that it is reserved.
      readOrderPayment(realms, o).then((p) => { if (!gone) setFound((f) => ({ ...f, [o.id]: p })) }, () => {})
    }
    return () => { gone = true }
  }, [key, orders, realms])

  const need = config?.min_confirmations ?? 2
  const where = (o: Order): { text: string; note?: string; tone?: string } => {
    const payment = found[o.id]
    if (payment === undefined) return { text: "Reserved", note: "Looking for the payment" }
    const stage = orderStage(o, payment, need, relay)
    if (stage === "late") return { text: "Time ran out", note: "For sale again once the reservation is ended" }
    if (stage === "seen") return { text: "Paid", note: "Waiting for a Bitcoin block" }
    if (stage === "confirming") return { text: "Paid", note: `${Math.min(need, payment?.confirmations ?? 0)} of ${need} confirmations` }
    if (stage === "ready") return { text: "Confirmed", note: "The GNOT is about to be released", tone: "good" }
    return { text: "Waiting for payment", note: `About ${blocksToTime(o.reservation!.blocks_left)} left` }
  }
  return (
    <>
      <div className={cn(pages.pages > 1 && "rows-10")}>
        <table>
          <thead><tr><th scope="col" style={{ width: "27%" }}>GNOT</th><th scope="col" className="end" style={{ width: "19%" }}>Sats</th><th scope="col">Status</th><th scope="col" className="open"><span className="sr">Details</span></th></tr></thead>
          <tbody>
            {pages.rows.map((o) => {
              const mine = !!account && (o.reservation!.buyer === account || o.seller === account)
              const { text, note, tone } = where(o)
              // The order's own page tells whoever opens it what to pay, so others get one that only shows how far it is.
              const to = `${realms.base}/order/${o.id}${mine ? "" : "/watch"}`
              return (
                <tr key={o.id} className="pick" onClick={rowTo(to)}>
                  <th scope="row"><a href={`#${to}`} aria-label={`${gnot(o.ugnot)} GNOT, details of order ${o.id}`}>{gnot(o.ugnot)} GNOT</a>{mine && <> <span className="tag">Yours</span></>}</th>
                  <td className="end">{num(o.reservation!.sats)}</td>
                  <td><div className="stack tighter"><span className={tone}>{text}</span><span className="quiet small" style={{ whiteSpace: "normal" }}>{note}</span></div></td>
                  <td className="open"><ChevronRightIcon /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Pager of={pages} unit="in progress" label="Pages of orders in progress" />
    </>
  )
}

function Sold({ orders }: { orders: Order[] }) {
  const { realms } = useMarket()
  const pages = usePages(orders, PER_PAGE)
  return (
    <>
      <div className={cn(pages.pages > 1 && "rows-10")}>
        <table>
          <thead><tr><th scope="col" style={{ width: "27%" }}>GNOT</th><th scope="col" className="end" style={{ width: "23%" }}>Sats for 1 GNOT</th><th scope="col">Bitcoin payment</th><th scope="col" className="open"><span className="sr">Details</span></th></tr></thead>
          <tbody>
            {pages.rows.map((o) => (
              <tr key={o.id} className="pick" onClick={rowTo(`${realms.base}/order/${o.id}`)}>
                <th scope="row"><a href={`#${realms.base}/order/${o.id}`} aria-label={`${gnot(o.ugnot)} GNOT, details of order ${o.id}`}>{gnot(o.ugnot)} GNOT</a></th>
                <td className="end">{rateText(o.price_sats, o.ugnot)}</td>
                <td className="nowrap"><Ext className="mono link" href={`${explorerFor(realms.network)}/tx/${o.filled_tx}`}>{short(o.filled_tx, 6)}</Ext></td>
                <td className="open"><ChevronRightIcon /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager of={pages} unit="sold" label="Pages of sold orders" />
    </>
  )
}

/** With nothing to buy, the panel beside the list offers what else there is to do. */
function Otherwise({ sold }: { sold: Order[] }) {
  const { realms: { base } } = useMarket()
  const recent = sold.slice(0, 3)
  const rates = [...recent].sort(SORTS.rate.by).map((o) => rateText(o.price_sats, o.ugnot))
  return (
    <aside className="card" aria-label="What you can do now">
      <div className="card-body">
        <div className="stack tight"><h2>Have GNOT to sell?</h2><p className="quiet">Yours would be the only order.{recent.length > 1 && ` The last ${recent.length} sold for ${rates[0]} to ${rates.at(-1)} sats per GNOT.`}</p></div>
        <a className="btn xl full" href={`#${base}/sell`}>Sell GNOT</a>
      </div>
      <div className="card-body" style={{ borderTop: "1px solid var(--border)" }}>
        <div className="stack tight"><h2>Came to spend bitcoin?</h2><p className="quiet">You can still get a gnome or write on the wall.</p></div>
        <div className="pair" style={{ gap: 8 }}><a className="btn line" href={`#${base}/gnomes`}>Get a gnome</a><a className="btn line" href={`#${base}/wall`}>Write a post</a></div>
      </div>
    </aside>
  )
}

function TicketSkeleton() {
  return (
    <section className="card desktop-only" aria-hidden="true">
      <div className="skeleton-row" style={{ height: 92, border: 0 }}><i style={{ width: "38%", height: 26 }} /><i style={{ width: "38%", height: 26, marginLeft: "auto" }} /></div>
      <div className="skeleton-row" style={{ height: 42 }}><i style={{ width: "70%" }} /></div>
      <div className="card-body" style={{ borderTop: "1px solid var(--border)" }}>
        {["45%", "", "60%", "", "70%", "", "50%", "", "60%"].map((width, i) => <i key={i} className="skeleton" style={{ width: width || undefined }} />)}
        <i className="skeleton" style={{ height: 44 }} />
      </div>
    </section>
  )
}

type Trouble = { kind: "closed" } | { kind: "taken"; id: number } | null

/** The order being bought: beside the list on a computer, a sheet over it on a phone. */
export function Ticket({ order, behind, open, onClose, onTaken, alone }: {
  order: Order
  behind: boolean
  open?: boolean
  onClose?: () => void
  onTaken?: () => void
  /** On the order's own page it is the page, so it shows on phones without being opened. */
  alone?: boolean
}) {
  const { realms: { real, base, swap, reservationBlocks }, config } = useMarket()
  const { account, balance, busy, connect, connecting, call } = useWallet()
  const { reserve, reserving } = useReserve()
  const [trouble, setTrouble] = useState<Trouble>(null)
  useDismiss(!!open, () => onClose?.())
  useEffect(() => {
    // What went wrong belongs to the order it went wrong with, except "taken", which is shown on the next one.
    setTrouble((t) => (t?.kind === "taken" && t.id !== order.id ? t : null))
  }, [order.id])

  const main = CONFIG.network === "mainnet"
  const send = num(nextSats(order))
  const deposit = `${gnot(order.deposit_ugnot)} ${main ? "real " : ""}GNOT`
  const mine = account === order.seller
  const low = !!account && balance !== null && balance < order.deposit_ugnot + GAS_UGNOT
  const signing = reserving === order.id
  const cancelling = busy === `Cancel order ${order.id}`

  const press = async () => {
    setTrouble(null)
    const result = await reserve(order)
    if (result === "done") go(`${base}/order/${order.id}`)
    else if (result === "closed") setTrouble({ kind: "closed" })
    else if (result === "taken") {
      setTrouble({ kind: "taken", id: order.id })
      onTaken?.()
    }
  }

  return (
    <>
      {open && <button type="button" className="ticket-shade phone-only open" aria-label="Close" onClick={onClose} />}
      <section className={cn("card ticket", (open || alone) && "open", alone && "alone")} aria-label="Your order">
        {!alone && <div className="sheet-head"><b>Order {order.id}</b><button type="button" className="btn ghost" onClick={onClose}>Close</button></div>}
        <div className="swap">
          <div><p className="quiet small">You get</p><p className="big">{gnot(order.ugnot)} <small>GNOT</small></p></div>
          <div><p className="quiet small">You send</p><p className="big">{send} <small>sats</small></p></div>
        </div>
        <p className="rate-line quiet small"><b>{rateText(order.price_sats, order.ugnot)} sats for 1 GNOT.</b> {mine ? "Your own price." : isDeskOrder(order) ? "Near exchange prices." : "The seller’s own price."}</p>
        <div className="card-body">
          {mine ? (
            <>
              <div className="stack tight"><h2>This is your order</h2><p className="quiet">Nobody has reserved it. If you cancel it, your {gnot(order.ugnot)} GNOT comes back to your wallet.</p></div>
              <Action className="line xl full" busy={cancelling} disabled={!!busy} onClick={() => call({ name: `Cancel order ${order.id}`, func: "CancelOrder", args: [order.id], pkg: swap, done: `Order ${order.id} is cancelled. Your GNOT is back.` })}>Cancel order {order.id}</Action>
            </>
          ) : (
            <>
              <div className="stack tight">
                <h2>What you need</h2>
                <ul className="needs">
                  <li><BitcoinIcon />{real ? <span><b>{send} sats of BTC</b> in your own wallet, plus the network fee.</span> : <span>{send} sats in a testnet4 wallet, plus the network fee. <Ext className="link" href={SATS_FAUCET}>Get testnet bitcoin</Ext></span>}</li>
                  <li><WalletIcon /><span>{deposit} in Adena for the deposit, plus gas. {account && balance !== null ? (
                    low ? <b className="warn nowrap">You have {gnot(Math.floor(balance / 1e5) * 1e5)}.</b> : <span className="nowrap">You have {gnot(Math.floor(balance / 1e5) * 1e5)}.</span>
                  ) : !account && GNOT_FAUCET ? <Ext className="link" href={GNOT_FAUCET}>Get test GNOT</Ext> : null}</span></li>
                  <li><ClockIcon /><span>About {blocksToTime(config?.pay_window ?? 12).replace(" h", " hours")} to get your payment into a block. If it’s late, the seller keeps the deposit.</span></li>
                  <li><HourglassIcon /><span>The GNOT and your deposit arrive after {config?.min_confirmations ?? 2} confirmations, {real ? "usually about half an hour after you pay, sometimes over an hour" : "often a few hours later"}.</span></li>
                  {real && <li><TriangleAlertIcon className="warn" /><span><b>A late payment or a wrong amount still goes to the seller, and nobody can give it back.</b> You’d get no GNOT. <a className="link" href="#/how/trust">What you’re trusting</a></span></li>}
                  {reservationBlocks && <li><TriangleAlertIcon className="warn" /><span><b>If the confirmations come too late, you can lose the deposit and get no GNOT, even though you paid.</b> You usually have 4 to 6 hours, sometimes less, so pay right away. <a className="link" href="#/how/early">Why?</a></span></li>}
                </ul>
              </div>
              {trouble?.kind === "taken" && <div className="note warm" role="alert"><span className="warn"><TriangleAlertIcon /></span><p><b>Someone else reserved order {trouble.id} first.</b> <span className="warn">Your deposit wasn’t taken.{trouble.id !== order.id && " This is the next cheapest."}</span></p></div>}
              {trouble?.kind === "closed" && <div className="note" role="alert"><span><InfoIcon /></span><p><b>You closed Adena, so nothing was reserved.</b> <span className="quiet">No GNOT left your wallet.</span></p></div>}
              {behind ? (
                <>
                  <button type="button" className="btn xl full" disabled>Reserving is paused</button>
                  <a className="btn line full" href="#/relay">See how far behind it is</a>
                </>
              ) : !account ? (
                <>
                  <p className="phone-only warn">Buying needs a computer with Adena. You can pay from a phone afterwards.</p>
                  <Action className="xl full" busy={connecting} onClick={connect}>Connect wallet to reserve</Action>
                  <p className="quiet small">Looking around costs nothing. You send the sats only after you reserve.</p>
                </>
              ) : signing ? (
                <>
                  <button type="button" className="btn xl full" disabled><span className="spinner" />Waiting for Adena</button>
                  <p role="status"><b>Approve the {deposit} deposit in Adena.</b> <span className="quiet">No window? Click the Adena icon in your browser’s toolbar.</span></p>
                </>
              ) : low ? (
                <>
                  {GNOT_FAUCET ? <Ext className="btn xl full" href={GNOT_FAUCET}>Get test GNOT</Ext> : <button type="button" className="btn xl full" disabled>Not enough GNOT</button>}
                  <p className="small warn" role="status">You need a little over {gnot(order.deposit_ugnot)} GNOT to reserve. {GNOT_FAUCET ? "It’s free, and this page notices when it arrives." : "This page notices when it arrives."}</p>
                </>
              ) : (
                <>
                  <Action className="xl full" disabled={!!busy} onClick={press}>Reserve order {order.id}</Action>
                  <p className="quiet small">Adena asks for the {deposit} deposit now. You send the sats on the next page.</p>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </>
  )
}
