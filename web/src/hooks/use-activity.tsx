import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useBitcoin, useMarkets } from "@/hooks/use-realms"
import { useWallet } from "@/hooks/use-wallet"
import { findPaidTx, findPayment } from "@/lib/btc"
import { BITCOIN_REALMS, TEST_REALMS, type Realms } from "@/lib/config"
import { qevalJSON, qevalString, qevalUint } from "@/lib/gno"
import { rememberPurchase } from "@/lib/purchases"
import type { Invoice, Order, Payment, RelayStatus, WallConfig, WallPost } from "@/lib/types"

/**
 * Where a bitcoin payment stands, for an order, an invoice or a wall post alike. "ready" means it has
 * its confirmations, so anyone may finish it on Gno.land; "late" that the time to pay has run out.
 */
export type Stage = "pay" | "seen" | "confirming" | "ready" | "late" | "done"

/** Asks the relay how much work sits on a payment that is in a block. */
async function withConfirmations(relay: string, found: Payment | null): Promise<Payment | null> {
  if (found?.height && found.hash) {
    found.confirmations = await qevalUint(relay, `Confirmations(${found.height},"${found.hash}")`).catch(() => 0)
  }
  return found
}
export const readOrderPayment = async ({ relay, network }: Realms, order: Order) => withConfirmations(relay, await findPayment(network, order))
export const readPayment = async ({ relay, network }: Realms, address: string, p: { sats: number; after: number; deadline: number }) =>
  withConfirmations(relay, await findPaidTx(network, address, p.sats, p.after, p.deadline))

export function stageOf(payment: Payment | null, blocksLeft: number, need: number): Stage {
  if (!payment) return blocksLeft > 0 ? "pay" : "late"
  if (!payment.height) return "seen"
  return (payment.confirmations ?? 0) >= need ? "ready" : "confirming"
}
/**
 * Whether a payment can still release an order the swap already lets anyone end. That happens when the
 * relay drops the block the reservation started at before the confirmations came. The swap then counts
 * the window in heights, and the payment has to be in a block the relay still keeps.
 */
function stillCounts(order: Order, payment: Payment | null, relay: RelayStatus | null) {
  const r = order.reservation
  if (!r || !payment || !relay) return false
  const height = payment.height ?? relay.tip + 1
  return height - r.after <= r.window && height >= relay.lowest
}
export function orderStage(order: Order, payment: Payment | null, need: number, relay: RelayStatus | null): Stage {
  const r = order.reservation
  if (!r || (r.expirable && !stillCounts(order, payment, relay))) return "late"
  return stageOf(payment, r.blocks_left, need)
}

export type Swap = { realms: Realms; order: Order; payment: Payment | null; stage: Stage }
/** A gnome, a wall post or an invoice of this account. */
export type Item = {
  key: string
  kind: "gnome" | "post" | "invoice"
  id: number
  /** The realms it was made in: paid in test coins or in real bitcoin. */
  realms: Realms
  /** The gnome once minted. */
  gnome?: string
  text: string
  sats: number
  stage: Stage
  blocksLeft: number
  payment: Payment | null
  /** Bitcoin block of a finished payment, to list the newest first. */
  height: number
}

type Activity = {
  /** Orders this account reserved and has not received yet; null until their payments were looked for. */
  buying: Swap[] | null
  /** This account's orders whose buyer didn't pay in time: their deposit can be taken. */
  unpaid: { realms: Realms; order: Order }[]
  /** Gnomes, posts and invoices; null until read. */
  items: Item[] | null
  /** How many things wait for this account to do something. */
  due: number
  reload: () => void
}

const ActivityContext = createContext<Activity | null>(null)

// Who an invoice's gnome is for never changes, and neither does a minted gnome's number.
const known = new Map<string, string>()
async function once(gnomes: string, expr: string) {
  const key = `${gnomes}.${expr}`
  const value = known.get(key) ?? (await qevalString(gnomes, expr).catch(() => ""))
  if (value) known.set(key, value)
  return value
}
export const gnomeBuyer = (r: Realms, invoice: number) => once(r.gnomes, `OrderOf(${invoice}).Buyer.String()`)
export const gnomeOf = (r: Realms, invoice: number) => once(r.gnomes, `OrderOf(${invoice}).Gnome`)

async function loadItems(account: string, realms: Realms): Promise<Item[]> {
  const [invoices, posts, wall] = await Promise.all([
    qevalJSON<Invoice[]>(realms.btcpay, 'InvoicesJSON("", 100)'),
    qevalJSON<WallPost[]>(realms.wall, 'PostsJSON("", 100)'),
    qevalJSON<WallConfig>(realms.wall, "ConfigJSON()"),
  ])
  const gnomeInvoices = invoices.filter((i) => i.merchant_pkg === realms.gnomes).slice(0, 40)
  const owners = await Promise.all(gnomeInvoices.map((i) => gnomeBuyer(realms, i.id)))
  const mine = [
    ...gnomeInvoices.filter((_, n) => owners[n] === account).map((i) => ({ i, kind: "gnome" as const })),
    ...invoices.filter((i) => i.merchant === account && !i.merchant_pkg).map((i) => ({ i, kind: "invoice" as const })),
  ]
  const fromInvoices = mine.map(async ({ i, kind }): Promise<Item> => {
    const payment = i.status === "open" ? await readPayment(realms, i.address, i).catch(() => null) : null
    const gnome = kind === "gnome" && i.status === "paid" ? await gnomeOf(realms, i.id) : ""
    const stage = i.status === "paid" ? (kind === "gnome" && !gnome ? "ready" : "done") : i.status === "expired" ? "late" : stageOf(payment, i.blocks_left, i.confirmations)
    return {
      key: `${realms.base}${kind}-${i.id}`, kind, id: i.id, realms, gnome: gnome || undefined, text: i.memo, sats: i.sats, stage,
      blocksLeft: i.blocks_left, payment, height: i.paid_height || i.after,
    }
  })
  const fromPosts = posts.filter((p) => p.author === account).map(async (p): Promise<Item> => {
    const payment = p.status === "pending" ? await readPayment(realms, wall.address, p).catch(() => null) : null
    const stage = p.status === "paid" ? "done" : p.status === "expired" ? "late" : stageOf(payment, p.blocks_left, wall.confirmations)
    return { key: `${realms.base}post-${p.id}`, kind: "post", id: p.id, realms, text: p.message, sats: p.sats, stage, blocksLeft: p.blocks_left, payment, height: p.height || p.after }
  })
  return (await Promise.all([...fromInvoices, ...fromPosts])).sort((a, b) => b.height - a.height)
}

/** What the connected account has going, shared by the header, the strip under it, My orders and the wall. */
export function ActivityProvider({ children }: { children: ReactNode }) {
  const markets = useMarkets()
  const { account } = useWallet()
  const { state: bitcoin } = useBitcoin()
  const [buying, setBuying] = useState<Swap[] | null>(null)
  const [items, setItems] = useState<Item[] | null>(null)
  const [unpaid, setUnpaid] = useState<Activity["unpaid"]>([])
  const [turn, setTurn] = useState(0)
  // Without its relay a market can't say how far a payment is.
  const ready = markets.every((m) => m.relay || (!m.loading && m.updatedAt === null && m.realms.real))

  useEffect(() => {
    setBuying(null)
    setItems(null)
    setUnpaid([])
  }, [account])

  useEffect(() => {
    if (!account || !ready) return
    let live = true
    const all = markets.flatMap(({ realms, relay, config, orders }) => orders.map((order) => ({ realms, relay, order, need: config?.min_confirmations ?? 2 })))
    const mine = all.filter(({ order: o }) => o.status === "reserved" && o.reservation?.buyer === account)
    mine.forEach(({ realms, order }) => rememberPurchase(order, realms.real))
    const swaps = mine.map(async ({ realms, relay, order, need }): Promise<Swap> => {
      const payment = await readOrderPayment(realms, order)
      return { realms, order, payment, stage: orderStage(order, payment, need, relay) }
    })
    // The swap calls a reservation over without knowing of a payment, so look for one before saying nobody paid.
    const lapsed = all.filter(({ order: o }) => o.seller === account && o.reservation?.expirable).map(async ({ realms, relay, order, need }) =>
      orderStage(order, await readOrderPayment(realms, order), need, relay) === "late" ? { realms, order } : null)
    Promise.all(lapsed).then((o) => live && setUnpaid(o.filter((x) => x !== null)), () => undefined)
    // When a site does not answer, what was read last stays.
    Promise.all(swaps).then((s) => live && setBuying(s), () => undefined)
    // Items paid in real bitcoin come first: the two sets count Bitcoin blocks of different networks.
    const sets = bitcoin === "open" && BITCOIN_REALMS ? [BITCOIN_REALMS, TEST_REALMS] : [TEST_REALMS]
    Promise.all(sets.map((r) => loadItems(account, r))).then((i) => live && setItems(i.flat()), () => undefined)
    return () => {
      live = false
    }
  }, [account, ready, markets, bitcoin, turn])

  const reload = useCallback(() => setTurn((n) => n + 1), [])
  const value = useMemo(() => {
    const toPay = [...(buying ?? []), ...(items ?? []).filter((i) => i.kind !== "invoice")].filter((s) => s.stage === "pay")
    return { buying, unpaid, items, due: toPay.length + unpaid.length, reload }
  }, [buying, items, unpaid, reload])
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>
}

export function useActivity() {
  const value = useContext(ActivityContext)
  if (!value) throw new Error("useActivity outside ActivityProvider")
  return value
}
