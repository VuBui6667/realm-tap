import { useCallback, useEffect, useState } from "react"
import { FreeGnomeButton } from "@/components/free-gnome-button"
import { GnomeImage, LiveGnome, useTraits } from "@/components/gnome-image"
import { Action, Ext, Lines, Pager, usePages } from "@/components/kit"
import { BackToTestnet } from "@/components/which-bitcoin"
import { gnomeBuyer, useActivity } from "@/hooks/use-activity"
import { useChain } from "@/hooks/use-chain"
import { usePending } from "@/hooks/use-pending"
import { go } from "@/hooks/use-route"
import { useRealms, useRelay } from "@/hooks/use-realms"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, explorerFor, type Realms } from "@/lib/config"
import { num } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import { sampleTraits, traitWords, type GnomeTraits } from "@/lib/gnome-traits"
import { relayFresh } from "@/lib/relay"
import type { Gnome, GnomesConfig, Invoice } from "@/lib/types"
import { cn } from "@/lib/utils"

function useGnomes() {
  const { updatedAt } = useChain()
  const { gnomes: pkg } = useRealms()
  const [config, setConfig] = useState<GnomesConfig | null>(null)
  const [gnomes, setGnomes] = useState<Gnome[]>([])
  const [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    try {
      const [c, g] = await Promise.all([qevalJSON<GnomesConfig>(pkg, "ConfigJSON()"), qevalJSON<Gnome[]>(pkg, "GnomesJSON(210)")])
      setConfig(c)
      setGnomes(g.sort((a, b) => Number(b.id) - Number(a.id))) // the realm sorts ids as text, which puts 10 after 2
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [pkg])
  useEffect(() => {
    load()
  }, [load, updatedAt])
  return { config, gnomes, failed }
}

/** The newest open gnome invoice this account is paying for, if any. */
async function myOpenInvoice(realms: Realms, account: string): Promise<number | null> {
  const open = await qevalJSON<Invoice[]>(realms.btcpay, 'InvoicesJSON("open", 30)')
  for (const inv of open.filter((i) => i.merchant_pkg === realms.gnomes)) if ((await gnomeBuyer(realms, inv.id)) === account) return inv.id
  return null
}

const paid = new Map<string, number>()
/**
 * What a gnome's invoice asked for. A gnome carried over from an earlier version of the collection
 * has the number of an invoice from back then, so this btcpay's invoice counts only if the same
 * payment settled it.
 */
function usePaidSats(invoice?: number, paidTx?: string) {
  const { btcpay } = useRealms()
  const [sats, setSats] = useState<number | null>(null)
  useEffect(() => {
    if (!invoice) return
    const key = `${btcpay}/${invoice}`
    setSats(paid.get(key) ?? null)
    if (paid.has(key)) return
    let live = true
    // btcpay answers null when it has no such invoice.
    qevalJSON<Invoice | null>(btcpay, `InvoiceJSON(${invoice})`).then((i) => {
      if (!i || i.paid_tx !== paidTx) return
      paid.set(key, i.sats)
      if (live) setSats(i.sats)
    }, () => undefined)
    return () => {
      live = false
    }
  }, [btcpay, invoice, paidTx])
  return sats
}

/** The payment of gnome 1, which the mainnet collection started with (see carried in gno/r/btcgnomes). */
const CARRIED_TX = "4f72bfaa8ea249518a951c280cbc22dd06dfb04592cb5107c9bd81c90eeac65c"

export function GnomesPage() {
  const realms = useRealms()
  const { real, base } = realms
  const relay = useRelay()
  const { config, gnomes, failed } = useGnomes()
  const { account, restoring, busy, call, connect, connecting } = useWallet()
  const { items } = useActivity()
  const [picked, setPicked] = useState<string | null>(null)
  const [sample, setSample] = useState<GnomeTraits | null>(null)
  const pages = usePages(gnomes, 6)

  const focus = gnomes.find((g) => g.id === picked) ?? gnomes[0]
  const own = useTraits(focus?.paid_tx, focus?.id)
  const sats = usePaidSats(focus?.invoice, focus?.paid_tx)
  const carried = !real && CONFIG.network === "mainnet" && focus?.paid_tx === CARRIED_TX
  const none = !!config && gnomes.length === 0
  useEffect(() => {
    if (none) sampleTraits("a gnome yet to be paid for").then(setSample)
  }, [none])
  const traits = focus ? own : none ? sample : null

  const waiting = items?.find((i) => i.kind === "gnome" && i.realms.real === real && i.stage === "pay")
  const soldOut = !!config && config.minted + config.waiting >= config.max_supply
  const paused = real && !relayFresh(relay?.time)
  const [mint, minting] = usePending(async () => {
    const who = account ?? (await connect())
    if (!who) return
    const existing = await myOpenInvoice(realms, who)
    if (existing) return go(`${base}/pay/${existing}`)
    if ((await call({ name: "Mint a gnome", func: "Mint", args: [], pkg: realms.gnomes })) !== "done") return
    const id = await myOpenInvoice(realms, who)
    if (id) go(`${base}/pay/${id}`)
  })
  const off = !account && !restoring

  return (
    <main>
      <BackToTestnet page="gnomes" />
      <div className="gnome-page">
        <div className="stack">
          <LiveGnome traits={traits} className="picture gnome-art" />
          {focus && traits ? (
            <>
              <div className="between gnome-about"><h2 className="lead">Sats Gnome {focus.id}</h2><span className="quiet">{account === focus.owner ? "Yours" : sats ? `Paid with ${num(sats)} sats` : ""}</span></div>
              <p className="quiet gnome-about">{traitWords(traits).line}. All of it comes from the <Ext href={`${explorerFor(realms.network)}/tx/${focus.paid_tx}`}>Bitcoin transaction</Ext> that paid for it.{carried && " It was paid for and minted on our testnet, then moved to mainnet with its owner."}</p>
            </>
          ) : none ? (
            <p className="quiet gnome-about">An example. A gnome’s real look comes from the Bitcoin transaction that pays for it.</p>
          ) : null}
        </div>
        <div className="stack" style={{ gap: 24 }}>
          <div className="stack tight gnome-intro"><div className="title-row"><h1>Sats Gnomes</h1>{config && <span className="badge plain">{num(config.minted)} of {num(config.max_supply)} minted</span>}</div><p className="quiet large">A collectible on Gno.land that you pay for in bitcoin. You see what it looks like once you’ve paid.</p></div>
          <section className="card ways" aria-label="Get a gnome">
            <div className={cn(off && "last")}>
              <h2>Pay for your own</h2>
              <p className="quiet">{num(config?.price_sats ?? 3000)} sats {real ? "of BTC, plus your wallet’s network fee" : "from any testnet4 wallet"}. It’s minted to your Adena account.</p>
              {waiting ? <a className="btn" href={`#${base}/pay/${waiting.id}`}>Pay for your gnome</a>
                : soldOut ? <button type="button" className="btn" disabled>All are taken</button>
                : <Action className={cn(off && !real && "line")} busy={minting || connecting} disabled={!!busy || !config || paused} onClick={mint}>{minting && busy ? "Waiting for Adena" : off ? "Connect wallet to mint" : "Mint a gnome"}</Action>}
              {paused && <p className="quiet small" role="status">Minting is paused, because the relay is more than 3 hours behind Bitcoin.</p>}
            </div>
            {real ? (
              <div>
                <h2>Try it for free first</h2>
                <p className="quiet">The test collection works the same way, and its bitcoin costs nothing.</p>
                <a className="btn line" href="#/gnomes">Use testnet bitcoin</a>
              </div>
            ) : <div>
              <h2>Let us pay for one</h2>
              <p className="quiet">{!CONFIG.sponsor ? "On the testnet, we pay the sats and the gas. No wallet needed. One a day." : off ? "No wallet needed. Ready after 1 confirmation, so it can take a while. Connect one first if you want to keep it. One a day." : "It’s sent to your Adena account, after 1 confirmation, so it can take a while. One a day."}</p>
              <FreeGnomeButton className={cn(!off && "line")} disabled={soldOut} />
            </div>}
          </section>
          <div className="stack" style={{ gap: 12 }}>
            <h2>Minted so far</h2>
            {gnomes.length > 0 ? (
              <div className="gallery">
                {pages.rows.map((g) => <button key={g.id} type="button" aria-pressed={g.id === focus?.id} onClick={() => setPicked(g.id)}><GnomeImage id={g.id} paidTx={g.paid_tx} /><span>Gnome {g.id}</span></button>)}
              </div>
            ) : config ? <p className="quiet">{real ? "None yet. Yours would be the first one paid for in BTC." : `None yet on ${CONFIG.place}. Yours would be the first.`}</p>
              : failed ? <p className="quiet" role="alert">Gno.land isn’t answering this page. It tries again every 30 seconds.</p>
              : <Lines widths={["100%", "100%", "60%"]} label="Reading the gnomes" />}
            <Pager of={pages} unit="gnomes" label="Pages of gnomes" bare />
          </div>
        </div>
      </div>
    </main>
  )
}
