import { PaymentHint } from "@/components/payment-hint"
import { CheckIcon, InfoIcon } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { useCallback, useEffect, useState } from "react"
import { BuyPanel } from "@/components/buy-panel"
import { copy, CopyIconButton } from "@/components/copy-button"
import { StatusBadge, Dot } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { useChain } from "@/hooks/use-chain"
import { usePending } from "@/hooks/use-pending"
import { useWallet } from "@/hooks/use-wallet"
import { claimProof, findPayment } from "@/lib/btc"
import { btcUnit, CONFIG, explorerFor, gnowebUrl, networkLabel } from "@/lib/config"
import { blocksToTime, btc, gnot, num, rate, short, shortAddress } from "@/lib/format"
import { qevalJSON, qevalUint } from "@/lib/gno"
import type { Order, Payment } from "@/lib/types"
import { cn } from "@/lib/utils"

export function OrderPage({ id }: { id: number }) {
  const { orders, loading, updatedAt } = useChain()
  const listed = orders.find((o) => o.id === id)
  const [fetched, setFetched] = useState<Order | null | undefined>(undefined)

  // OrdersJSON returns the newest 100; older orders are read one by one.
  useEffect(() => {
    if (listed || loading) return
    qevalJSON<Order | null>(CONFIG.swap, `OrderJSON(${id})`).then(setFetched).catch(() => setFetched(null))
  }, [id, listed, loading, updatedAt])

  const order = listed ?? fetched
  if (order === undefined) {
    return <div className="mx-auto flex max-w-[1120px] flex-col gap-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-80" /></div>
  }
  if (order === null) {
    return (
      <div className="mx-auto flex max-w-[640px] flex-col items-start gap-3 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">There is no order {id}</h1>
        <p className="text-muted-foreground">The swap realm has no order with that number.</p>
        <ButtonLink href="#/market" variant="outline">Back to market</ButtonLink>
      </div>
    )
  }
  if (order.status === "reserved") return <PayView order={order} />
  if (order.status === "filled") return <SettledView order={order} />
  return <OpenView order={order} />
}

function Breadcrumb({ id }: { id: number }) {
  return (
    <nav aria-label="Breadcrumb" className="text-[13px] text-muted-foreground">
      <a href="#/market" className="hover:text-foreground">Market</a> <span aria-hidden="true">/</span> Order <span className="font-mono">#{id}</span>
    </nav>
  )
}

function OpenView({ order }: { order: Order }) {
  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Breadcrumb id={order.id} />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Order {order.id}</h1>
          <StatusBadge status={order.status} />
        </div>
      </div>
      {order.status === "cancelled" ? (
        <p className="max-w-[60ch] text-muted-foreground">The seller cancelled this order and took their GNOT back.</p>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[1_1_360px] md:max-w-[440px]"><BuyPanel order={order} label="Order" className="flex-1" /></div>
          <OrderFacts order={order} />
        </div>
      )}
    </div>
  )
}

function OrderFacts({ order }: { order: Order }) {
  const { relay } = useChain()
  return (
    <dl className="grid min-w-0 flex-[1_1_300px] grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Selling</dt><dd className="tabular-nums">{gnot(order.ugnot)} GNOT at {num(rate(order.price_sats, order.ugnot))} sats each</dd>
      <dt className="text-muted-foreground">Price</dt><dd className="tabular-nums">{num(order.price_sats)} sats ({btc(order.price_sats)} {btcUnit(relay?.network)})</dd>
      <dt className="text-muted-foreground">Seller</dt><dd className="font-mono text-xs break-all">{order.seller}</dd>
      <dt className="text-muted-foreground">Pays to</dt><dd className="font-mono text-xs break-all">{order.btc_address}</dd>
      <dt className="text-muted-foreground">Network</dt><dd>Bitcoin {networkLabel(relay?.network)}</dd>
    </dl>
  )
}

type Step = { title: string; note: string; state: "done" | "now" | "next" }

function Stepper({ steps }: { steps: Step[] }) {
  return (
    <ol aria-label="Order progress" className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-2 gap-y-3">
      {steps.map((step) => (
        <li key={step.title} aria-current={step.state === "now" ? "step" : undefined} className="flex flex-col gap-2">
          <span className={cn("block h-1 rounded-full", step.state === "done" ? "bg-foreground" : step.state === "now" ? "bg-brand" : "bg-muted")} />
          <span className="flex flex-col">
            <span className={cn("font-medium", step.state === "next" && "text-muted-foreground")}>{step.title}</span>
            <span className="text-xs text-muted-foreground">{step.note}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Watches the order's address on mempool.space and asks the relay how much work sits on the payment. */
function usePayment(order: Order) {
  const { relay, updatedAt } = useChain()
  const [payment, setPayment] = useState<Payment | null>(null)
  const [checked, setChecked] = useState(false)
  const network = relay?.network ?? "bitcoin-testnet4"

  const check = useCallback(async () => {
    try {
      const found = await findPayment(network, order)
      if (found?.height && found.hash) {
        found.confirmations = await qevalUint(CONFIG.relay, `Confirmations(${found.height},"${found.hash}")`).catch(() => 0)
      }
      setPayment(found)
    } catch {
      // mempool.space unreachable: keep the last answer
    } finally {
      setChecked(true)
    }
  }, [network, order])

  useEffect(() => {
    check()
  }, [check, updatedAt])
  return { payment, checked, recheck: check }
}

function PayView({ order }: { order: Order }) {
  const { config, relay } = useChain()
  const { account, busy, call } = useWallet()
  const { payment, checked, recheck } = usePayment(order)
  const r = order.reservation!
  const need = config?.min_confirmations ?? 2
  const confs = payment?.height ? payment.confirmations ?? 0 : 0
  const mined = !!payment?.height
  const claimable = mined && confs >= need
  const expirable = r.expirable
  const windowLeft = r.blocks_left
  const usedInWindow = Math.min(r.used, r.window)
  const uri = `bitcoin:${order.btc_address}?amount=${btc(r.sats)}`
  const mineAsBuyer = account === r.buyer

  const steps: Step[] = [
    { title: "Reserved", note: `Block ${num(r.after)} · deposit held`, state: "done" },
    { title: "Pay in bitcoin", note: "Exact amount, any wallet", state: mined ? "done" : "now" },
    { title: `${need} confirmations`, note: "Counted by proof-of-work", state: claimable ? "done" : mined ? "now" : "next" },
    { title: "GNOT released", note: `To ${shortAddress(r.buyer)}`, state: claimable ? "now" : "next" },
  ]

  const [claim, claiming] = usePending(async () => {
    if (!payment?.height) return
    const proof = await claimProof(relay!.network, payment.txid)
    await call(`Claim order ${order.id}`, "Claim", [order.id, proof.raw, payment.height, proof.proof, proof.index])
  })
  const [checkAgain, checking] = usePending(recheck)

  const status = !checked
    ? { tone: "brand", text: "Looking for the payment…" }
    : !payment
      ? { tone: "brand", text: `Watching the address for ${num(r.sats)} sats. This page updates by itself.` }
      : !payment.height
        ? { tone: "brand", text: `Payment ${short(payment.txid, 6)} is in the mempool, not mined yet.` }
        : !claimable
          ? { tone: "brand", text: `Mined in block ${num(payment.height)}: ${confs} of ${need} confirmations, counted by work.` }
          : { tone: "good", text: `Confirmed. Claim releases the GNOT to the buyer; the relay bot also does it on its own.` }

  return (
    <div className="flex flex-col gap-6">
      <div className="relative left-1/2 -mt-8 w-screen -translate-x-1/2 border-b bg-card px-4 pt-6 pb-6 sm:px-6">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <Breadcrumb id={order.id} />
              <h1 className="text-[26px] leading-tight font-semibold tracking-tight">
                {mined ? `Confirming payment for order ${order.id}` : `Pay for order ${order.id}`}
              </h1>
            </div>
            <StatusBadge status="reserved" label={mined ? "Payment found" : mineAsBuyer || !account ? "Waiting for payment" : "Reserved by someone else"} className="h-7 px-3 text-[13px]" />
          </div>
          <Stepper steps={steps} />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-start gap-6">
        <section aria-labelledby="pay-h" className="flex min-w-0 flex-[999_1_540px] flex-col gap-4">
          <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center gap-6 p-6">
              <figure className="shrink-0 rounded-[10px] border bg-white p-3">
                <QRCodeSVG value={uri} size={152} title="QR code for the payment request" />
              </figure>
              <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
                <h2 id="pay-h" className="text-[13px] font-medium text-muted-foreground">Send exactly</h2>
                <div className="flex items-center gap-2">
                  <span className="text-[44px] leading-none font-semibold tracking-tight tabular-nums">
                    {num(r.sats)} <span className="text-lg font-medium tracking-normal text-muted-foreground">sats</span>
                  </span>
                  <CopyIconButton text={String(r.sats)} what="Amount" />
                </div>
                <span className="text-[13px] text-muted-foreground tabular-nums">
                  {btc(r.sats)} {btcUnit(relay?.network)}: the order’s {num(order.price_sats)} plus {num(r.sats - order.price_sats)} that mark it as yours
                </span>
              </div>
            </div>
            <Separator />
            <div className="flex flex-col gap-2 px-6 pt-5 pb-6">
              <Label htmlFor="addr" className="font-normal text-muted-foreground">To the seller’s Bitcoin address</Label>
              <div className="flex flex-wrap gap-2">
                <Input id="addr" readOnly value={order.btc_address} className="min-w-60 flex-1 bg-muted font-mono text-[13px]" />
                <Button variant="outline" onClick={() => copy(order.btc_address, "Address")}>Copy</Button>
                <ButtonLink href={uri}>Open in wallet</ButtonLink>
              </div>
            </div>
          </Card>
          <Alert className="border-transparent bg-muted">
            <InfoIcon />
            <AlertTitle>One transaction, the exact amount</AlertTitle>
            <AlertDescription>
              A different amount, or a payment mined more than about {r.window} blocks after you reserved, can’t release the GNOT, and the bitcoin would still reach the seller.
            </AlertDescription>
          </Alert>
        </section>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 md:max-w-[360px]">
          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="text-base">Payment window</CardTitle>
              <CardDescription>
                {windowLeft > 0 ? `About ${windowLeft} of ${r.window} blocks left · ${blocksToTime(windowLeft)}` : "The window has closed"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <ol aria-label="Blocks of work in the payment window" className="grid grid-cols-6 gap-1.5">
                {Array.from({ length: r.window }, (_, i) => i).map((i) => (
                  <li key={i} title={i < usedInWindow ? `Block ${i + 1} of work: mined` : `Block ${i + 1} of work: still to come`}
                    className={cn("grid h-[34px] place-items-center rounded-md font-mono text-[10px]",
                      i < usedInWindow ? "bg-foreground text-primary-foreground" : i === usedInWindow ? "border border-dashed border-brand text-brand-ink" : "border text-muted-foreground")}>
                    {i + 1}
                  </li>
                ))}
              </ol>
              <div className="flex justify-between gap-3 text-xs text-muted-foreground tabular-nums"><span>after block {num(r.after)}</span><span>counted by work: easy testnet blocks don’t count</span></div>
              {!mined && <PaymentHint network={relay?.network ?? "bitcoin-testnet4"} blocksLeft={windowLeft} />}
            </CardContent>
          </Card>

          <div className="flex items-start gap-2.5 rounded-xl border bg-card px-3.5 py-3 text-[13px]" aria-live="polite">
            <Dot className={cn("mt-1.5 size-2", status.tone === "good" ? "bg-good ring-4 ring-good-wash" : "bg-brand ring-4 ring-brand-wash")} />
            <span>{status.text}</span>
          </div>

          <div className="flex flex-col gap-2">
            {claimable && <Button disabled={!!busy} loading={claiming} onClick={claim}>Claim GNOT for the buyer</Button>}
            {expirable && !claimable && (
              <Button variant="outline" disabled={!!busy} loading={busy === `Expire order ${order.id}`} onClick={() => call(`Expire order ${order.id}`, "Expire", [order.id])}>Expire the reservation</Button>
            )}
            <Button variant="ghost" size="sm" loading={checking} onClick={checkAgain}>{checking ? "Checking…" : "Check again now"}</Button>
          </div>

          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 px-1 text-[13px] tabular-nums">
            <dt className="text-muted-foreground">You get</dt><dd className="text-right font-medium">{gnot(order.ugnot)} GNOT</dd>
            <dt className="text-muted-foreground">Deposit back</dt><dd className="text-right">{gnot(r.deposit_ugnot)} GNOT</dd>
            <dt className="text-muted-foreground">Released by</dt><dd className="text-right">Relay bot, or anyone</dd>
          </dl>
        </aside>
      </div>
    </div>
  )
}

function SettledView({ order }: { order: Order }) {
  const { relay, config } = useChain()
  const txUrl = `${explorerFor(relay?.network)}/tx/${order.filled_tx}`
  const checks = [
    ["The transaction is real", short(order.filled_tx, 6), "Parsed from raw bytes in Gno; its txid recomputed from them."],
    ["It paid the seller exactly", `${num(order.price_sats)}+ sats`, "One output to the order’s address, the amount unique to the reservation."],
    ["It is inside a Bitcoin block", "Merkle proof", "The proof links it to a header the relay had already verified."],
    ["That block is buried in work", `${config?.min_confirmations ?? 2} confirmations`, "Counted by proof-of-work on top of it, so free test blocks don’t count."],
  ]
  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex max-w-[620px] flex-col gap-2.5">
          <Breadcrumb id={order.id} />
          <StatusBadge status="filled" label="Settled" className="h-7 px-3 text-[13px]" />
          <h1 className="text-4xl leading-tight font-semibold tracking-tight">{gnot(order.ugnot)} GNOT released</h1>
          <p className="text-[15px] text-muted-foreground">
            The swap realm proved the Bitcoin payment by itself and released order {order.id} to its buyer. Nobody had to approve it.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="#/market">Back to market</ButtonLink>
          <ButtonLink href={txUrl} target="_blank" rel="noopener noreferrer" variant="outline">View the Bitcoin transaction</ButtonLink>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <section aria-labelledby="proof-h" className="flex min-w-0 flex-[999_1_520px] flex-col gap-3">
          <h2 id="proof-h" className="text-[15px] font-semibold">How the realm proved it</h2>
          <ol className="flex flex-col">
            {checks.map(([title, value, note], i) => (
              <li key={title} className="flex gap-3.5">
                <span className="flex w-7 shrink-0 flex-col items-center">
                  <span className="grid size-7 place-items-center rounded-full bg-good-wash text-good"><CheckIcon className="size-3.5" strokeWidth={3} /></span>
                  {i < checks.length - 1 && <span className="my-1 w-px flex-1 bg-border" />}
                </span>
                <Card className="mb-3 flex-1 gap-1 px-4 py-3 shadow-none">
                  <span className="flex flex-wrap justify-between gap-x-3 gap-y-1"><span className="font-medium">{title}</span><span className="font-mono text-xs text-muted-foreground">{value}</span></span>
                  <span className="text-[13px] text-muted-foreground">{note}</span>
                </Card>
              </li>
            ))}
          </ol>
        </section>
        <div className="flex min-w-0 flex-[1_1_320px] md:max-w-[400px]">
          <Card className="flex-1 gap-0 py-0">
            <CardHeader className="border-b py-4"><CardTitle className="text-base">Receipt</CardTitle></CardHeader>
            <CardContent className="py-2">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] text-[13px] tabular-nums">
                {[
                  ["Order", `#${order.id}`],
                  ["Released", `${gnot(order.ugnot)} GNOT + deposit`],
                  ["Price", `${num(order.price_sats)} sats`],
                  ["Paid to", order.btc_address],
                  ["Transaction", order.filled_tx],
                ].map(([k, v], i, rows) => (
                  <div key={k} className="contents">
                    <dt className={cn("py-2.5 pr-4 text-muted-foreground", i < rows.length - 1 && "border-b")}>{k}</dt>
                    <dd className={cn("py-2.5 text-right break-all", i < rows.length - 1 && "border-b", (k === "Paid to" || k === "Transaction") && "font-mono text-xs")}>{v}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
      <a href={gnowebUrl(CONFIG.swap)} target="_blank" rel="noopener noreferrer" className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">
        See the swap realm on gnoweb
      </a>
    </div>
  )
}
