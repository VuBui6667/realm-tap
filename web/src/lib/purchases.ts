import { CONFIG } from "@/lib/config"
import type { Order } from "@/lib/types"

/**
 * Purchases made in this browser. The swap realm forgets the buyer once an order settles, so this is
 * how My orders can still list them.
 */
export type Purchase = {
  order: number
  buyer: string
  ugnot: number
  /** The exact amount this reservation asked for; no other reservation of the order has the same. */
  sats: number
  deposit: number
  address: string
  /** When this browser first saw the reservation, in ms. */
  at: number
  /** Made on the market for real bitcoin, whose orders are numbered on their own. */
  real?: boolean
}

const KEY = `realmtap.purchases.${CONFIG.chainId}`

export function purchases(buyer: string | null, real: boolean): Purchase[] {
  if (!buyer) return []
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Purchase[]
    return all.filter((p) => p.buyer === buyer && !!p.real === real)
  } catch {
    return []
  }
}

/** Remembers a live reservation; seeing it again changes nothing. */
export function rememberPurchase(o: Order, real: boolean) {
  const r = o.reservation
  if (!r) return
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Purchase[]
    if (all.some((p) => p.order === o.id && p.sats === r.sats && !!p.real === real)) return
    all.push({ order: o.id, buyer: r.buyer, ugnot: o.ugnot, sats: r.sats, deposit: r.deposit_ugnot, address: o.btc_address, at: Date.now(), ...(real && { real }) })
    localStorage.setItem(KEY, JSON.stringify(all.slice(-200)))
  } catch {
    // private mode: My orders then only lists what the chain still knows
  }
}

/** What the order's last buyer had to send: the price plus one sat for each reservation so far. */
export const lastSats = (o: Order) => o.price_sats + o.reservations

/** Whether this purchase is the one that settled the order, and not a later buyer's. */
export const settledBy = (o: Order, p: Purchase) => o.status === "filled" && lastSats(o) === p.sats
