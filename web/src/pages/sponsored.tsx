import { useEffect, useState } from "react"
import { GnomeDone, GnomeProgress } from "@/components/gnome-progress"
import { Lines } from "@/components/kit"
import { CONFIG, switchNetwork } from "@/lib/config"
import { sponsoredStatus, type SponsoredMint } from "@/lib/sponsor"

/** Follows a gnome we paid for, from the order to the mint. */
export function SponsoredPage({ id }: { id: number }) {
  const [m, setM] = useState<SponsoredMint | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!CONFIG.sponsor) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        // A read that hangs must not stop the page from updating: give each round 20 s.
        const s = await Promise.race([
          sponsoredStatus(id),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Gno.land is slow to answer.")), 20_000)),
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

  if (!CONFIG.sponsor) {
    return <main><div className="page-head"><div><h1>This gnome is on the testnet</h1><p className="quiet">Gnomes we pay for are minted there. Switch networks to see it.</p></div></div><div className="row"><button type="button" className="btn" onClick={() => switchNetwork("onyx")}>Use testnet</button><a className="btn line" href="#/gnomes">See all gnomes</a></div></main>
  }
  if (!m) {
    if (!error) return <main><Lines widths={["40%", "70%", "50%", "60%", "50%"]} label="Looking up your gnome" /></main>
    return <main role="alert"><div className="page-head"><div><h1>This gnome can’t be looked up right now</h1><p className="quiet">{error} This page tries again every 15 seconds.</p></div></div><div className="row"><a className="btn line" href="#/gnomes">See all gnomes</a></div></main>
  }
  if (m.gnome && m.txid && (!m.to || m.sentTx)) {
    return (
      <GnomeDone
        gnome={m.gnome} txid={m.txid} sats={m.sats} owner={m.to && m.sentTx ? m.to : m.buyer}
        title={m.to ? `Gnome ${m.gnome} is yours` : `Gnome ${m.gnome} is minted`}
        text={m.to ? "It’s in your Adena account. Nobody could know its look before it was paid for, not even us." : "It stays in our account, as no wallet was connected when you started. Nobody could know its look before it was paid for, not even us."}
      />
    )
  }
  if (m.invoiceStatus === "expired" && !m.gnome) {
    return <main><div className="page-head"><div><h1>This gnome wasn’t paid for in time</h1><p className="quiet">Our payment didn’t get into a Bitcoin block before the time ran out. That’s testnet4 being slow, and you lost nothing. You can start another one tomorrow.</p></div></div><div className="row"><a className="btn" href="#/gnomes">See all gnomes</a></div></main>
  }
  const height = m.bitcoin?.height ?? null
  return <GnomeProgress sats={m.sats} by="us" txid={m.txid} height={height} relayed={!!height && (m.relayTip ?? 0) >= height} paid={m.invoiceStatus === "paid" || !!m.gnome} trouble={m.payError} to={m.to} minted={!!m.gnome} />
}
