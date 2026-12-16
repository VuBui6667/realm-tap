import { CheckIcon } from "lucide-react"
import { CopyButton } from "@/components/copy-button"
import { LiveGnome, UnknownGnome, useTraits } from "@/components/gnome-image"
import { Ext } from "@/components/kit"
import { useRealms } from "@/hooks/use-realms"
import { explorerFor } from "@/lib/config"
import { num, short, shortAddress } from "@/lib/format"
import { traitWords } from "@/lib/gnome-traits"

export type GnomeProgressProps = {
  sats: number
  by: "you" | "us"
  txid: string | null
  /** Bitcoin block of the payment. */
  height: number | null
  /** Whether the relay holds that block. */
  relayed: boolean
  /** btcpay proved the payment. */
  paid: boolean
  /** Why the last try to pay failed, while it is tried again. */
  trouble?: string
  /** Where a gnome we paid for is sent. */
  to?: string | null
  minted?: boolean
  children?: React.ReactNode
}

/** A gnome on its way, from the order to the mint. */
export function GnomeProgress({ sats, by, txid, height, relayed, paid, trouble, to, minted, children }: GnomeProgressProps) {
  const { real, network } = useRealms()
  const steps: { done: boolean; title: [done: string, now: string]; note?: React.ReactNode }[] = [
    { done: true, title: ["Ordered on Gno.land", ""], note: `For ${num(sats)} sats.` },
    { done: !!txid, title: [`Paid in bitcoin, by ${by}`, by === "us" ? "We’re paying in bitcoin" : "Waiting for your payment"], note: txid ? <>Transaction <Ext className="mono" href={`${explorerFor(network)}/tx/${txid}`}>{short(txid, 6)}</Ext></> : trouble ? `Trying again. ${trouble}` : "This takes a few seconds." },
    { done: !!height, title: [`In Bitcoin block ${num(height ?? 0)}`, "Waiting for miners"], note: height ? null : "They put it in the next block, or the one after." },
    { done: paid, title: ["Gno.land checked the block and the payment", "Gno.land is checking it"], note: paid ? null : relayed ? (real ? "It has the block. Our bot sends the proof within about half an hour." : "It has the block. The payment needs 1 confirmation, and easy blocks hardly count.") : `The block reaches Gno.land within about ${real ? "half an hour" : "10 minutes"}.` },
    { done: !!minted, title: ["Gnome minted", "Minting your gnome"], note: minted ? null : "Our bot does this every few minutes." },
    ...(to ? [{ done: false, title: ["", `Sending it to ${shortAddress(to)}`] as [string, string], note: "Our bot does this every few minutes." }] : []),
  ]
  const now = steps.findIndex((s) => !s.done)
  const title = !txid ? "Your gnome is being ordered" : !height ? "Your gnome is waiting for a Bitcoin block" : !paid ? "Your gnome’s payment is being checked" : minted ? "Your gnome is on its way to you" : "Your gnome is being minted"
  return (
    <main>
      <div className="two" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 560px)" }}>
        <div className="stack" style={{ gap: 28 }}>
          <div className="stack tight"><h1>{title}</h1><p className="quiet large">{real ? "It needs 1 confirmation. Bitcoin makes a block about every 10 minutes, but one can take an hour." : "It needs 1 confirmation, and testnet4 can be slow."} {by === "you" ? "You can close this page. It’s also under My orders." : "Keep this link and come back whenever you like."}</p></div>
          <ol className="timeline" aria-label="Progress">
            {steps.map((s, i) => (
              <li key={i} className={i < now ? "done" : i === now ? "now" : "future"} aria-current={i === now ? "step" : undefined}>
                {i > now ? <span className="quiet"><b>{["", "Paid in bitcoin", "In a Bitcoin block", "Gno.land checks the block and the payment", "Gnome minted", "Sent to you"][i]}</b></span> : <><b>{s.title[s.done ? 0 : 1]}</b>{s.note && <p className="quiet">{s.note}</p>}</>}
              </li>
            ))}
          </ol>
          {children}
          <div className="row"><CopyButton text={window.location.href} className="">Copy this link</CopyButton><a className="btn line" href="#/try">See how the check works</a></div>
        </div>
        <UnknownGnome always>Its hat, coat, beard and sky come from the payment. It appears here once it’s minted.</UnknownGnome>
      </div>
    </main>
  )
}

/** A minted gnome, the moment its look is known. */
export function GnomeDone({ gnome, txid, sats, owner, title, text }: { gnome: string; txid: string; sats: number; owner: string; title: string; text: string }) {
  const { real, base, network } = useRealms()
  const traits = useTraits(txid, gnome)
  const w = traits && traitWords(traits)
  const item = w && `${/^[aeiou]/.test(w.item) ? "An" : "A"} ${w.item}`
  return (
    <main>
      <div className="two" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 560px)" }}>
        <div className="stack" style={{ gap: 24 }}>
          <div className="stack tight"><span><span className="badge"><CheckIcon />Minted</span></span><h1>{title}</h1><p className="quiet large">{text}</p></div>
          <dl className="facts" style={{ maxWidth: 520 }}>
            {w && <><dt>Hat</dt><dd>{w.hat}{w.pattern && `, ${w.pattern}`}</dd><dt>Coat</dt><dd>{w.coat[0].toUpperCase() + w.coat.slice(1)}</dd><dt>Holding</dt><dd>{item}</dd></>}
            <dt>Paid with</dt><dd>{num(sats)} sats{real && " of BTC"}</dd>
            <dt>Owner</dt><dd className="mono" title={owner}>{shortAddress(owner)}</dd>
            <dt>Transaction</dt><dd><Ext className="mono" href={`${explorerFor(network)}/tx/${txid}`}>{short(txid, 6)}</Ext></dd>
          </dl>
          <div className="row"><CopyButton text={window.location.href} className="">Copy link to share</CopyButton><a className="btn line" href={`#${base}/gnomes`}>See all gnomes</a></div>
        </div>
        <LiveGnome traits={traits} className="art" />
      </div>
    </main>
  )
}
