import { isDeskOrder, TEST_DESK, type Desk, type DeskSession } from "@/lib/desk"
import { gnot } from "@/lib/format"
import type { Order, SwapConfig } from "@/lib/types"

/** What the desk would do with today's price. The same rules as plan() in desk/desk.py, which decides. */

// The desk asks four exchanges for GNOT; these are the two that let a web page read their price.
type Kraken = { result: Record<string, { a: string[]; b: string[] }> }
const kraken = (j: unknown) => {
  const t = Object.values((j as Kraken).result)[0]
  return (Number(t.a[0]) + Number(t.b[0])) / 2
}
const GNOT_USD: [string, (j: never) => number][] = [
  ["https://api.kraken.com/0/public/Ticker?pair=GNOTUSD", kraken],
  ["https://api.huobi.pro/market/detail/merged?symbol=gnotusdt", (j: { tick: { bid: number[]; ask: number[] } }) => (j.tick.bid[0] + j.tick.ask[0]) / 2],
]
const BTC_USD: [string, (j: never) => number][] = [
  ["https://mempool.space/api/v1/prices", (j: { USD: number }) => j.USD],
  ["https://api.coinbase.com/v2/prices/BTC-USD/spot", (j: { data: { amount: string } }) => Number(j.data.amount)],
  ["https://api.kraken.com/0/public/Ticker?pair=XBTUSD", kraken],
]

async function middle(sources: [string, (j: never) => number][]) {
  const prices = (await Promise.all(sources.map(async ([url, price]) => {
    try {
      return price((await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json()) as never)
    } catch {
      return NaN
    }
  }))).filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b)
  const half = prices.length >> 1
  const mid = prices.length % 2 ? prices[half] : (prices[half - 1] + prices[half]) / 2
  if (prices.length < 2 || prices.some((p) => (Math.abs(p - mid) / mid) * 100 > TEST_DESK.policy.max_price_gap_pct)) throw new Error("no agreed price")
  return mid
}

let last: { at: number; price: Promise<number> } | null = null

/** Sats for 1 GNOT on the exchanges, read at most once a minute. */
export function marketPrice(): Promise<number> {
  if (!last || Date.now() - last.at > 60_000) {
    const price = Promise.all([middle(GNOT_USD), middle(BTC_USD)]).then(([g, b]) => (g / b) * 1e8)
    last = { at: Date.now(), price }
    price.catch(() => { last = null })
  }
  return last.price
}

export const perGnot = (o: Order) => o.price_sats / (o.ugnot / 1e6)

// From desk.py: what one call may lock as storage deposit, and what it keeps back to withdraw orders.
const MAX_DEPOSIT = 1e6
const CALL_RESERVE = 1e6
const MAX_RELAY_LAG = 3 * 3600

/** The desk's next step, or why it is waiting, in a sentence. */
export function nextStep({ desk: { policy: POLICY, payouts }, market, orders, session, config, balance }: { desk: Desk; market: number; orders: Order[]; session: DeskSession; config: SwapConfig; balance: number }): string {
  const open = orders.filter((o) => o.status === "open" && isDeskOrder(o))
  const low = Math.max(market * (1 - POLICY.reprice_below_pct / 100), POLICY.min_sats_per_gnot)
  const cheap = open.filter((o) => perGnot(o) < low)
  if (cheap.length) return `Order ${cheap[0].id} fell too far under the market. The desk takes it back at its next check.`
  if (Date.now() / 1000 - config.relay_tip_time > MAX_RELAY_LAG) return "The Bitcoin relay is behind, so it lists nothing new until that catches up."
  for (const spread of [...POLICY.spreads_pct].sort((a, b) => a - b)) {
    const target = market * (1 + spread / 100)
    const near = [...open].sort((a, b) => Math.abs(perGnot(a) - target) - Math.abs(perGnot(b) - target))[0]
    if (near) open.splice(open.indexOf(near), 1)
    if (near && perGnot(near) <= target * (1 + POLICY.reprice_above_pct / 100)) continue
    const size = Math.max(POLICY.order_gnot, Math.ceil(config.min_price_sats / target))
    if (target < POLICY.min_sats_per_gnot || size > POLICY.max_order_gnot) return "The market price is outside its owner’s rules, so it lists nothing new."
    const cost = size * 1e6 + MAX_DEPOSIT
    const left = session.limit - session.used
    if (cost + CALL_RESERVE > left) return `It isn’t listing more: an order can use up to ${gnot(cost + CALL_RESERVE)} GNOT of its limit, fees included, and ${gnot(Math.floor(Math.max(0, left) / 1e4) * 1e4)} are left.`
    if (cost > balance - POLICY.keep_owner_gnot * 1e6 + (near?.ugnot ?? 0)) return `It isn’t listing more: it always leaves ${POLICY.keep_owner_gnot} GNOT in its owner’s account.`
    if (!freePayout(payouts, orders)) return payouts.length ? "It isn’t listing more: it has used every payment address its owner gave it." : "It lists nothing yet: its owner hasn’t published addresses for buyers to pay."
    return near ? `Order ${near.id} asks too much now. The desk replaces it at its next check.` : `It has room for an order ${spread}% over the market, and lists it at its next check.`
  }
  return "Its orders are up at every price it aims for. It checks the market again every five minutes."
}

/** A payment address from the published list that no order has used. */
export function freePayout(payouts: string[], orders: Order[]): string | undefined {
  const used = new Set(orders.map((o) => o.btc_address))
  return payouts.find((a) => !used.has(a))
}

export const deskOrders = (orders: Order[]) => orders.filter((o) => (o.status === "open" || o.status === "reserved") && isDeskOrder(o))
