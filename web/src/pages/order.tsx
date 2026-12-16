import { ArrowLeftRightIcon, CheckIcon, ChevronRightIcon, ClockIcon, InfoIcon, MessageSquareTextIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { CopyButton } from "@/components/copy-button"
import { Action, Ext, Lines } from "@/components/kit"
import { Address, NotSeen, PayQR, payUri, useSent } from "@/components/pay-parts"
import { orderStage, readOrderPayment, useActivity } from "@/hooks/use-activity"
import { useMarket } from "@/hooks/use-realms"
import { usePending } from "@/hooks/use-pending"
import { useReserve } from "@/hooks/use-reserve"
import { go } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { claimProof } from "@/lib/btc"
import { explorerFor } from "@/lib/config"
import { blocksToTime, btc, gnot, num, short, shortAddress } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import { getTx } from "@/lib/proof"
import { lastSats, purchases, rememberPurchase, settledBy } from "@/lib/purchases"
import { relayFresh } from "@/lib/relay"
import type { Order, Payment } from "@/lib/types"
import { cn } from "@/lib/utils"
import { nextSats, Ticket } from "@/pages/market"

export function OrderPage({ id, watch }: { id: number; watch?: boolean }) {
  const { realms, orders, relay, config, updatedAt, loading } = useMarket()
  const { real, base } = realms
  const { account } = useWallet()
  const listed = orders.find((o) => o.id === id)
  const [fetched, setFetched] = useState<Order | null | undefined>(undefined)

  // OrdersJSON returns the newest 100; older orders are read one by one.
  useEffect(() => {
    if (listed || loading) return
    qevalJSON<Order | null>(realms.swap, `OrderJSON(${id})`).then(setFetched, () => setFetched((o) => o ?? undefined))
  }, [id, listed, loading, updatedAt, realms])

  const order = listed ?? fetched
  useEffect(() => {
    if (order && account && order.reservation?.buyer === account) rememberPurchase(order, real)
  }, [order, account, real])

  if (order === undefined) {
    return <main><Lines widths={["30%", "60%", "100%", "100%", "80%"]} label={`Reading order ${id} from Gno.land`} /></main>
  }
  if (order === null) {
    return <main><div className="page-head"><div><h1>There is no order {id}</h1><p className="quiet">The market has no order with that number. Check the link you were given.</p></div></div><div className="row"><a className="btn" href={`#${base}/`}>Go to the market</a></div></main>
  }
  if (order.status === "reserved") {
    if (order.reservation!.buyer === account) return <Reserved order={order} />
    // Without a wallet this may be the buyer paying from a phone, so only the market's own links lead to the view for others.
    return order.seller === account ? <Sellers order={order} /> : watch ? <Watching order={order} /> : <Reserved order={order} />
  }
  if (order.status === "filled") return <Released order={order} />
  if (order.status === "cancelled") {
    return <main><div className="page-head"><div><p className="quiet small"><a className="link" href={`#${base}/`}>Market</a></p><h1>Order {order.id} was cancelled</h1><p className="quiet">The seller took their {gnot(order.ugnot)} GNOT back. Don’t send bitcoin for it.</p></div></div><div className="row"><a className="btn" href={`#${base}/`}>See the other orders</a></div></main>
  }
  const missed = purchases(account, real).find((p) => p.order === order.id)
  return (
    <main>
      <div className="page-head"><div><p className="quiet small"><a className="link" href={`#${base}/`}>Market</a></p><h1>Order {order.id} is for sale</h1><p className="quiet">{missed ? "You reserved it before and the time ran out. Reserve it again for a new amount; the old one no longer counts." : `Reserve it and you have about ${hours(config?.pay_window)} to send the ${real ? "real " : ""}bitcoin.`}</p></div></div>
      <div className="for-sale">
        <Ticket order={order} behind={!relayFresh(relay?.time)} alone />
        <div className="stack" style={{ gap: 28 }}>
          <section className="stack" aria-labelledby="then-h">
            <h2 id="then-h">What happens next</h2>
            <ol className="timeline">
              <li><b>You reserve it in Adena</b><p className="quiet small">Nobody else can buy it, and you get an exact amount to send.</p></li>
              <li><b>You send that amount from a Bitcoin wallet</b><p className="quiet small">It goes straight to the seller.</p></li>
              <li><b>Gno.land checks the payment itself</b><p className="quiet small">It waits for {config?.min_confirmations ?? 2} confirmations. You can close the page.</p></li>
              <li className="done"><b>The {gnot(order.ugnot)} GNOT arrives in Adena</b><p className="quiet small">Your deposit comes back with it.</p></li>
            </ol>
          </section>
          <dl className="facts left"><dt>Seller</dt><dd className="mono" title={order.seller}>{shortAddress(order.seller)}</dd><dt>Paid to</dt><dd className="mono"><Ext href={`${explorerFor(realms.network)}/address/${order.btc_address}`}>{short(order.btc_address, 8)}</Ext></dd></dl>
        </div>
      </div>
    </main>
  )
}

/** A window of blocks in words: "2 hours". */
const hours = (blocks = 12) => blocksToTime(blocks).replace(" h", " hours")

type StepState = "done" | "now" | "next"
function Steps({ steps }: { steps: [string, StepState][] }) {
  return (
    <ol className="steps" aria-label="Progress">
      {steps.map(([label, state]) => <li key={label} className={state} aria-current={state === "now" ? "step" : undefined}><i />{label}</li>)}
    </ol>
  )
}

function Band({ title, children, steps, side, from = ["My orders", "#/orders"] }: { from?: [string, string]; title: string; children?: React.ReactNode; steps: [string, StepState][]; side?: React.ReactNode }) {
  return (
    <div className="band"><div>
      <div className="between" style={{ flexWrap: "wrap" }}>
        <div className="stack tighter"><p className="quiet small"><a className="link" href={from[1]}>{from[0]}</a></p><h1>{title}</h1>{children && <p className="quiet">{children}</p>}</div>
        {side}
      </div>
      <Steps steps={steps} />
    </div></div>
  )
}

/** Watches the order's address on mempool.space and asks the relay how much work sits on the payment. */
function usePayment(order: Order) {
  const { realms, updatedAt } = useMarket()
  const [payment, setPayment] = useState<Payment | null>(null)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const check = useCallback(async () => {
    try {
      setPayment(await readOrderPayment(realms, order))
      setCheckedAt(Date.now())
    } catch {
      // mempool.space didn't answer: keep the last answer, and its time
    }
  }, [realms, order])
  useEffect(() => {
    check()
  }, [check, updatedAt])
  // The header and the market must not go on asking for a payment this page has just found.
  const { reload } = useActivity()
  const found = payment !== null
  useEffect(() => {
    if (found) reload()
  }, [found, reload])
  return { payment, checkedAt, check, network: realms.network }
}

function Reserved({ order }: { order: Order }) {
  const { realms: { real }, config, relay, bitcoinTip, updatedAt } = useMarket()
  const { account } = useWallet()
  const { payment, checkedAt, check, network } = usePayment(order)
  const [sent, setSent] = useSent(`${real ? "bitcoin-" : ""}order-${order.id}-${order.reservation!.sats}`)
  const [checkNow, checking] = usePending(check)
  // When Gno.land stops answering nothing here changes, so look at the age of what is shown on a clock.
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const r = order.reservation!
  const need = config?.min_confirmations ?? 2
  const stage = orderStage(order, payment, need, relay)

  if (checkedAt === null) return <main><Lines widths={["30%", "60%", "100%", "100%", "80%"]} label="Looking for a payment on Bitcoin" /></main>
  if (stage === "late") return <Late order={order} payment={payment} />
  if (stage !== "pay") return <Found order={order} payment={payment!} ready={stage === "ready"} need={need} />

  // Real blocks come one by one, so Bitcoin's own tip says better than the relay, which can be a few behind.
  const left = real && bitcoinTip ? Math.max(0, Math.min(r.blocks_left, r.deadline - bitcoinTip)) : r.blocks_left
  const tight = left <= 3
  // So close to the end a payment would more likely cost the sats than bring the GNOT.
  const tooLate = real && left <= 2
  // Nobody should send real bitcoin on old numbers: the time left could be wrong, or the order gone.
  const stale = real && (!relayFresh(relay?.time) || updatedAt === null || now - updatedAt > 5 * 60_000)
  const used = Math.min(r.window, Math.max(1, r.window - left))
  return (
    <>
      <Band
        title={stale && !sent ? "Don’t pay just yet" : tooLate && !sent ? "Too late to pay safely" : sent ? `Looking for your ${num(r.sats)} sats` : `Send ${num(r.sats)} sats to get ${gnot(order.ugnot)} GNOT`}
        steps={[["Reserved", "done"], ["Pay", "now"], ["Confirm", "next"], ["Release", "next"]]}
        side={!(stale && !sent) &&
          <div className="stack tight">
            <p><b className={cn(tight && "warn")}>About {blocksToTime(left)} left</b> <span className="quiet">to get into a block</span></p>
            <div className="window" role="img" aria-label={`${left} of ${r.window} blocks left`} style={{ gridTemplateColumns: `repeat(${r.window}, minmax(0, 1fr))` }}>
              {Array.from({ length: r.window }, (_, i) => <i key={i} className={cn(i >= used && "free")} />)}
            </div>
          </div>
        }
      />
      <main>
        {sent ? (
          <NotSeen address={order.btc_address} sats={r.sats} network={network} checkedAt={checkedAt!} checking={checking} onCheck={checkNow} onBack={() => setSent(false)} />
        ) : stale ? (
          <section className="card pad stack" style={{ maxWidth: 680 }}>
            <div className="note warm"><span className="warn"><TriangleAlertIcon /></span><p><b>Gno.land can’t say right now how much time you have.</b> <span className="warn">It isn’t answering, or it’s more than 3 hours behind Bitcoin. The amount and the address come back here once it has caught up.</span></p></div>
            <div className="row"><a className="btn line" href="#/relay">See how far behind it is</a><button type="button" className="btn ghost" onClick={() => setSent(true)}>I’ve already sent it</button></div>
          </section>
        ) : tooLate ? (
          <section className="card pad stack" style={{ maxWidth: 680 }}>
            <div className="note warm"><span className="warn"><TriangleAlertIcon /></span><p><b>Don’t send the sats now.</b> <span className="warn">A block can take longer than the time that’s left. If your payment came too late, the seller would keep the sats and you’d get no GNOT.</span></p></div>
            <p className="quiet">If you don’t pay, you lose only the {gnot(r.deposit_ugnot)} GNOT deposit.</p>
            <div className="row"><button type="button" className="btn line" onClick={() => setSent(true)}>I’ve already sent it</button></div>
          </section>
        ) : (
          <section className="card pay" aria-label="Payment details">
            <div className="pay-qr"><PayQR address={order.btc_address} sats={r.sats} /><p className="quiet">Scan it with your Bitcoin wallet. The address and the amount are filled in.</p></div>
            <div className="pay-info">
              <div className="pay-row"><p className="quiet small">Exact amount</p><p className="big" style={{ fontSize: 38 }}>{num(r.sats)} <small>sats</small></p><CopyButton text={String(r.sats)}>Copy amount</CopyButton></div>
              <div className="pay-row"><p className="quiet small">{real ? "Bitcoin address" : "Bitcoin testnet4 address"}</p><Address value={order.btc_address} className="pay-address" /><CopyButton text={order.btc_address}>Copy address</CopyButton></div>
              <div className="pay-row" style={{ display: "block" }}><div className="note warm"><span className="warn"><TriangleAlertIcon /></span><p><b>Send exactly this, once, and don’t wait.</b> <span className="warn">It has to be in a Bitcoin block before time runs out. A late payment or another amount goes to the seller and can’t release your GNOT.</span></p></div></div>
              {real && <div className="pay-row" style={{ display: "block" }}><ul className="bullets small"><li>This is BTC, which has value. Send it on the Bitcoin network, not over Lightning.</li><li>Pick your wallet’s fee for the next block or two.</li><li>Pay from your own wallet. Many exchanges take their fee out of the amount, and then it doesn’t match.</li></ul></div>}
              <div className="pay-row row" style={{ display: "flex" }}><a className="btn xl" href={payUri(order.btc_address, r.sats)}>Open in wallet</a><button type="button" className="btn line xl" onClick={() => setSent(true)}>I’ve sent it</button><p className="quiet small" style={{ flex: "1 1 180px" }}>In BTC that’s {btc(r.sats)}. {!real && " Your wallet’s normal fee is enough."}</p></div>
            </div>
          </section>
        )}
        {account === r.buyer ? (
          <p className="quiet">You can close this page. Your order stays under <a href="#/orders">My orders</a>, and your payment is noticed either way.</p>
        ) : (
          <p className="quiet">You don’t need Adena here. The GNOT goes to {shortAddress(r.buyer)}, the account that reserved this order. Keep this link to come back.</p>
        )}
      </main>
    </>
  )
}

function Found({ order, payment, ready, need }: { order: Order; payment: Payment; ready: boolean; need: number }) {
  const { realms: { real, base, network, swap, reservationBlocks } } = useMarket()
  const { busy, call } = useWallet()
  const r = order.reservation!
  const confirmations = Math.min(need, payment.confirmations ?? 0)
  const seen = !payment.height
  // Releasing is open to anyone; the relay bot does it on its next round.
  const [release, releasing] = usePending(async () => {
    const proof = await claimProof(network, payment.txid)
    await call({ name: `Release order ${order.id}`, func: "Claim", args: [order.id, proof.raw, payment.height!, proof.proof, proof.index], pkg: swap, done: `${gnot(order.ugnot)} GNOT released.` })
  })
  return (
    <>
      <Band
        title={ready ? "Your payment is confirmed" : "Your payment was found. Don’t send it again"}
        steps={[["Reserved", "done"], ["Paid", "done"], [ready ? "Confirmed" : "Confirming", ready ? "done" : "now"], ["Release", ready ? "now" : "next"]]}
      >
        {ready ? `${gnot(order.ugnot)} GNOT and the ${gnot(r.deposit_ugnot)} GNOT deposit are on their way. Our bot releases them within about ${real ? "half an hour" : "10 minutes"}.`
          : seen ? `It isn’t in a block yet. It has about ${blocksToTime(r.blocks_left)} left to get into one, ${real ? "and a low fee can take longer than that. If your wallet can raise the fee, do it" : "and your wallet’s normal fee is enough for that"}.`
          : `${gnot(order.ugnot)} GNOT and your ${gnot(r.deposit_ugnot)} GNOT deposit are released on their own after ${need} confirmations. ${real ? "Bitcoin makes a block about every 10 minutes" : "On testnet4 that can take a few hours"}.`}
      </Band>
      <main>
        <section className="card pad stack" aria-label="Confirmations" style={{ gap: 20 }}>
          <div className="between"><h2>{seen ? "Waiting for a block" : `${confirmations} of ${need} confirmations`}</h2><span className="quiet small">Checked every 30 seconds</span></div>
          <ol className="chain" style={{ gridTemplateColumns: need === 2 ? undefined : `repeat(${need + 2}, minmax(0, 1fr))` }}>
            <li className="mine"><div><b>Your payment</b><p className="small warn">{num(r.sats)} sats</p></div><p className="small">{seen ? "Not in a block yet" : `Block ${num(payment.height!)}`}</p></li>
            {Array.from({ length: need }, (_, i) => {
              const done = i < confirmations
              return (
                <li key={i} className={done ? "done" : "later"}><div><b>{["First", "Second", "Third", "Fourth", "Fifth", "Sixth"][i] ?? i + 1} confirmation</b><p className="small">{done ? "Done" : seen ? "After that" : i === confirmations ? "Waiting for a block" : "After that one"}</p></div></li>
              )
            })}
            <li className="later"><div><b>{gnot(order.ugnot)} GNOT released</b><p className="small">To {shortAddress(r.buyer)}</p></div></li>
          </ol>
          {ready ? (
            <div className="between" style={{ flexWrap: "wrap" }}><p className="quiet" style={{ maxWidth: 680 }}>Don’t want to wait? Anyone can release it, from any Adena account. It costs a little gas.</p><Action className="line" busy={releasing} disabled={!!busy} onClick={release}>Release it now</Action></div>
          ) : (
            <>
            {reservationBlocks && <EndsEarly order={order} />}
            {!real && <p className="quiet" style={{ maxWidth: 680 }}>This can take more than {need} blocks. Anyone can mine an easy block on testnet4, so only real work counts as a confirmation. <a href="#/how/work">Why?</a></p>}
            </>
          )}
        </section>
        <div className="between actions" style={{ flexWrap: "wrap" }}><p><b>You can close this page.</b> <span className="quiet">Nothing is left for you to do.</span></p><div className="row"><Ext className="btn line" href={`${explorerFor(network)}/tx/${payment.txid}`}>See the Bitcoin transaction</Ext><a className="btn" href={`#${base}/`}>Back to the market</a></div></div>
      </main>
    </>
  )
}

/** On mainnet a reservation can end before the confirmations come, and whoever paid should know how long that leaves. */
function EndsEarly({ order }: { order: Order }) {
  const { realms, relay } = useMarket()
  const r = order.reservation!
  const left = r.after + realms.reservationBlocks! - (relay?.tip ?? r.after)
  return (
    <div className="note warm" style={{ maxWidth: 680 }}>
      <span className="warn"><ClockIcon /></span>
      {r.expirable ? <p><b>Anyone can end this reservation now.</b> <span className="warn">Your payment still counts until somebody does. If that happens first, the seller keeps the sats and your deposit.</span></p>
        : <p><b>The confirmations have to come within about {num(Math.max(1, left))} more {left > 1 ? "blocks" : "block"}.</b> <span className="warn">After that anyone can end the reservation, and the seller would keep the sats and your deposit. <a href="#/how/early">Why?</a></span></p>}
    </div>
  )
}

function Late({ order, payment }: { order: Order; payment: Payment | null }) {
  const { realms: { base, network, swap }, orders, relay, config } = useMarket()
  const { account, busy, call } = useWallet()
  const { reserve, reserving } = useReserve()
  const r = order.reservation!
  const others = orders.filter((o) => o.status === "open" && o.seller !== account).sort((a, b) => a.price_sats / a.ugnot - b.price_sats / b.ugnot)
  const again = async (o: Order) => {
    if ((await reserve(o)) === "done") go(`${base}/order/${o.id}`)
  }
  const deposit = `${gnot(r.deposit_ugnot)} GNOT`
  return (
    <>
      <Band title={`Time ran out. Don’t pay order ${order.id} now`} steps={[["Reserved", "done"], ["Not paid in time", "now"], ["Confirm", "next"], ["Release", "next"]]}>
        No payment got into a block in time, so your {deposit} deposit goes to the seller.
      </Band>
      <main>
        <div className="two" style={{ gridTemplateColumns: "minmax(0, 1fr) 420px", gap: 20, alignItems: "stretch" }}>
          <section className="card" aria-labelledby="again-h" style={{ overflow: "hidden" }}>
            <div className="stack tighter" style={{ padding: "16px 18px 14px" }}><h2 id="again-h">Still want GNOT?</h2><p className="quiet">{others.length ? `Reserve another order and you get a new amount to send and about ${hours(config?.pay_window)}.` : "Nothing else is for sale right now. Check back a little later."}</p></div>
            <ul className="again">
              {others.slice(0, 3).map((o, i) => (
                <li key={o.id}><div><b className="large">{gnot(o.ugnot)} GNOT</b><p className="quiet">Order {o.id}, {num(nextSats(o))} sats</p></div>{account && relayFresh(relay?.time) ? <Action className={cn(i > 0 && "line")} busy={reserving === o.id} disabled={!!busy} aria-label={`Reserve order ${o.id}`} onClick={() => again(o)}>Reserve</Action> : <a className={cn("btn", i > 0 && "line")} href={`#${base}/order/${o.id}`} aria-label={`Open order ${o.id}`}>Open</a>}</li>
              ))}
            </ul>
            <div className="card-foot quiet small"><span>Each one needs a new deposit</span><a className="link" href={`#${base}/`}>{others.length ? `See all ${others.length} orders` : "Go to the market"}</a></div>
          </section>
          <section className="card pad stack" style={{ padding: "16px 18px" }} aria-labelledby="what-h">
            <h2 id="what-h">What happened</h2>
            <dl className="facts"><dt>You reserved</dt><dd>{gnot(order.ugnot)} GNOT</dd><dt>You had to send</dt><dd>{num(r.sats)} sats</dd><dt>Payment found</dt><dd>{payment ? "Too late to count" : "None"}</dd><dt>Your deposit</dt><dd className="warn">{deposit}, to the seller</dd><dt>Order {order.id}</dt><dd>{r.expirable ? "Can go back on sale now" : "Back on sale later"}</dd></dl>
            {r.expirable && account && <Action className="line" busy={busy === `Expire order ${order.id}`} disabled={!!busy} onClick={() => call({ name: `Expire order ${order.id}`, func: "Expire", args: [order.id], pkg: swap, done: `Order ${order.id} is for sale again.` })}>Put order {order.id} back on sale</Action>}
            <p className="quiet small" style={{ marginTop: "auto" }}>The deposit pays the seller for the time nobody else could buy.</p>
          </section>
        </div>
        <div className="two even" style={{ marginTop: 12 }}>
          <section className="stack tighter"><h2>Already sent the sats?</h2><p className="quiet">If they got into a block in time, they still count and the GNOT is released. If not, they went to the seller, and nobody can take them back.</p><p><Ext href={`${explorerFor(network)}/address/${order.btc_address}`}>See payments to that address</Ext></p></section>
          <section className="stack tighter"><h2>To make it next time</h2><p className="quiet">Have the sats in your wallet before you reserve, and pay right away with your wallet’s normal fee. Blocks can be slow, and the payment has to be in one before time runs out.</p></section>
        </div>
      </main>
    </>
  )
}

/** What anybody else sees of an order somebody reserved: how far it is, and nothing that asks them to pay. */
function Watching({ order }: { order: Order }) {
  const { realms: { real, base, network }, config, relay } = useMarket()
  const { payment, checkedAt } = usePayment(order)
  const r = order.reservation!
  const need = config?.min_confirmations ?? 2
  const gets = `${gnot(order.ugnot)} GNOT`
  if (checkedAt === null) return <main><Lines widths={["30%", "60%", "100%", "100%", "80%"]} label="Looking for a payment on Bitcoin" /></main>

  const stage = orderStage(order, payment, need, relay)
  const confirmations = Math.min(need, payment?.confirmations ?? 0)
  const [title, text] = stage === "late" ? [`Time ran out for order ${order.id}`, "No payment that counts was found in time. The order goes back on sale once somebody ends the reservation."]
    : stage === "pay" ? [`Order ${order.id} is waiting for its buyer to pay`, `They have about ${blocksToTime(r.blocks_left)} left to get ${num(r.sats)} sats into a Bitcoin block.`]
    : stage === "seen" ? [`Order ${order.id} is paid`, "The payment is waiting to get into a Bitcoin block."]
    : stage === "ready" ? [`Order ${order.id} is confirmed`, `The ${gets} goes to the buyer within about ${real ? "half an hour" : "10 minutes"}.`]
    : [`Order ${order.id} is paid`, `The ${gets} goes to the buyer after ${need} confirmations. ${real ? "Bitcoin makes a block about every 10 minutes" : "On testnet4 that can take a few hours"}.`]
  const paid = stage !== "pay" && stage !== "late"
  type Step = [state: string, what: string, note: string]
  const timeline: Step[] = [
    ["done", "Reserved", `Nobody else can buy it. The buyer left a ${gnot(r.deposit_ugnot)} GNOT deposit.`],
    ...(stage === "late" ? [
      ["now", "Not paid in time", `${num(r.sats)} sats had to be in a Bitcoin block by now.`],
      ["future", "The reservation is ended", "Anyone can do that. The deposit goes to the seller."],
      ["future", "Back on sale", "The GNOT never left the order."],
    ] satisfies Step[] : [
      paid ? ["done", `${num(r.sats)} sats paid`, payment?.height ? `In Bitcoin block ${num(payment.height)}, straight to the seller.` : "Sent to the seller, and not in a block yet."]
        : ["now", "Waiting for the payment", `${num(r.sats)} sats, straight to the seller.`],
      [stage === "ready" ? "done" : paid ? "now" : "future", `${confirmations} of ${need} confirmations`, "Gno.land checks the payment and the blocks on top of it by itself."],
      [stage === "ready" ? "now" : "future", `${gets} released`, "To the buyer, with their deposit. Nobody has to approve it."],
    ] satisfies Step[]),
  ]
  return (
    <>
      <Band
        from={["Market", `#${base}/`]}
        title={title}
        steps={[["Reserved", "done"], stage === "late" ? ["Not paid in time", "now"] : [paid ? "Paid" : "Payment", paid ? "done" : "now"], [stage === "ready" ? "Confirmed" : "Confirm", stage === "ready" ? "done" : paid ? "now" : "next"], ["Release", stage === "ready" ? "now" : "next"]]}
      >
        {text}
      </Band>
      <main>
        <div className="two" style={{ gridTemplateColumns: "minmax(0, 1fr) 420px", gap: 20, alignItems: "stretch" }}>
          <section className="card pad stack" style={{ padding: "16px 18px" }} aria-labelledby="progress-h">
            <h2 id="progress-h">Progress</h2>
            <ol className="timeline">
              {timeline.map(([state, what, note]) => <li key={what} className={state}><b>{what}</b><p className="quiet small">{note}</p></li>)}
            </ol>
            <div className="note" style={{ marginTop: "auto" }}><span><InfoIcon /></span><p><b>Don’t send bitcoin for this order.</b> <span className="quiet">It’s reserved, and the GNOT goes only to the account that reserved it. Was that you? <a href={`#${base}/order/${order.id}`}>Open your payment page</a></span></p></div>
          </section>
          <section className="card pad stack" style={{ padding: "16px 18px" }} aria-labelledby="details-h">
            <h2 id="details-h">Details of order {order.id}</h2>
            <dl className="facts">
              <dt>For sale</dt><dd><b>{gets}</b></dd>
              <dt>Price</dt><dd>{num(r.sats)} sats</dd>
              <dt>Seller</dt><dd className="mono" title={order.seller}>{shortAddress(order.seller)}</dd>
              <dt>Reserved by</dt><dd className="mono" title={r.buyer}>{shortAddress(r.buyer)}</dd>
              <dt>Reserved after</dt><dd>Bitcoin block {num(r.after)}</dd>
              <dt>Their deposit</dt><dd>{gnot(r.deposit_ugnot)} GNOT</dd>
              <dt>Transaction</dt><dd>{payment ? <Ext className="mono" href={`${explorerFor(network)}/tx/${payment.txid}`}>{short(payment.txid, 8)}</Ext> : "None seen yet"}</dd>
            </dl>
          </section>
        </div>
        <Offers title={real ? "Have bitcoin to spend?" : "Have testnet bitcoin?"} />
      </main>
    </>
  )
}

/** What the seller sees of an order somebody reserved. */
function Sellers({ order }: { order: Order }) {
  const { busy, call } = useWallet()
  const { realms: { swap }, config, relay } = useMarket()
  const { payment, checkedAt } = usePayment(order)
  const r = order.reservation!
  const stage = orderStage(order, payment, config?.min_confirmations ?? 2, relay)
  // Before mempool.space answered, "late" only means that nobody has looked for a payment yet.
  const unknown = stage === "late" && checkedAt === null
  const expire = `Expire order ${order.id}`
  return (
    <>
      <Band
        title={unknown ? `Looking for the payment for order ${order.id}` : stage === "late" ? `The buyer of order ${order.id} didn’t pay` : payment ? `Order ${order.id} is being paid` : `Someone reserved order ${order.id}`}
        steps={[["Reserved", "done"], [payment ? "Paid" : "Their payment", payment ? "done" : "now"], ["Confirm", payment ? "now" : "next"], ["Release", "next"]]}
      >
        {unknown ? "Their time to pay is over. Checking Bitcoin for a payment made in time." : stage === "late" ? (r.expirable ? `Their ${gnot(r.deposit_ugnot)} GNOT deposit is yours, and the order goes back on sale.` : "Their time is over. The deposit is yours a few hours from now, in case a payment made in time is still confirming.")
          : payment ? `${num(r.sats)} sats are on their way to your address. The GNOT goes to the buyer once they’re confirmed.`
          : `They have about ${blocksToTime(r.blocks_left)} left to send ${num(r.sats)} sats to your address. If they don’t, you keep their deposit.`}
      </Band>
      <main>
        <section className="card pad stack" style={{ maxWidth: 620 }}>
          <dl className="facts"><dt>You sell</dt><dd>{gnot(order.ugnot)} GNOT</dd><dt>You receive</dt><dd>{num(r.sats)} sats</dd><dt>Paid to</dt><dd className="mono">{order.btc_address}</dd><dt>Their deposit</dt><dd>{gnot(r.deposit_ugnot)} GNOT</dd><dt>Payment</dt><dd>{checkedAt === null ? "Looking…" : payment ? (payment.height ? `In block ${num(payment.height)}` : "Seen, not in a block yet") : "Not seen yet"}</dd></dl>
          {r.expirable && stage === "late" && !unknown && <Action busy={busy === expire} disabled={!!busy} onClick={() => call({ name: expire, func: "Expire", args: [order.id], pkg: swap, done: "The deposit is in your wallet, and the order is for sale again." })}>Take the deposit</Action>}
        </section>
      </main>
    </>
  )
}

/** What else a visitor can do with bitcoin, under an order they can't buy. */
function Offers({ title, more }: { title: string; more?: boolean }) {
  const { realms: { base }, orders } = useMarket()
  const { account } = useWallet()
  const cheapest = orders.filter((o) => o.status === "open" && o.seller !== account).sort((a, b) => a.price_sats / a.ugnot - b.price_sats / b.ugnot)[0]
  return (
    <section className="stack" style={{ gap: 12, marginTop: 12 }} aria-labelledby="next-h">
      <h2 id="next-h">{title}</h2>
      <div className="offers">
        {cheapest && <a className="card" href={`#${base}/order/${cheapest.id}`}><span className="icon"><ArrowLeftRightIcon /></span><span><b>Buy {gnot(cheapest.ugnot)} {more ? "more " : ""}GNOT</b><span className="quiet">{num(nextSats(cheapest))} sats, the cheapest order now</span></span><ChevronRightIcon /></a>}
        <a className="card" href={`#${base}/gnomes`}><span className="icon"><SparklesIcon /></span><span><b>Mint a Sats Gnome</b><span className="quiet">3,000 sats, drawn from your payment</span></span><ChevronRightIcon /></a>
        <a className="card" href={`#${base}/wall`}><span className="icon"><MessageSquareTextIcon /></span><span><b>Write on the wall</b><span className="quiet">From 1,000 sats, and it stays there</span></span><ChevronRightIcon /></a>
      </div>
    </section>
  )
}

function Released({ order }: { order: Order }) {
  const { realms: { real, base, network }, config } = useMarket()
  const { account } = useWallet()
  const [height, setHeight] = useState<number | null>(null)
  const mine = useMemo(() => purchases(account, real).find((p) => settledBy(order, p)), [account, order, real])
  useEffect(() => {
    getTx(network, order.filled_tx).then((tx) => setHeight(tx.status.block_height ?? null), () => undefined)
  }, [network, order.filled_tx])

  const sats = `${num(lastSats(order))} sats`
  const need = config?.min_confirmations ?? 2
  const block = height ? `Block ${num(height)}, which the relay had already checked.` : "In a block the relay had already checked."
  const checks = [
    ["The payment is real", "Its id was worked out again from the raw transaction."],
    ["It paid the right address and amount", `${sats}, an amount given to one buyer only.`],
    ["It’s inside a Bitcoin block", block],
    ["It’s buried deep enough", `${need} confirmations of real mining work on top.`],
  ]
  return (
    <>
      <div className="band"><div>
        <div className="between" style={{ flexWrap: "wrap" }}>
          <div className="stack tighter">
            <p className="quiet small">{mine ? <a className="link" href="#/orders">My orders</a> : <a className="link" href={`#${base}/`}>Market</a>}</p>
            <h1>{mine ? `${gnot(order.ugnot)} GNOT is in your wallet` : `Order ${order.id} was paid, and ${gnot(order.ugnot)} GNOT released`}</h1>
            <p className="quiet">{mine ? `Your ${gnot(mine.deposit)} GNOT deposit came back with it. Nobody had to approve it.` : "Gno.land checked the bitcoin payment by itself. Nobody had to approve it."}</p>
          </div>
          <a className="btn" href={`#${base}/`}>Back to the market</a>
        </div>
        <Steps steps={[["Reserved", "done"], ["Paid", "done"], ["Confirmed", "done"], ["Released", "done"]]} />
      </div></div>
      <main>
        <div className="two" style={{ gridTemplateColumns: "minmax(0, 1fr) 420px", gap: 20, alignItems: "stretch" }}>
          <section className="card" style={{ display: "flex", flexDirection: "column" }} aria-labelledby="checked-h"><h2 id="checked-h" style={{ padding: "16px 18px 12px" }}>What Gno.land checked first</h2><ol className="checks">{checks.map(([title, note]) => <li key={title}><CheckIcon /><div><b>{title}</b><p className="quiet">{note}</p></div></li>)}</ol></section>
          <section className="card pad stack" style={{ padding: "16px 18px" }} aria-labelledby="receipt-h">
            <h2 id="receipt-h">Receipt for order {order.id}</h2>
            <dl className="facts">
              <dt>{mine ? "Received" : "Released"}</dt><dd><b>{gnot(order.ugnot)} GNOT</b></dd>
              {mine && <><dt>Deposit returned</dt><dd>{gnot(mine.deposit)} GNOT</dd></>}
              <dt>{mine ? "You paid" : "Paid"}</dt><dd>{sats}</dd>
              <dt>Paid to</dt><dd className="mono">{order.btc_address}</dd>
              {height && <><dt>Bitcoin block</dt><dd>{num(height)}</dd></>}
              <dt>Transaction</dt><dd><Ext className="mono" href={`${explorerFor(network)}/tx/${order.filled_tx}`}>{short(order.filled_tx, 8)}</Ext></dd>
            </dl>
            {mine && <p className="quiet small" style={{ marginTop: "auto" }}>Can’t see it in Adena? Switch Adena to the network you bought on.</p>}
          </section>
        </div>
        <Offers title={mine ? "Have sats left?" : real ? "Have bitcoin to spend?" : "Have testnet bitcoin?"} more={!!mine} />
      </main>
    </>
  )
}
