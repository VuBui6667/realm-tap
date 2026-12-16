import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useChain } from "@/hooks/use-chain"
import { useWallet } from "@/hooks/use-wallet"
import { findPaidTx, findPayment } from "@/lib/btc"
import { CONFIG } from "@/lib/config"
import { qevalJSON, qevalString, qevalUint } from "@/lib/gno"
import { rememberPurchase } from "@/lib/purchases"
import type { Invoice, Order, Payment, WallConfig, WallPost } from "@/lib/types"

/**
 * Where a bitcoin payment stands, for an order, an invoice or a wall post alike. "ready" means it has
 * its confirmations, so anyone may finish it on Gno.land; "late" that the time to pay has run out.
 */
export type Stage = "pay" | "seen" | "confirming" | "ready" | "late" | "done"

/** Asks the relay how much work sits on a payment that is in a block. */
async function withConfirmations(found: Payment | null): Promise<Payment | null> {
  if (found?.height && found.hash) {
    found.confirmations = await qevalUint(CONFIG.relay, `Confirmations(${found.height},"${found.hash}")`).catch(() => 0)
  }
  return found
}
export const readOrderPayment = async (network: string, order: Order) => withConfirmations(await findPayment(network, order))
export const readPayment = async (network: string, address: string, p: { sats: number; after: number; deadline: number }) =>
  withConfirmations(await findPaidTx(network, address, p.sats, p.after, p.deadline))

export function stageOf(payment: Payment | null, blocksLeft: number, need: number): Stage {
  if (!payment) return blocksLeft > 0 ? "pay" : "late"
  if (!payment.height) return "seen"
  return (payment.confirmations ?? 0) >= need ? "ready" : "confirming"
}
export function orderStage(order: Order, payment: Payment | null, need: number): Stage {
  const r = order.reservation
  // Past the grace a payment made in time would have been released long ago, so one still here came too late.
  if (!r || r.expirable) return "late"
  return stageOf(payment, r.blocks_left, need)
}

export type Swap = { order: Order; payment: Payment | null; stage: Stage }
/** A gnome, a wall post or an invoice of this account. */
export type Item = {
  key: string
  kind: "gnome" | "post" | "invoice"
  id: number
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
  /** This account's orders whose buyer let the time run out: their deposit can be taken. */
  unpaid: Order[]
  /** Gnomes, posts and invoices; null until read. */
  items: Item[] | null
  /** How many things wait for this account to do something. */
  due: number
  reload: () => void
}

const ActivityContext = createContext<Activity | null>(null)

// Who an invoice's gnome is for never changes, and neither does a minted gnome's number.
const buyers = new Map<number, string>()
const minted = new Map<number, string>()
async function once(cache: Map<number, string>, id: number, expr: string) {
  const known = cache.get(id)
  if (known) return known
  const value = await qevalString(CONFIG.gnomes, expr).catch(() => "")
  if (value) cache.set(id, value)
  return value
}
export const gnomeBuyer = (invoice: number) => once(buyers, invoice, `OrderOf(${invoice}).Buyer.String()`)
export const gnomeOf = (invoice: number) => once(minted, invoice, `OrderOf(${invoice}).Gnome`)

async function loadItems(account: string, network: string): Promise<Item[]> {
  const [invoices, posts, wall] = await Promise.all([
    qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("", 100)'),
    qevalJSON<WallPost[]>(CONFIG.wall, 'PostsJSON("", 100)'),
    qevalJSON<WallConfig>(CONFIG.wall, "ConfigJSON()"),
  ])
  const gnomeInvoices = invoices.filter((i) => i.merchant_pkg === CONFIG.gnomes).slice(0, 40)
  const owners = await Promise.all(gnomeInvoices.map((i) => gnomeBuyer(i.id)))
  const mine = [
    ...gnomeInvoices.filter((_, n) => owners[n] === account).map((i) => ({ i, kind: "gnome" as const })),
    ...invoices.filter((i) => i.merchant === account && !i.merchant_pkg).map((i) => ({ i, kind: "invoice" as const })),
  ]
  const fromInvoices = mine.map(async ({ i, kind }): Promise<Item> => {
    const payment = i.status === "open" ? await readPayment(network, i.address, i).catch(() => null) : null
    const gnome = kind === "gnome" && i.status === "paid" ? await gnomeOf(i.id) : ""
    const stage = i.status === "paid" ? (kind === "gnome" && !gnome ? "ready" : "done") : i.status === "expired" ? "late" : stageOf(payment, i.blocks_left, i.confirmations)
    return {
      key: `${kind}-${i.id}`, kind, id: i.id, gnome: gnome || undefined, text: i.memo, sats: i.sats, stage,
      blocksLeft: i.blocks_left, payment, height: i.paid_height || i.after,
    }
  })
  const fromPosts = posts.filter((p) => p.author === account).map(async (p): Promise<Item> => {
    const payment = p.status === "pending" ? await readPayment(wall.network, wall.address, p).catch(() => null) : null
    const stage = p.status === "paid" ? "done" : p.status === "expired" ? "late" : stageOf(payment, p.blocks_left, wall.confirmations)
    return { key: `post-${p.id}`, kind: "post", id: p.id, text: p.message, sats: p.sats, stage, blocksLeft: p.blocks_left, payment, height: p.height || p.after }
  })
  return (await Promise.all([...fromInvoices, ...fromPosts])).sort((a, b) => b.height - a.height)
}

/** What the connected account has going, shared by the header, the strip under it, My orders and the wall. */
export function ActivityProvider({ children }: { children: ReactNode }) {
  const { orders, relay, config, updatedAt } = useChain()
  const { account } = useWallet()
  const [buying, setBuying] = useState<Swap[] | null>(null)
  const [items, setItems] = useState<Item[] | null>(null)
  const [turn, setTurn] = useState(0)
  const network = relay?.network
  const need = config?.min_confirmations ?? 2

  useEffect(() => {
    setBuying(null)
    setItems(null)
  }, [account])

  useEffect(() => {
    if (!account || !network) return
    let live = true
    const mine = orders.filter((o) => o.status === "reserved" && o.reservation?.buyer === account)
    mine.forEach(rememberPurchase)
    const swaps = mine.map(async (order) => {
      const payment = await readOrderPayment(network, order)
      return { order, payment, stage: orderStage(order, payment, need) }
    })
    // When a site does not answer, what was read last stays.
    Promise.all(swaps).then((s) => live && setBuying(s), () => undefined)
    loadItems(account, network).then((i) => live && setItems(i), () => undefined)
    return () => {
      live = false
    }
  }, [account, network, orders, need, updatedAt, turn])

  const reload = useCallback(() => setTurn((n) => n + 1), [])
  const value = useMemo(() => {
    const unpaid = account ? orders.filter((o) => o.seller === account && o.reservation?.expirable) : []
    const toPay = [...(buying ?? []), ...(items ?? []).filter((i) => i.kind !== "invoice")].filter((s) => s.stage === "pay")
    return { buying, unpaid, items, due: toPay.length + unpaid.length, reload }
  }, [buying, items, orders, account, reload])
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>
}

export function useActivity() {
  const value = useContext(ActivityContext)
  if (!value) throw new Error("useActivity outside ActivityProvider")
  return value
}
