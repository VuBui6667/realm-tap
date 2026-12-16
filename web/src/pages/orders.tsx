import { ArrowLeftRightIcon, CheckIcon, ClockIcon, ListIcon, MessageSquareTextIcon, ReceiptTextIcon, SparklesIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { GnomeImage } from "@/components/gnome-image"
import { Action, Ext, Lines, Pager, Tabs, usePages } from "@/components/kit"
import { useActivity, type Item, type Stage } from "@/hooks/use-activity"
import { useChain } from "@/hooks/use-chain"
import { useWallet } from "@/hooks/use-wallet"
import { explorerFor } from "@/lib/config"
import { blocksToTime, gnot, num } from "@/lib/format"
import { lastSats, purchases, settledBy } from "@/lib/purchases"
import { mySponsored } from "@/lib/sponsor"
import type { Order } from "@/lib/types"

type Tab = "all" | "buying" | "selling" | "rest"
const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "buying", label: "Buying" },
  { value: "selling", label: "Selling" },
  { value: "rest", label: "Gnomes and posts" },
]
/** One line of a list. `kind` says under which tab it belongs. */
type Row = { key: string; kind: Exclude<Tab, "all">; icon: React.ReactNode; title: string; note: string; href?: string; link?: string }

const ICONS = { gnome: <SparklesIcon />, post: <MessageSquareTextIcon />, invoice: <ReceiptTextIcon /> }
const quote = (s: string) => `“${[...s].length > 56 ? `${[...s].slice(0, 54).join("")}…` : s}”`
const itemName = (i: Item) => (i.kind === "gnome" ? (i.gnome ? `Sats Gnome ${i.gnome}` : "A new Sats Gnome") : i.kind === "post" ? quote(i.text) : i.text || `Invoice ${i.id}`)
const itemHref = (i: Item) => `#${i.realms.base}/${i.kind === "post" ? "wall" : "pay"}/${i.id}`
const itemSats = (i: Item) => `${num(i.sats)} sats${i.realms.real ? " of real bitcoin" : ""}`
const progress = (stage: Stage, confirmations: string) => (stage === "seen" ? "Paid. Waiting for a Bitcoin block" : stage === "ready" ? "Confirmed. Our bot finishes it within minutes" : `Paid. ${confirmations}`)

export function OrdersPage({ listed }: { listed: boolean }) {
  const { orders, relay, config, loading } = useChain()
  const { account, restoring, connecting, connect, busy, call } = useWallet()
  const { buying, unpaid, items } = useActivity()
  const [tab, setTab] = useState<Tab>("all")
  const need = config?.min_confirmations ?? 2

  const selling = orders.filter((o) => o.seller === account)
  const past = finished(orders, account, buying?.filter((s) => s.stage === "late").map((s) => s.order) ?? [], items ?? [], relay?.network).filter((r) => tab === "all" || r.kind === tab)
  const pages = usePages(past, 5)
  const pick = (t: Tab) => {
    setTab(t)
    pages.setPage(null)
  }
  // The banner about a new order belongs to the visit that made it.
  const [fresh] = useState(listed)
  useEffect(() => {
    if (listed) window.history.replaceState(null, "", "#/orders")
  }, [listed])

  if (!account) {
    const free = mySponsored()
    return (
      <main>
        <div className="page-head"><div><h1>My orders</h1></div></div>
        {restoring ? <Lines widths={["40%", "100%", "100%"]} label="Reconnecting your wallet" /> : (
          <section className="card empty"><span className="icon"><ListIcon /></span><div className="stack tight"><h2 className="lead">Connect your wallet to see your orders</h2><p className="quiet">They belong to the Gno.land account that made them.{free && " A free gnome needs no wallet, so it’s kept in this browser."}</p></div><div className="row"><Action busy={connecting} onClick={connect}>Connect wallet</Action>{free && <a className="btn line" href={`#/gnomes/watch/${free}`}>Open my free gnome</a>}</div></section>
        )}
      </main>
    )
  }
  if (loading || !buying || !items) {
    return <main><div className="page-head"><div><h1>My orders</h1></div></div><Lines widths={["40%", "100%", "100%", "60%"]} label="Reading your orders" /></main>
  }

  const on = (t: Tab) => tab === "all" || tab === t
  const toPay = on("buying") ? buying.filter((s) => s.stage === "pay") : []
  const itemsToPay = on("rest") ? items.filter((i) => i.stage === "pay" && i.kind !== "invoice") : []
  const toTake = on("selling") ? unpaid : []
  const going: Row[] = [
    ...buying.filter((s) => s.stage === "seen" || s.stage === "confirming" || s.stage === "ready").map(({ order: o, payment, stage }): Row => ({
      key: `o${o.id}`, kind: "buying", icon: <ArrowLeftRightIcon />, title: `Buying ${gnot(o.ugnot)} GNOT for ${num(o.reservation!.sats)} sats`,
      note: progress(stage, `${Math.min(need, payment?.confirmations ?? 0)} of ${need} confirmations`), href: `#/order/${o.id}`,
    })),
    ...items.filter((i) => ["seen", "confirming", "ready"].includes(i.stage) || (i.kind === "invoice" && i.stage === "pay")).map((i): Row => ({
      key: i.key, kind: "rest", icon: ICONS[i.kind], title: itemName(i),
      note: i.stage === "pay" ? `Waiting for someone to pay you ${itemSats(i)}` : progress(i.stage, "Waiting for its confirmation"), href: itemHref(i),
    })),
  ].filter((r) => on(r.kind))
  const sale = on("selling") ? selling.filter((o) => o.status === "open" || (o.status === "reserved" && !unpaid.some((u) => u.id === o.id))) : []
  const waiting = toPay.length + itemsToPay.length + toTake.length > 0
  const nothing = !buying.length && !items.length && !selling.length && !finished(orders, account, [], items).length
  const newest = fresh ? selling.filter((o) => o.status === "open").sort((a, b) => b.id - a.id)[0] : undefined

  return (
    <main>
      <div className="page-head with-tabs"><div><h1>My orders</h1></div>{!nothing && <Tabs label="Show" value={tab} onChange={pick} options={TABS} />}</div>
      {newest && <div className="note listed" role="status"><span className="good"><CheckIcon /></span><p><b>Order {newest.id} is for sale.</b> Your {gnot(newest.ugnot)} GNOT is locked on Gno.land until someone pays for it or you cancel. This page shows when a buyer reserves it.</p></div>}
      {nothing && (
        <section className="card empty"><span className="icon"><ListIcon /></span><div className="stack tight"><h2 className="lead">Nothing here yet</h2><p className="quiet">Orders, gnomes and posts show up here once you make one, with what you have to do next.</p></div><div className="row"><a className="btn" href="#/">Buy GNOT</a><a className="btn line" href="#/gnomes">Get a gnome</a></div></section>
      )}
      {waiting && (
        <Group title="Waiting for you">
          {toPay.map(({ order: o }) => (
            <div key={o.id} className="item urgent"><span className="icon"><ArrowLeftRightIcon /></span><div><b className="large">Buying {gnot(o.ugnot)} GNOT for {num(o.reservation!.sats)} sats</b><p className="warn">About {blocksToTime(o.reservation!.blocks_left)} left to pay</p></div><a className="btn" href={`#/order/${o.id}`}>Pay now</a></div>
          ))}
          {itemsToPay.map((i) => (
            <div key={i.key} className="item urgent"><span className="icon">{ICONS[i.kind]}</span><div><b className="large">{i.kind === "gnome" ? "A Sats Gnome" : `Your post ${quote(i.text)}`} for {itemSats(i)}</b><p className="warn">About {blocksToTime(i.blocksLeft)} left to pay</p></div><a className="btn" href={itemHref(i)}>Pay now</a></div>
          ))}
          {toTake.map((o) => {
            const name = `Expire order ${o.id}`
            return <div key={o.id} className="item urgent"><span className="icon"><ClockIcon /></span><div><b className="large">The buyer of order {o.id} didn’t pay</b><p className="warn">Their {gnot(o.reservation!.deposit_ugnot)} GNOT deposit is yours, and the order goes back on sale</p></div><Action busy={busy === name} disabled={!!busy} onClick={() => call({ name, func: "Expire", args: [o.id], done: "The deposit is in your wallet, and the order is for sale again." })}>Take the deposit</Action></div>
          })}
        </Group>
      )}
      {going.length > 0 && <Group title="In progress">{going.map((r) => <Line key={r.key} row={{ ...r, link: "Follow it" }} />)}</Group>}
      {sale.length > 0 ? (
        <Group title="For sale">
          {sale.map((o) => {
            const name = `Cancel order ${o.id}`
            return (
              <div key={o.id} className="item"><span className="icon"><ArrowLeftRightIcon /></span><div><b>{gnot(o.ugnot)} GNOT for {num(o.price_sats)} sats</b><p className="quiet"><a href={`#/order/${o.id}`}>Order {o.id}</a>, {o.reservation ? (o.reservation.blocks_left > 0 ? `reserved. The buyer has about ${blocksToTime(o.reservation.blocks_left)} left to pay` : "reserved. The time to pay is over") : "nobody has reserved it yet"}</p></div>{!o.reservation && <Action className="line sm act" busy={busy === name} disabled={!!busy} onClick={() => call({ name, func: "CancelOrder", args: [o.id], done: `Order ${o.id} is cancelled. Your GNOT is back.` })}>Cancel</Action>}</div>
            )
          })}
        </Group>
      ) : tab === "selling" && !toTake.length && (
        <section className="group"><div><h2>For sale</h2></div><div className="stack tight" style={{ alignItems: "flex-start" }}><p className="quiet" style={{ maxWidth: 440 }}>You aren’t selling any GNOT. Set a price and a Bitcoin address, and the sats go straight to you.</p><a className="btn" href="#/sell">Sell GNOT</a></div></section>
      )}
      {past.length > 0 && (
        <section className="group"><div><h2>Finished</h2></div><div className="card"><div className={pages.pages > 1 ? "rows-5" : undefined}>{pages.rows.map((r) => <Line key={r.key} row={r} />)}</div><Pager of={pages} unit="finished" label="Pages of finished orders" /></div></section>
      )}
      {tab === "buying" && <section className="group"><div><h2>Earlier purchases</h2></div><p className="quiet" style={{ maxWidth: 560 }}>Purchases are kept in this browser. For ones you made elsewhere, look in Adena’s history.</p></section>}
      {tab === "rest" && !going.length && !itemsToPay.length && !past.length && <p className="quiet">No gnomes or posts yet. <a href="#/gnomes">Get a gnome</a> or <a href="#/wall">write on the wall</a>.</p>}
    </main>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="group"><div><h2>{title}</h2></div><div className="card" style={{ overflow: "hidden" }}>{children}</div></section>
}

function Line({ row: r }: { row: Row }) {
  return (
    <div className="item">
      <span className="icon">{r.icon}</span>
      <div style={{ minWidth: 0 }}><b style={{ overflowWrap: "anywhere" }}>{r.title}</b><p className="quiet">{r.note}</p></div>
      {r.href && (r.href.startsWith("#") ? <a className="btn line sm act" href={r.href}>{r.link}</a> : <Ext className="btn line sm act" href={r.href}>{r.link}</Ext>)}
    </div>
  )
}

/** What is over: sales, purchases this browser remembers, gnomes, posts and invoices. Newest first within each. */
function finished(orders: Order[], account: string | null, late: Order[], items: Item[], network?: string): Row[] {
  const tx = (id: string) => `${explorerFor(network)}/tx/${id}`
  const swaps: (Row & { id: number })[] = [
    ...orders.filter((o) => o.seller === account && o.status === "filled").map((o) => ({ id: o.id, key: `s${o.id}`, kind: "selling" as const, icon: <ArrowLeftRightIcon />, title: `Sold ${gnot(o.ugnot)} GNOT from order ${o.id}`, note: `${num(lastSats(o))} sats sent to you`, href: tx(o.filled_tx), link: "See payment" })),
    ...purchases(account).flatMap((p) => {
      const o = orders.find((x) => x.id === p.order)
      const missed = { id: p.order, key: `b${p.order}-${p.sats}`, kind: "buying" as const, icon: <ClockIcon />, title: `Didn’t pay for order ${p.order} in time`, note: `${num(p.sats)} sats, and the ${gnot(p.deposit)} GNOT deposit went to the seller` }
      if (!o) return [{ ...missed, icon: <ArrowLeftRightIcon />, title: `Reserved ${gnot(p.ugnot)} GNOT, order ${p.order}`, note: `For ${num(p.sats)} sats`, href: `#/order/${p.order}`, link: "See it" }]
      if (settledBy(o, p)) return [{ ...missed, icon: <ArrowLeftRightIcon />, title: `Bought ${gnot(p.ugnot)} GNOT from order ${p.order}`, note: `${num(p.sats)} sats, released to you`, href: `#/order/${p.order}`, link: "See it" }]
      if (o.reservation?.sats === p.sats) return late.includes(o) ? [{ ...missed, href: `#/order/${o.id}`, link: "See it" }] : []
      return [missed]
    }),
  ].sort((a, b) => b.id - a.id)
  const rest = items.filter((i) => i.stage === "done" || i.stage === "late").map((i): Row => {
    const row = { key: i.key, kind: "rest" as const, icon: i.gnome ? <GnomeImage id={i.gnome} from={i.realms} /> : ICONS[i.kind], title: itemName(i) }
    if (i.stage === "late") return { ...row, title: i.kind === "gnome" ? `Gnome for ${itemSats(i)}` : i.kind === "post" ? `Post for ${itemSats(i)}` : itemName(i), note: i.kind === "gnome" ? "You didn’t pay in time, so it wasn’t minted" : i.kind === "post" ? "You didn’t pay in time, so it wasn’t posted" : "Nobody paid it in time" }
    return { ...row, note: i.kind === "gnome" ? `${itemSats(i)}, minted to you` : i.kind === "post" ? `${itemSats(i)}, on the wall` : `${itemSats(i)} paid to you`, href: itemHref(i), link: "See it" }
  })
  return [...swaps, ...rest]
}
