import { useEffect, useState, type ReactNode } from "react"
import { Ext, Lines, Pager, usePages } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { CONFIG, gnoTxUrl, REPO } from "@/lib/config"
import { deskSessions, POLICY, type DeskSession } from "@/lib/desk"
import { deskLog, type LogEntry } from "@/lib/desk-log"
import { clock, day, gnot, num, shortAddress } from "@/lib/format"

/** Reads something again whenever the order book is. undefined while loading; `failed` only until it worked once. */
function useReread<T>(read: () => Promise<T>) {
  const { updatedAt } = useChain()
  const [value, setValue] = useState<T | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    read().then(
      (v) => {
        if (!live) return
        setValue(v)
        setFailed(false)
      },
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatedAt])
  return { value, failed: failed && value === undefined }
}

const readSession = async () => (await deskSessions())[0] ?? null
const readLog = () => deskLog(100)

export function DeskPage() {
  const { value: session, failed } = useReread<DeskSession | null>(readSession)
  const allowed = !!session && !session.expired && session.used < session.limit
  return (
    <main>
      <div className="page-head">
        <div>
          <div className="title-row"><h1>Agent desk</h1>{session !== undefined && <span className={allowed ? "badge" : "badge plain"}><span className={allowed ? "dot" : "dot idle"} />{allowed ? "Allowed to trade" : "Not allowed to trade"}</span>}</div>
          <p className="quiet">A program that keeps GNOT for sale at the going price. Realm Tap runs this one. It has its own key, never its owner’s, and Gno.land enforces the limits on it.</p>
        </div>
        <div className="row"><Ext className="btn line" href={`${REPO}/tree/main/desk`}>Run your own desk</Ext></div>
      </div>
      {session === undefined ? (
        failed ? <p className="note bad" role="alert">Gno.land isn’t answering this page. It tries again every 30 seconds.</p> : <section className="card pad"><Lines widths={["40%", "100%", "60%"]} label="Reading what the desk may do" /></section>
      ) : session && !session.expired ? <Limit session={session} /> : (
        <p className="note">The owner allows no desk on {CONFIG.place} right now, so it can’t list or withdraw anything there.</p>
      )}
      <div className="two desk">
        <Powers session={session ?? null} />
        <section className="stack" aria-labelledby="desk-log">
          <h2 id="desk-log">What it did</h2>
          {CONFIG.indexer ? <Log /> : <p className="quiet">Its history comes from Gno.land’s indexer, which this network doesn’t have.</p>}
          <div className="about-desk">
            <details>
              <summary>How it sets a price</summary>
              <div>
                <dl className="facts left">
                  <dt>Market price</dt><dd>The middle of up to four exchanges</dd>
                  <dt>Asks</dt><dd>{POLICY.spreads_pct.map((s) => `${s}%`).join(" and ")} over it</dd>
                  <dt>Buyers send</dt><dd>At least 1 sat more, so no two payments look the same</dd>
                  <dt>Takes back</dt><dd>An order {POLICY.reprice_below_pct}% under the market</dd>
                  <dt>Waits when</dt><dd>Fewer than two exchanges answer, or they differ by more than {POLICY.max_price_gap_pct}%</dd>
                </dl>
              </div>
            </details>
            <details>
              <summary>Its key and its owner</summary>
              <div>
                <dl className="facts left">
                  <dt>Its key</dt><dd className="mono" title={session?.address}>{session ? shortAddress(session.address) : "None right now"}</dd>
                  <dt>Sells for</dt><dd className="mono" title={CONFIG.namespace}>{shortAddress(CONFIG.namespace)}</dd>
                  <dt>Payment addresses</dt><dd><Ext href={`${REPO}/blob/main/desk/payouts.${CONFIG.network}.txt`}>The published list</Ext></dd>
                </dl>
              </div>
            </details>
          </div>
        </section>
      </div>
    </main>
  )
}

function Limit({ session }: { session: DeskSession }) {
  const left = Math.max(0, session.limit - session.used)
  const shown = gnot(Math.floor(left / 1e4) * 1e4)
  const per = session.period ? ` every ${num(Math.round(session.period / 3600))} hours` : ""
  return (
    <section className="card pad stack" aria-label="Limit" style={{ gap: 12 }}>
      <div className="between" style={{ flexWrap: "wrap" }}>
        <p><span className="big">{shown} <small>GNOT left to sell</small></span></p>
        <p className="quiet">of {gnot(session.limit)}{per}{session.expires ? `, until ${day(session.expires)}` : ""}</p>
      </div>
      <div className="meter" role="img" aria-label={`${shown} of ${gnot(session.limit)} GNOT left`}><i style={{ width: `${session.limit ? (left / session.limit) * 100 : 0}%` }} /></div>
      <p className="quiet small">This is also the most the owner can lose if someone steals the desk’s key.</p>
    </section>
  )
}

function Powers({ session }: { session: DeskSession | null }) {
  const end = session?.expires ? new Date(session.expires * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "its end date"
  const refused = [
    "Send the owner’s GNOT anywhere",
    "Call any other realm, or run its own code",
    "Deploy a package, or allow another key",
    "Spend past the limit, fees included",
    `Do anything after ${end}`,
  ]
  const trusted = [
    `Ask less than ${num(POLICY.min_sats_per_gnot)} sats for 1 GNOT`,
    "Take payment at an unlisted address",
    "Withdraw the owner’s other orders",
  ]
  return (
    <section className="card" aria-labelledby="desk-powers">
      <div style={{ padding: "16px 16px 10px" }}><h2 id="desk-powers">What its key can do</h2></div>
      <table className="powers">
        <thead><tr><th scope="col">If the desk tries to</th><th scope="col">What happens</th></tr></thead>
        <tbody>
          <tr><th scope="row">Sell GNOT on this market, up to the limit</th><td className="good">Allowed</td></tr>
          {refused.map((what) => <tr key={what}><th scope="row">{what}</th><td>Gno.land refuses</td></tr>)}
          {trusted.map((what) => <tr key={what}><th scope="row">{what}</th><td className="warn">Only its own code stops it</td></tr>)}
        </tbody>
      </table>
    </section>
  )
}

const Order = ({ id, of }: { id?: number; of: string }) => <a href={`#/order/${id}`}>{of} {id}</a>

function describe(e: LogEntry): { dot?: "now" | "done"; title: ReactNode; detail?: ReactNode } {
  const sats = num(e.sats ?? 0)
  switch (e.kind) {
    case "posted": return { title: `Listed ${gnot(e.ugnot ?? 0)} GNOT for ${sats} sats`, detail: <Order id={e.order} of="Order" /> }
    case "withdrawn": return { title: `Withdrew order ${e.order}`, detail: "Its GNOT went back to the owner" }
    case "reserved": return { dot: "now", title: <>Someone reserved <Order id={e.order} of="order" /></>, detail: `They have to pay ${sats} sats` }
    case "filled": return { dot: "done", title: <><Order id={e.order} of="Order" /> was paid</>, detail: `${sats} sats to the owner` }
    case "expired": return { title: `Order ${e.order} wasn’t paid in time`, detail: "The buyer’s deposit went to the owner" }
    case "granted": return { dot: "done", title: `The owner allowed it ${gnot(e.ugnot ?? 0)} GNOT` }
    case "revoked": return { title: "The owner ended its permission" }
  }
}

/** Everything the desk and its owner did, from Gno.land's transaction indexer. */
function Log() {
  const { value: log, failed } = useReread(readLog)
  const pages = usePages(log ?? [], 6)
  if (!log) return failed ? <p className="quiet" role="alert">Gno.land’s indexer isn’t answering. It tries again every 30 seconds.</p> : <Lines widths={["90%", "60%", "80%", "60%"]} label="Reading what the desk did" />
  if (log.length === 0) return <p className="quiet">Nothing yet on {CONFIG.place}.</p>
  return (
    <>
      <ol className={pages.pages > 1 ? "timeline rows-6" : "timeline"}>
        {pages.rows.map((e) => {
          const { dot, title, detail } = describe(e)
          return (
            <li key={e.key} className={dot}>
              <b>{title}</b>
              <p className="quiet small">{detail}{detail && ", "}<Ext href={gnoTxUrl(e.hash)} title="The transaction on GnoScan">{e.time ? clock(e.time) : `block ${num(e.height)}`}</Ext></p>
            </li>
          )
        })}
      </ol>
      <Pager of={pages} unit="steps" label="Pages of steps" bare />
    </>
  )
}
