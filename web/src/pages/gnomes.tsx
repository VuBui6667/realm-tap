import { EyeIcon, ExternalLinkIcon, HandCoinsIcon, InfoIcon, Move3dIcon, SparklesIcon } from "lucide-react"
import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useChain } from "@/hooks/use-chain"
import { go } from "@/hooks/use-route"
import { usePending } from "@/hooks/use-pending"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { num, short, shortAddress } from "@/lib/format"
import { qevalJSON, qevalString } from "@/lib/gno"
import { gnomeTraits, sampleTraits, type GnomeTraits } from "@/lib/gnome-traits"
import type { Gnome, GnomesConfig, Invoice } from "@/lib/types"
import { mySponsored, startSponsoredMint } from "@/lib/sponsor"
import { cn } from "@/lib/utils"
import { toast } from "sonner"

// three.js loads only on this page.
const Gnome3D = lazy(() => import("@/components/gnome-3d"))

/** 3D snapshots of the gallery, rendered one by one with a single offscreen renderer. */
function useSnapshots(gnomes: Gnome[]) {
  const [shots, setShots] = useState<Record<string, string>>({})
  useEffect(() => {
    let live = true
    ;(async () => {
      const { snapshot } = await import("@/lib/gnome-scene")
      for (const g of gnomes) {
        if (!live) return
        const t = await gnomeTraits(g.paid_tx, g.id)
        const url = snapshot(t, 360)
        if (live) setShots((s) => (s[g.id] ? s : { ...s, [g.id]: url }))
        await new Promise((r) => setTimeout(r, 0)) // let the page breathe between renders
      }
    })()
    return () => {
      live = false
    }
  }, [gnomes])
  return shots
}

function useGnomes() {
  const { updatedAt } = useChain()
  const [config, setConfig] = useState<GnomesConfig | null>(null)
  const [gnomes, setGnomes] = useState<Gnome[]>([])
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const [c, g] = await Promise.all([
        qevalJSON<GnomesConfig>(CONFIG.gnomes, "ConfigJSON()"),
        qevalJSON<Gnome[]>(CONFIG.gnomes, "GnomesJSON(48)"),
      ])
      setConfig(c)
      setGnomes(g)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load, updatedAt])
  return { config, gnomes, error }
}

/** The newest open gnome invoice this account is paying for, if any. */
async function myOpenInvoice(account: string): Promise<number | null> {
  const open = await qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("open", 30)')
  for (const inv of open.filter((i) => i.merchant_pkg === CONFIG.gnomes)) {
    const buyer = await qevalString(CONFIG.gnomes, `OrderOf(${inv.id}).Buyer.String()`).catch(() => "")
    if (buyer === account) return inv.id
  }
  return null
}

const svgSrc = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`

export function GnomesPage() {
  const { config, gnomes, error } = useGnomes()
  const { relay } = useChain()
  const { account, busy, call, connect } = useWallet()
  const [pending, setPending] = useState<number | null>(null)
  const network = relay?.network ?? "bitcoin-testnet4"

  useEffect(() => {
    if (account) myOpenInvoice(account).then(setPending, () => setPending(null))
  }, [account, config?.waiting])

  const [mint, minting] = usePending(async () => {
    const who = account ?? (await connect())
    if (!who) return
    const existing = await myOpenInvoice(who)
    if (existing) return go(`/pay/${existing}`)
    if (!(await call("Mint a Sats Gnome", "Mint", [], 0, CONFIG.gnomes))) return
    const id = await myOpenInvoice(who)
    if (id) go(`/pay/${id}`)
  })

  const [sponsored] = useState(mySponsored)
  const [sponsor, sponsoring] = usePending(async () => {
    try {
      go(`/gnomes/watch/${await startSponsoredMint()}`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  })

  const soldOut = !!config && config.minted + config.waiting >= config.max_supply
  const shots = useSnapshots(gnomes)
  const [selected, setSelected] = useState<string | null>(null)
  const [shown, setShown] = useState<GnomeTraits | null>(null)
  const focus = gnomes.find((g) => g.id === selected) ?? gnomes[0]
  const loaded = !!config || !!error
  useEffect(() => {
    // Wait for the realm: a sample gnome drawn first would swap into gnome #1 a moment later.
    if (!loaded) return
    if (focus) gnomeTraits(focus.paid_tx, focus.id).then(setShown)
    else sampleTraits("a gnome yet to be paid for").then(setShown)
  }, [loaded, focus?.id, focus?.paid_tx])

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex max-w-[720px] flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Sats Gnomes</h1>
            {config ? <Badge variant="outline" className="tabular-nums">{num(config.minted)} of {num(config.max_supply)} minted</Badge> : !error && <Skeleton className="h-[22px] w-28 rounded-full" />}
          </div>
          <p className="text-muted-foreground">
            Collectible gnomes on Gno.land, paid for in bitcoin from any wallet. Each is a GRC-721 token, and its look is drawn from the Bitcoin
            transaction that paid for it. An example of building on btcpay: the realm never parses a Bitcoin transaction.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={gnowebUrl(CONFIG.gnomes)} target="_blank" rel="noopener noreferrer" variant="outline">
            The realm on gnoweb <ExternalLinkIcon />
          </ButtonLink>
          {sponsored ? (
            <ButtonLink href={`#/gnomes/watch/${sponsored}`} variant="outline"><EyeIcon />Watch your sponsored gnome</ButtonLink>
          ) : (
            <Button variant="outline" onClick={sponsor} loading={sponsoring} disabled={!config || soldOut} title="We pay the test sats; you watch the payment get proven">
              {!sponsoring && <HandCoinsIcon />}
              {sponsoring ? "Paying the test sats…" : "No wallet? We pay the test sats"}
            </Button>
          )}
          {pending ? (
            <ButtonLink href={`#/pay/${pending}`}>Pay for your gnome</ButtonLink>
          ) : (
            <Button onClick={mint} disabled={!!busy || !config || soldOut} loading={minting || (!config && !error)}>
              {!minting && config && <SparklesIcon />}
              {soldOut ? "Sold out" : minting ? (busy ? "Waiting for Adena…" : "Opening your invoice…") : config ? `Mint one for ${num(config.price_sats)} sats` : "Loading…"}
            </Button>
          )}
        </div>
      </div>

      {error && !config && (
        <Alert variant="destructive"><InfoIcon /><AlertDescription>Can’t read the gnomes realm: {error}</AlertDescription></Alert>
      )}

      <section aria-label="Gnome in 3D" className="flex flex-wrap items-center gap-6">
        <div className="relative aspect-square w-full max-w-[380px] overflow-hidden rounded-2xl border bg-muted">
          {shown ? (
            <Suspense fallback={<Skeleton className="absolute inset-0" />}>
              <Gnome3D traits={shown} className="absolute inset-0" />
            </Suspense>
          ) : (
            <Skeleton className="absolute inset-0" />
          )}
        </div>
        <div className="flex min-w-[240px] flex-1 flex-col gap-2">
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><Move3dIcon className="size-4" aria-hidden="true" />Drag to turn it</span>
          {!config && !error ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading the gnomes">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-full max-w-[520px]" />
              <Skeleton className="h-4 w-4/5 max-w-[420px]" />
              <Skeleton className="h-8 w-28" />
            </div>
          ) : focus ? (
            <>
              <span className="text-xl font-semibold tracking-tight">Sats Gnome #{focus.id}</span>
              <span className="text-[13px] text-muted-foreground">
                Owned by <span className="font-mono">{account === focus.owner ? "you" : shortAddress(focus.owner)}</span>. Its hat, coat, beard, sky and what it carries all come from
                Bitcoin transaction{" "}
                <a href={`${explorerFor(network)}/tx/${focus.paid_tx}`} target="_blank" rel="noopener noreferrer" className="font-mono underline underline-offset-4">{short(focus.paid_tx, 6)}</a>.
                The same gnome is drawn on chain as an SVG.
              </span>
              <ButtonLink href={`${gnowebUrl(CONFIG.gnomes)}:${focus.id}`} target="_blank" rel="noopener noreferrer" variant="outline" size="sm" className="self-start">
                On gnoweb <ExternalLinkIcon />
              </ButtonLink>
            </>
          ) : (
            <>
              <span className="text-xl font-semibold tracking-tight">Your gnome could look like this</span>
              <span className="text-[13px] text-muted-foreground">Every trait comes from the Bitcoin transaction that pays for it, so nobody knows what a gnome looks like until it’s paid.</span>
            </>
          )}
        </div>
      </section>

      <ol className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-3">
        {[
          ["Mint", "You get a btcpay invoice for the exact amount."],
          ["Pay in bitcoin", "From any testnet4 wallet within about 12 blocks, or let us pay the test sats."],
          ["Get your gnome", "Once it confirms, the relay bot mints it to you."],
        ].map(([title, text], i) => (
          <li key={title} className="flex items-start gap-2.5 rounded-xl border p-3.5">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-semibold" aria-hidden="true">{i + 1}</span>
            <span className="flex flex-col"><span className="font-medium">{title}</span><span className="text-muted-foreground">{text}</span></span>
          </li>
        ))}
      </ol>

      <section aria-labelledby="gallery-h" className="flex flex-col gap-3">
        <h2 id="gallery-h" className="text-[15px] font-semibold">The gnomes</h2>
        {!config ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-square" />)}</div>
        ) : gnomes.length === 0 ? (
          <Card className="items-center gap-2 py-12 text-center">
            <span className="font-semibold">No gnomes yet</span>
            <span className="max-w-[44ch] px-6 text-muted-foreground">Mint the first one. Its look will come from your Bitcoin transaction.</span>
          </Card>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {gnomes.map((g) => (
              <li key={g.id}>
                <Card className={cn("gap-0 overflow-hidden py-0 transition-shadow", focus?.id === g.id && "ring-2 ring-brand")}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(g.id)
                      window.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    aria-label={`Show Sats Gnome #${g.id} in 3D`}
                    className="block"
                  >
                    <img src={shots[g.id] ?? svgSrc(g.svg)} alt={`Sats Gnome #${g.id}`} className="aspect-square w-full" />
                  </button>
                  <div className="flex flex-col gap-0.5 px-3 py-2.5 text-[13px]">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold">#{g.id}</span>
                      <span className="font-mono text-xs text-muted-foreground" title={g.owner}>{account === g.owner ? "yours" : shortAddress(g.owner)}</span>
                    </span>
                    <a href={`${explorerFor(network)}/tx/${g.paid_tx}`} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs text-muted-foreground underline-offset-4 hover:underline">
                      paid by {short(g.paid_tx, 6)}
                    </a>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
