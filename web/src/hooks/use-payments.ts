import { useEffect, useState } from "react"
import { useChain } from "@/hooks/use-chain"
import { CONFIG } from "@/lib/config"
import { qevalJSON, qevalString } from "@/lib/gno"
import type { Invoice, WallPost } from "@/lib/types"

export type PaymentItem = {
  key: string
  kind: "Sats Gnome" | "Wall post" | "Invoice"
  title: string
  sats: number
  state: "waiting" | "done" | "expired"
  detail: string
  href: string
}

/**
 * Bitcoin payments this account started outside the swap: gnome mints, wall posts and btcpay
 * invoices it opened itself. Read from the realms each refresh; nothing is stored locally.
 */
export function usePayments(account: string | null) {
  const { updatedAt } = useChain()
  const [items, setItems] = useState<PaymentItem[] | null>(null)

  useEffect(() => {
    if (!account) {
      setItems(null)
      return
    }
    let live = true
    ;(async () => {
      const out: PaymentItem[] = []
      const [invoices, posts] = await Promise.all([
        qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("", 100)').catch(() => [] as Invoice[]),
        qevalJSON<WallPost[]>(CONFIG.wall, 'PostsJSON("", 100)').catch(() => [] as WallPost[]),
      ])
      // Gnome invoices name the realm as merchant; the realm records who the gnome is for.
      const gnomeInvoices = invoices.filter((i) => i.merchant_pkg === CONFIG.gnomes).slice(0, 40)
      const buyers = await Promise.all(
        gnomeInvoices.map((i) => qevalString(CONFIG.gnomes, `OrderOf(${i.id}).Buyer.String()`).catch(() => "")),
      )
      for (const [n, inv] of gnomeInvoices.entries()) {
        if (buyers[n] !== account) continue
        const gnome = inv.status === "paid" ? await qevalString(CONFIG.gnomes, `OrderOf(${inv.id}).Gnome`).catch(() => "") : ""
        out.push({
          key: `gnome-${inv.id}`,
          kind: "Sats Gnome",
          title: gnome ? `Sats Gnome #${gnome}` : `Gnome mint, invoice #${inv.id}`,
          sats: inv.sats,
          state: inv.status === "open" ? "waiting" : inv.status === "paid" ? "done" : "expired",
          detail:
            inv.status === "open"
              ? `About ${inv.blocks_left} blocks left to pay`
              : inv.status === "paid"
                ? gnome ? "Minted to you" : "Paid; the relay bot mints it within minutes"
                : "Expired unpaid",
          href: inv.status === "open" ? `#/pay/${inv.id}` : "#/gnomes",
        })
      }
      for (const inv of invoices.filter((i) => i.merchant === account && !i.merchant_pkg)) {
        out.push({
          key: `invoice-${inv.id}`,
          kind: "Invoice",
          title: inv.memo || `Invoice #${inv.id}`,
          sats: inv.sats,
          state: inv.status === "open" ? "waiting" : inv.status === "paid" ? "done" : "expired",
          detail: inv.status === "open" ? `You asked for it; about ${inv.blocks_left} blocks left` : inv.status === "paid" ? "Paid to you" : "Expired unpaid",
          href: `#/pay/${inv.id}`,
        })
      }
      for (const p of posts.filter((p) => p.author === account)) {
        out.push({
          key: `post-${p.id}`,
          kind: "Wall post",
          title: `“${p.message}”`,
          sats: p.sats,
          state: p.status === "pending" ? "waiting" : p.status === "paid" ? "done" : "expired",
          detail: p.status === "pending" ? `About ${p.blocks_left} blocks left to pay` : p.status === "paid" ? "Published" : "Expired unpaid",
          href: "#/wall",
        })
      }
      const rank = { waiting: 0, done: 1, expired: 2 }
      out.sort((a, b) => rank[a.state] - rank[b.state])
      if (live) setItems(out)
    })()
    return () => {
      live = false
    }
  }, [account, updatedAt])

  return items
}
