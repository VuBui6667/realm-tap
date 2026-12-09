import { CheckIcon, ExternalLinkIcon, InfoIcon, LoaderCircleIcon } from "lucide-react"
import { lazy, Suspense, useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { ago, num, short, shortAddress } from "@/lib/format"
import { gnomeTraits, type GnomeTraits } from "@/lib/gnome-traits"
import { sponsoredStatus, type SponsoredMint } from "@/lib/sponsor"
import { cn } from "@/lib/utils"

const Gnome3D = lazy(() => import("@/components/gnome-3d"))
const EXPLORER = explorerFor("bitcoin-testnet4")

type State = "done" | "now" | "next"
type Step = { title: string; state: State; body: React.ReactNode }

function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol aria-label="Progress" className="flex flex-col">
      {steps.map((s, i) => (
        <li key={s.title} aria-current={s.state === "now" ? "step" : undefined} className="relative flex gap-4 pb-6 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden="true" className={cn("absolute top-8 bottom-0 left-[13px] w-0.5", s.state === "done" ? "bg-foreground" : "bg-muted")} />}
          <span
            className={cn(
              "z-10 grid size-7 shrink-0 place-items-center rounded-full border-2",
              s.state === "done" && "border-foreground bg-foreground text-background",
              s.state === "now" && "border-brand bg-brand-wash text-brand-ink",
              s.state === "next" && "border-muted bg-background text-muted-foreground",
            )}
          >
            {s.state === "done" ? <CheckIcon className="size-3.5" strokeWidth={3} /> : s.state === "now" ? <LoaderCircleIcon className="size-3.5 animate-spin motion-reduce:animate-none" /> : <span className="text-xs font-semibold">{i + 1}</span>}
          </span>
          <div className="flex min-w-0 flex-col gap-1 pt-0.5">
            <span className={cn("font-medium", s.state === "next" && "text-muted-foreground")}>{s.title}</span>
            {s.state !== "next" && <div className="text-[13px] text-muted-foreground [&_a]:font-mono [&_a]:underline [&_a]:underline-offset-4">{s.body}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

const link = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>
)

/** testnet4 miners may stamp a block up to two hours ahead of the clock; say so rather than "stamped 10:26 PM". */
function minedWhen(time: number | null) {
  if (!time) return ""
  if (time - Date.now() / 1000 > 90) return "Its header carries a time ahead of the clock, which testnet4 miners are allowed to do."
  return `Mined ${ago(time)}.`
}

/** Follows a gnome the sponsor paid for, from the Gno call to the mint. */
export function SponsoredPage({ id }: { id: number }) {
  const [m, setM] = useState<SponsoredMint | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [traits, setTraits] = useState<GnomeTraits | null>(null)

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        // A read that hangs must not stop the page from updating: give each round 20 s.
        const s = await Promise.race([
          sponsoredStatus(id),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The chain is slow to answer; trying again.")), 20_000)),
        ])
        if (!live) return
        setM(s)
        setError(null)
        // Nothing left to watch once it's minted (and sent, if it goes to the visitor) or expired.
        if ((s.gnome && (!s.to || s.sentTx)) || s.invoiceStatus === "expired") return
      } catch (e) {
        if (live) setError((e as Error).message)
      }
      if (live) timer = setTimeout(tick, 15_000)
    }
    tick()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [id])

  useEffect(() => {
    if (m?.gnome && m.txid) gnomeTraits(m.txid, m.gnome).then(setTraits)
  }, [m?.gnome, m?.txid])

  const height = m?.bitcoin?.height ?? null
  const relayed = !!height && (m?.relayTip ?? 0) >= height
  const paid = m?.invoiceStatus === "paid" || !!m?.gnome
  const steps: Step[] = m
    ? [
        {
          title: "Gnome ordered on Gno.land",
          state: "done",
          body: <>A sponsor account called <code>btcgnomes.Mint</code> (transaction <code>{short(m.gnoTx, 6)}</code>) and got btcpay invoice #{m.invoice}: pay exactly {num(m.sats)} sats to {link(`${EXPLORER}/address/${m.address}`, short(m.address, 6))}.</>,
        },
        {
          title: m.txid ? "Bitcoin payment sent" : "Sending the Bitcoin payment",
          state: m.txid ? "done" : "now",
          body: m.txid ? <>The sponsor paid {num(m.sats)} sats on testnet4 in {link(`${EXPLORER}/tx/${m.txid}`, short(m.txid, 6))}, {ago(Date.parse(m.createdAt) / 1000)}. An ordinary payment: nothing on Gno.land has seen it yet.</> : <>Retrying the payment{m.payError ? ` (last try: ${m.payError})` : ""}.</>,
        },
        {
          title: height ? `Mined in Bitcoin block ${num(height)}` : "Waiting for a Bitcoin block",
          state: height ? "done" : m.txid ? "now" : "next",
          body: height ? <>{minedWhen(m.bitcoin?.time ?? null)} {link(`${EXPLORER}/block/${height}`, "See the block")}</> : <>Testnet4 blocks come every 10 to 20 minutes, sometimes longer. This page updates by itself, so you can leave and come back to this link.</>,
        },
        {
          title: "The relay checked that block’s header",
          state: relayed ? "done" : height ? "now" : "next",
          body: relayed ? <>The relay realm accepted the header after checking its proof-of-work and difficulty itself. Its tip is now {num(m.relayTip ?? 0)}. {link(gnowebUrl(CONFIG.relay), "The relay on gnoweb")}</> : <>The relay bot sends new headers every 2 minutes. Relay tip: {num(m.relayTip ?? 0)}.</>,
        },
        {
          title: "btcpay proved the payment",
          state: paid ? "done" : relayed ? "now" : "next",
          body: paid ? <>btcpay recomputed the txid, walked its Merkle proof to the relayed header and checked the exact amount to the exact address. Invoice #{m.invoice} is paid. {link(`${CONFIG.gnoweb}/${CONFIG.btcpay.replace(/^gno\.land\//, "")}:${m.invoice}`, "The invoice on gnoweb")}</> : <>Anyone can submit the proof; the relay bot does on its next pass.</>,
        },
        {
          title: m.gnome ? `Sats Gnome #${m.gnome} minted` : "Gnome minted",
          state: m.gnome ? "done" : paid ? "now" : "next",
          body: m.gnome ? <>A GRC-721 token, minted to the sponsor account {shortAddress(m.buyer)}, drawn from transaction {short(m.txid ?? "", 6)}. {link(`${gnowebUrl(CONFIG.gnomes)}:${m.gnome}`, "On gnoweb")}</> : <>btcgnomes mints once btcpay says the invoice is paid.</>,
        },
        ...(m.to
          ? [
              {
                title: m.sentTx ? "Sent to your wallet" : "Sending it to your wallet",
                state: m.sentTx ? "done" : m.gnome ? "now" : "next",
                body: m.sentTx ? (
                  <>The sponsor account called <code>btcgnomes.TransferFrom</code>{m.sentTx !== "already-sent" && <> (transaction <code>{short(m.sentTx, 6)}</code>)</>}: Sats Gnome #{m.gnome} now belongs to {shortAddress(m.to)}.</>
                ) : (
                  <>Once minted, the sponsor account transfers it to {shortAddress(m.to)}.{m.sendError ? ` Retrying (last try: ${m.sendError}).` : ""}</>
                ),
              } satisfies Step,
            ]
          : []),
      ]
    : []

  return (
    <div className="flex flex-col gap-8">
      <div className="flex max-w-[720px] flex-col gap-2">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Watch a gnome get minted</h1>
        <p className="text-muted-foreground">
          We paid the test sats for this one, so you can watch a real Bitcoin payment get proven on Gno.land with no wallet. Nothing here is taken on trust: the relay checks the block, btcpay checks the payment.
        </p>
      </div>

      {error && !m && (
        <Alert variant="destructive"><InfoIcon /><AlertDescription>{error}</AlertDescription></Alert>
      )}
      {m?.invoiceStatus === "expired" && !m.gnome && (
        <Alert><InfoIcon /><AlertDescription>The payment window closed before the payment was proven, so this invoice expired. Testnet4 sometimes stalls; try another from the gnomes page tomorrow.</AlertDescription></Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="p-6">{m ? <Timeline steps={steps} /> : !error && <div className="flex flex-col gap-4" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>}</Card>
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl border bg-muted">
          {traits ? (
            <Suspense fallback={<Skeleton className="absolute inset-0" />}>
              <Gnome3D traits={traits} className="absolute inset-0" />
            </Suspense>
          ) : (
            <div className="absolute inset-0 grid place-items-center p-8 text-center text-[13px] text-muted-foreground">Its look comes from the paying transaction, so it appears once it’s minted.</div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <ButtonLink href="#/gnomes" variant="outline">All the gnomes</ButtonLink>
        <ButtonLink href="#/replay" variant="outline">How the proof works</ButtonLink>
        {m?.txid && <ButtonLink href={`${EXPLORER}/tx/${m.txid}`} target="_blank" rel="noopener noreferrer" variant="outline">The payment on mempool.space <ExternalLinkIcon /></ButtonLink>}
      </div>
    </div>
  )
}
