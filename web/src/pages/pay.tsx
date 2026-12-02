import { CheckIcon, ExternalLinkIcon, InfoIcon, TriangleAlertIcon } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { useCallback, useEffect, useState } from "react"
import { copy, CopyIconButton } from "@/components/copy-button"
import { PaymentHint } from "@/components/payment-hint"
import { Dot, StatusBadge } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { useChain } from "@/hooks/use-chain"
import { usePending } from "@/hooks/use-pending"
import { useWallet } from "@/hooks/use-wallet"
import { claimProof, findPaidTx } from "@/lib/btc"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { btc, num, short, shortAddress } from "@/lib/format"
import { qevalJSON, qevalUint } from "@/lib/gno"
import type { Invoice, Payment } from "@/lib/types"
import { cn } from "@/lib/utils"

/** A shared checkout page for any btcpay invoice: integrators link to #/pay/<id>. */
export function PayPage({ id }: { id: number }) {
  const { relay, updatedAt } = useChain()
  const { busy, call } = useWallet()
  const [invoice, setInvoice] = useState<Invoice | null | undefined>(undefined)
  const [payment, setPayment] = useState<Payment | null>(null)
  const [checked, setChecked] = useState(false)
  const network = relay?.network ?? "bitcoin-testnet4"

  const load = useCallback(async () => {
    try {
      const inv = await qevalJSON<Invoice | null>(CONFIG.btcpay, `InvoiceJSON(${id})`)
      setInvoice(inv)
      if (inv && inv.status === "open") {
        const found = await findPaidTx(network, inv.address, inv.sats, inv.after, inv.deadline).catch(() => null)
        if (found?.height && found.hash) {
          found.confirmations = await qevalUint(CONFIG.relay, `Confirmations(${found.height},"${found.hash}")`).catch(() => 0)
        }
        setPayment(found)
      }
    } catch {
      setInvoice((v) => (v === undefined ? null : v))
    } finally {
      setChecked(true)
    }
  }, [id, network])

  useEffect(() => {
    load()
  }, [load, updatedAt])

  const [checkAgain, checking] = usePending(load)
  const [settle, settling] = usePending(async () => {
    if (!invoice || !payment?.height) return
    const proof = await claimProof(network, payment.txid)
    const ok = await call(`Settle invoice ${invoice.id}`, "Pay", [invoice.id, proof.raw, payment.height, proof.proof, proof.index], 0, CONFIG.btcpay)
    if (ok) await load()
  })

  if (invoice === undefined) {
    return <div className="mx-auto flex max-w-[960px] flex-col gap-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-80" /></div>
  }
  if (invoice === null) {
    return (
      <div className="mx-auto flex max-w-[640px] flex-col items-start gap-3 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">There is no invoice {id}</h1>
        <p className="text-muted-foreground">btcpay has no invoice with that number. Check the link you were given.</p>
      </div>
    )
  }

  const uri = `bitcoin:${invoice.address}?amount=${btc(invoice.sats)}`
  // btcpay marks an invoice expired lazily; once its window has run out with no payment seen, treat it as expired here.
  const closed = invoice.status === "open" && checked && !payment && invoice.blocks_left <= 0
  const state = invoice.status === "paid" ? "paid" : invoice.status === "expired" || closed ? "expired" : "open"
  const ready = !!payment?.height && (payment.confirmations ?? 0) >= invoice.confirmations
  const merchant = invoice.merchant_pkg
    ? <a href={gnowebUrl(invoice.merchant_pkg)} target="_blank" rel="noopener noreferrer" className="font-mono break-all underline-offset-4 hover:underline">{invoice.merchant_pkg.replace(/^gno\.land/, "")}</a>
    : <span className="font-mono">{shortAddress(invoice.merchant)}</span>

  const status = !checked
    ? "Looking for the payment…"
    : !payment
      ? `Waiting for ${num(invoice.sats)} sats to ${shortAddress(invoice.address)}.`
      : !payment.height
        ? `Payment ${short(payment.txid, 6)} is in the mempool, not mined yet.`
        : ready
          ? "Confirmed. Settle it now, or the relay bot will within a few minutes."
          : `Mined in block ${num(payment.height)}: ${payment.confirmations ?? 0} of ${invoice.confirmations} confirmation(s), counted by work.`

  return (
    <div className="mx-auto flex max-w-[960px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[13px] text-muted-foreground">Bitcoin payment · invoice <span className="font-mono">#{invoice.id}</span></span>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{invoice.memo || "Pay in bitcoin"}</h1>
          <span className="text-[13px] text-muted-foreground">Requested by {merchant}</span>
        </div>
        <StatusBadge
          status={state === "paid" ? "filled" : state === "open" ? "reserved" : "cancelled"}
          label={state === "paid" ? "Paid" : state === "open" ? (payment?.height ? "Payment found" : "Waiting for payment") : "Expired"}
          className="h-7 px-3 text-[13px]"
        />
      </div>

      {state === "paid" ? (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg"><CheckIcon className="size-5 text-good" />Paid in bitcoin</CardTitle>
            <CardDescription>btcpay proved this payment against Bitcoin headers verified on Gno. The merchant’s realm can now act on it.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-sm tabular-nums">
              <dt className="text-muted-foreground">Amount</dt><dd>{num(invoice.sats)} sats</dd>
              <dt className="text-muted-foreground">Mined in</dt><dd>block {num(invoice.paid_height)}</dd>
              <dt className="text-muted-foreground">Transaction</dt>
              <dd className="font-mono text-xs break-all"><a href={`${explorerFor(network)}/tx/${invoice.paid_tx}`} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{invoice.paid_tx}</a></dd>
            </dl>
          </CardContent>
        </Card>
      ) : state === "expired" ? (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>This invoice expired. Don’t pay it.</AlertTitle>
          <AlertDescription>Its payment window closed with no payment, so a payment now would not count. Ask the merchant for a new invoice.</AlertDescription>
        </Alert>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <Card className="min-w-0 flex-[999_1_480px] gap-0 py-0">
            <div className="flex flex-wrap items-center gap-6 p-6">
              <figure className="shrink-0 rounded-[10px] border bg-white p-3"><QRCodeSVG value={uri} size={152} title="QR code for the payment" /></figure>
              <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
                <span className="text-[13px] text-muted-foreground">Send exactly</span>
                <span className="flex items-center gap-2 text-[44px] leading-none font-semibold tracking-tight tabular-nums">
                  {num(invoice.sats)} <span className="text-lg font-medium tracking-normal text-muted-foreground">sats</span>
                  <CopyIconButton text={String(invoice.sats)} what="Amount" />
                </span>
                {invoice.sats !== invoice.asked_sats && (
                  <span className="text-[13px] text-muted-foreground">{num(invoice.asked_sats)} asked, plus {invoice.sats - invoice.asked_sats} that make this payment yours alone</span>
                )}
              </div>
            </div>
            <Separator />
            <div className="flex flex-col gap-2 px-6 pt-5 pb-6">
              <span id="pay-addr-label" className="text-sm text-muted-foreground">To this Bitcoin address</span>
              <div className="flex flex-wrap gap-2">
                <code aria-labelledby="pay-addr-label" className="min-w-60 flex-1 rounded-md border bg-muted px-3 py-2 font-mono text-[13px] leading-5 break-all select-all">{invoice.address}</code>
                <Button variant="outline" onClick={() => copy(invoice.address, "Address")}>Copy</Button>
                <ButtonLink href={uri}>Open in wallet</ButtonLink>
              </div>
            </div>
          </Card>
          <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4 md:max-w-[320px]">
            <Card className="gap-3">
              <CardHeader><CardTitle className="text-base">Payment status</CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-3 text-[13px]" aria-live="polite">
                <div className="flex items-start gap-2.5">
                  <Dot className={cn("mt-1.5 size-2", ready ? "bg-good" : "bg-brand")} />
                  <span>{status}</span>
                </div>
                {checked && !payment && <PaymentHint network={network} blocksLeft={invoice.blocks_left} />}
              </CardContent>
              <CardFooter className="flex-col items-stretch gap-2">
                {ready && <Button disabled={!!busy} loading={settling} onClick={settle}>Settle the invoice</Button>}
                <Button variant="ghost" size="sm" loading={checking} onClick={checkAgain}>{checking ? "Checking…" : "Check again now"}</Button>
              </CardFooter>
            </Card>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 px-1 text-[13px] tabular-nums">
              <dt className="text-muted-foreground">Blocks left to pay</dt><dd className="text-right">about {num(invoice.blocks_left)}</dd>
              <dt className="text-muted-foreground">Confirmations</dt><dd className="text-right">{invoice.confirmations}, counted by work</dd>
              <dt className="text-muted-foreground">One transaction</dt><dd className="text-right">exact amount</dd>
            </dl>
          </aside>
        </div>
      )}

      {invoice.merchant_pkg === CONFIG.gnomes && (
        <Alert className="border-transparent bg-muted">
          <InfoIcon />
          <AlertTitle>This pays for a Sats Gnome</AlertTitle>
          <AlertDescription>
            Once the payment confirms, the relay bot mints the gnome to the account that asked for it. Its look comes from your Bitcoin transaction.{" "}
            <a href="#/gnomes" className="font-medium underline underline-offset-4">See the gnomes</a>
          </AlertDescription>
        </Alert>
      )}

      <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
        Checkout by btcpay, part of Realm Tap: no bridge, no custodian.
        <a href={gnowebUrl(CONFIG.btcpay) + ":" + invoice.id} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground">
          This invoice on gnoweb <ExternalLinkIcon className="size-3" />
        </a>
      </p>
    </div>
  )
}
