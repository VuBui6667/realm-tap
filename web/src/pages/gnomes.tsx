import { ExternalLinkIcon, InfoIcon, SparklesIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useChain } from "@/hooks/use-chain"
import { go } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { num, short, shortAddress } from "@/lib/format"
import { qevalJSON, qevalString } from "@/lib/gno"
import type { Gnome, GnomesConfig, Invoice } from "@/lib/types"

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

  const mint = async () => {
    const who = account ?? (await connect())
    if (!who) return
    const existing = await myOpenInvoice(who)
    if (existing) return go(`/pay/${existing}`)
    if (!(await call("Mint a Sats Gnome", "Mint", [], 0, CONFIG.gnomes))) return
    const id = await myOpenInvoice(who)
    if (id) go(`/pay/${id}`)
  }

  const soldOut = !!config && config.minted + config.waiting >= config.max_supply

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex max-w-[720px] flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Sats Gnomes</h1>
            {config && <Badge variant="outline" className="tabular-nums">{num(config.minted)} of {num(config.max_supply)} minted</Badge>}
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
          {pending ? (
            <ButtonLink href={`#/pay/${pending}`}>Pay for your gnome</ButtonLink>
          ) : (
            <Button onClick={mint} disabled={!!busy || !config || soldOut}>
              <SparklesIcon />
              {soldOut ? "Sold out" : config ? `Mint one for ${num(config.price_sats)} sats` : "Mint"}
            </Button>
          )}
        </div>
      </div>

      {error && !config && (
        <Alert variant="destructive"><InfoIcon /><AlertDescription>Can’t read the gnomes realm: {error}</AlertDescription></Alert>
      )}

      <ol className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-3">
        {[
          ["Mint", "You get a btcpay invoice for the exact amount."],
          ["Pay in bitcoin", "From any wallet, within about 12 blocks."],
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
                <Card className="gap-0 overflow-hidden py-0">
                  <img src={svgSrc(g.svg)} alt={`Sats Gnome #${g.id}`} className="aspect-square w-full" />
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
