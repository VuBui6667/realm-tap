import { TriangleAlertIcon } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { useEffect, useState } from "react"
import { CopyButton } from "@/components/copy-button"
import { Action, Ext } from "@/components/kit"
import { useRealms } from "@/hooks/use-realms"
import { explorerFor } from "@/lib/config"
import { blocksToTime, btc, num } from "@/lib/format"
import { cn } from "@/lib/utils"

export const payUri = (address: string, sats: number) => `bitcoin:${address}?amount=${btc(sats)}`

export function PayQR({ address, sats }: { address: string; sats: number }) {
  return <div className="qr"><QRCodeSVG value={payUri(address, sats)} size={256} title="QR code with the address and the exact amount" /></div>
}

/** An address in two halves, so it wraps in the middle instead of leaving a stub. */
export function Address({ value, className, style }: { value: string; className?: string; style?: React.CSSProperties }) {
  const half = Math.ceil(value.length / 2)
  return <p className={cn("address mono", className)} style={style}><span>{value.slice(0, half)}</span><span>{value.slice(half)}</span></p>
}

/** Seconds since the last look for a payment, kept running so that the page visibly keeps looking. */
function CheckedAgo({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const s = Math.max(0, Math.round((now - at) / 1000))
  return <span className="quiet small">{s < 2 ? "Checked just now" : `Last checked ${s} seconds ago`}</span>
}

/** After "I've sent it", while nothing has turned up: the one moment people pay twice. */
export function NotSeen({ address, sats, network, checkedAt, checking, onCheck, onBack, goesTo = "goes to the seller and can’t be taken back" }: {
  address: string
  sats: number
  network?: string
  checkedAt: number
  checking: boolean
  onCheck: () => void
  onBack: () => void
  goesTo?: string
}) {
  return (
    <section className="card pad stack" role="status" style={{ gap: 20 }}>
      <div className="between" style={{ flexWrap: "wrap" }}><div className="stack tighter"><h2 className="lead">Not seen yet</h2><p className="quiet">A payment usually shows up within a minute. This page keeps checking by itself.</p></div><CheckedAgo at={checkedAt} /></div>
      <div className="note warm"><span className="warn"><TriangleAlertIcon /></span><p><b>If your wallet says it was sent, don’t send it again.</b> <span className="warn">It will turn up here. A second payment {goesTo}.</span></p></div>
      <dl className="facts left"><dt>Looking for</dt><dd><b>{num(sats)} sats</b></dd><dt>Sent to</dt><dd className="mono">{address}</dd></dl>
      <div className="row">
        <Action busy={checking} onClick={onCheck}>Check now</Action>
        <button type="button" className="btn line" onClick={onBack}>I haven’t sent it yet</button>
        <Ext className="btn ghost" href={`${explorerFor(network)}/address/${address}`}>See that address on mempool.space</Ext>
      </div>
    </section>
  )
}

/** The payment half of a checkout, the same for an invoice and a wall post. */
export function CheckoutPay({ address, sats, blocksLeft, sent, sentLabel, note }: { address: string; sats: number; blocksLeft: number; sent: () => void; sentLabel: string; note: string }) {
  const { real } = useRealms()
  return (
    <div>
      <div className="between"><h2>Send the sats</h2><span className={cn("small", blocksLeft <= 3 ? "warn" : "quiet")}>About {blocksToTime(blocksLeft)} left</span></div>
      <div className="qr-row"><PayQR address={address} sats={sats} /><p className="quiet">Scan it with your Bitcoin wallet. The address and the amount are filled in.</p></div>
      <div className="stack" style={{ gap: 14 }}>
        <div className="between"><div><p className="quiet small">Exact amount</p><p className="large"><b>{num(sats)} sats</b></p></div><CopyButton text={String(sats)} what="the amount" className="line sm" /></div>
        <div className="between"><div><p className="quiet small">{real ? "Bitcoin address" : "Bitcoin testnet4 address"}</p><Address value={address} style={{ fontSize: 14 }} /></div><CopyButton text={address} what="the address" className="line sm" /></div>
      </div>
      <div className="stack tight"><a className="btn xl full" href={payUri(address, sats)}>Open in wallet</a><button type="button" className="btn line xl full" onClick={sent}>{sentLabel}</button></div>
      <div className="note warm"><span className="warn"><TriangleAlertIcon /></span><p><b>Send exactly this, once, and don’t wait.</b> <span className="warn">Another amount, or a payment that gets into a block too late, can’t be returned.</span></p></div>
      {real && (
        <ul className="bullets small">
          <li>Send it on the Bitcoin network, not over Lightning.</li>
          <li>Pick your wallet’s normal fee or a higher one, so it gets into a block in time.</li>
          <li>Pay from your own wallet. Many exchanges take their fee out of the amount, and then it doesn’t match.</li>
        </ul>
      )}
      <p className="quiet small">{note}</p>
    </div>
  )
}

/** Remembers "I've sent it" for this tab, so a reload does not ask for the payment again. */
export function useSent(key: string) {
  const name = `realmtap.sent.${key}`
  const [sent, setSent] = useState(() => {
    try {
      return sessionStorage.getItem(name) === "1"
    } catch {
      return false
    }
  })
  const set = (on: boolean) => {
    setSent(on)
    try {
      if (on) sessionStorage.setItem(name, "1")
      else sessionStorage.removeItem(name)
    } catch {
      // private mode: the page just forgets it on reload
    }
  }
  return [sent, set] as const
}
