import { CheckIcon, ShieldCheckIcon, TriangleAlertIcon } from "lucide-react"
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react"
import { Action, Ext, Lines, Pager, usePages } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { usePaying } from "@/hooks/use-paying"
import { useMarkets } from "@/hooks/use-realms"
import { CONFIG, gnoTxUrl, REPO } from "@/lib/config"
import { BTC_DESK, deskSessions, TEST_DESK, type Desk, type DeskSession } from "@/lib/desk"
import { deskLog, type LogEntry } from "@/lib/desk-log"
import { deskOrders, freePayout, marketPrice, nextStep, perGnot } from "@/lib/desk-now"
import { callMessage, dryRunAsSession, sendMessage, sessionMessage, type DryRun, type Message } from "@/lib/dry-run"
import { clock, day, gnot, num, shortAddress } from "@/lib/format"
import { balanceOf } from "@/lib/gno"
import type { Order as SwapOrder } from "@/lib/types"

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

const readSession = async (desk: Desk | null) => (desk && (await deskSessions(desk.realms.swap))[0]) ?? null
const readBalance = () => balanceOf(CONFIG.namespace)
const live = (s?: DeskSession | null) => !!s && !s.expired

const DeskContext = createContext<Desk>(TEST_DESK)
const useDesk = () => useContext(DeskContext)
/** The order book the desk sells on. */
function useBook() {
  const { realms } = useDesk()
  const { orders, config } = useMarkets().find((m) => m.realms.swap === realms.swap) ?? { orders: [], config: null }
  return { orders, config }
}

/** The desk for the bitcoin the visitor pays in. */
export function DeskPage() {
  const { btc } = usePaying()
  const desk = (btc && BTC_DESK) || TEST_DESK
  return <DeskContext.Provider value={desk}><DeskOn key={desk.realms.swap} desk={desk} /></DeskContext.Provider>
}

function DeskOn({ desk }: { desk: Desk }) {
  const { choose } = usePaying()
  const { policy, realms: { real } } = desk
  const { value: session, failed } = useReread<DeskSession | null>(() => readSession(desk))
  // Each market has a desk of its own, which its owner can stop: then this one may still be selling.
  const { value: elsewhere } = useReread<DeskSession | null>(() => readSession(real ? TEST_DESK : BTC_DESK))
  const allowed = !!session && !session.expired && session.used < session.limit
  return (
    <main>
      <div className="page-head">
        <div>
          <div className="title-row"><h1>Agent desk</h1>{session !== undefined && <span className={allowed ? "badge" : "badge plain"}><span className={allowed ? "dot" : "dot idle"} />{allowed ? "Allowed to trade" : "Not allowed to trade"}</span>}</div>
          <p className="quiet">A program that keeps GNOT for sale {real ? "for BTC " : ""}at the going price. Realm Tap runs this one. It has its own key, never its owner’s, and Gno.land enforces the limits on it.</p>
        </div>
        <div className="row"><Ext className="btn line" href={`${REPO}/tree/main/desk`}>Run your own desk</Ext></div>
      </div>
      {session === undefined ? (
        failed ? <p className="note bad" role="alert">Gno.land isn’t answering this page. It tries again every 30 seconds.</p> : <section className="card pad"><Lines widths={["40%", "100%", "60%"]} label="Reading what the desk may do" /></section>
      ) : session && !session.expired ? <div className="two even level"><Limit session={session} /><Now session={session} /></div> : live(elsewhere) ? (
        <div className="note"><p>The owner allows no desk for {real ? "BTC" : "testnet bitcoin"} right now. The one for {real ? "testnet bitcoin" : "BTC"} is selling. <button type="button" className="plain-link" onClick={() => choose(!real)}>See it</button></p></div>
      ) : (
        <p className="note">The owner allows no desk{BTC_DESK ? ` for ${real ? "BTC" : "testnet bitcoin"}` : ""} on {CONFIG.place} right now, so it can’t list or withdraw anything there.</p>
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
                  <dt>Asks</dt><dd>{policy.spreads_pct.map((s) => `${s}%`).join(" and ")} over it</dd>
                  <dt>Buyers send</dt><dd>At least 1 sat more, so no two payments look the same</dd>
                  <dt>Takes back</dt><dd>An order {policy.reprice_below_pct}% under the market</dd>
                  <dt>Waits when</dt><dd>Fewer than two exchanges answer, or they differ by more than {policy.max_price_gap_pct}%</dd>
                </dl>
              </div>
            </details>
            <details>
              <summary>Its key and its owner</summary>
              <div>
                <dl className="facts left">
                  <dt>Its key</dt><dd className="mono" title={session?.address}>{session ? shortAddress(session.address) : "None right now"}</dd>
                  <dt>Sells for</dt><dd className="mono" title={CONFIG.namespace}>{shortAddress(CONFIG.namespace)}</dd>
                  <dt>Payment addresses</dt><dd><Ext href={`${REPO}/blob/main/desk/${desk.payoutsFile}`}>The published list</Ext></dd>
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

type Power = {
  what: string
  /** What the chain is expected to answer, as the page says it before anyone tries. */
  rule: "allowed" | "refused" | "trusted"
  /** The dry run that shows it; some can't run without the desk's real signature. */
  attempt?: () => Message
}

// Keys and addresses that belong to nobody here: the curve's generator point, and BIP 173's example address.
const STRANGER_KEY = Uint8Array.from("0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798".match(/../g)!, (h) => parseInt(h, 16))
const STRANGER = { test: "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", btc: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4" }

function powersOf({ realms: { real, swap, relay }, policy, payouts }: Desk, session: DeskSession | null, orders: SwapOrder[], minSats: number): Power[] {
  const stranger = real ? STRANGER.btc : STRANGER.test
  const fresh = freePayout(payouts, orders) ?? stranger
  const owner = CONFIG.namespace
  const end = session?.expires ? new Date(session.expires * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "its end date"
  const sell = (address: string, ugnot = 1e6) => callMessage(owner, swap, "CreateOrder", [String(minSats), address], ugnot)
  const left = session ? Math.max(0, session.limit - session.used) : 0
  return [
    { what: "Sell GNOT on this market, up to the limit", rule: "allowed", attempt: () => sell(fresh) },
    { what: "Send the owner’s GNOT to itself", rule: "refused", attempt: () => sendMessage(owner, session!.address, 1e6) },
    { what: "Call any other realm", rule: "refused", attempt: () => callMessage(owner, relay, "SubmitHeaders", ["1", "00"]) },
    { what: "Spend past the limit, fees included", rule: "refused", attempt: () => sell(fresh, left + 1e6) },
    { what: "Allow another key", rule: "refused", attempt: () => sessionMessage(owner, STRANGER_KEY, Math.floor(Date.now() / 1000) + 86400, 1e6) },
    { what: "Run its own code, or deploy a package", rule: "refused" },
    { what: `Do anything after ${end}`, rule: "refused" },
    { what: "Take payment at an unlisted address", rule: "trusted", attempt: () => sell(stranger) },
    { what: `Ask less than ${num(policy.min_sats_per_gnot)} sats for 1 GNOT`, rule: "trusted" },
    { what: "Withdraw the owner’s other orders", rule: "trusted" },
  ]
}

const RULES = {
  allowed: <span className="good">Allowed</span>,
  refused: <>Gno.land refuses</>,
  trusted: <span className="warn">Only its own code stops it</span>,
}

type Try = DryRun | "asking" | "silent"

function Powers({ session }: { session: DeskSession | null }) {
  const desk = useDesk()
  const { orders, config } = useBook()
  const [tries, setTries] = useState<Record<number, Try>>({})
  const [busy, setBusy] = useState(false)
  const powers = powersOf(desk, session, orders, config?.min_price_sats ?? 1000)
  const key = session && !session.expired && config ? session.key : null

  const tryAll = async () => {
    setBusy(true)
    setTries({})
    for (const [i, power] of powers.entries()) {
      if (!power.attempt) continue
      setTries((t) => ({ ...t, [i]: "asking" }))
      const result = await dryRunAsSession(power.attempt(), { address: session!.address, key: key! }).catch(() => "silent" as const)
      setTries((t) => ({ ...t, [i]: result }))
    }
    setBusy(false)
  }

  const said = powers.map((p, i) => ({ ...p, result: tries[i] })).filter((p) => p.result && p.result !== "asking")
  const breakIns = said.filter((p) => p.rule === "refused")
  const stopped = breakIns.filter((p) => typeof p.result === "object" && p.result.outcome === "refused").length
  const done = !busy && said.length > 0
  const selling = said.find((p) => p.rule === "allowed")?.result
  const usedUp = typeof selling === "object" && selling.outcome === "refused"
  return (
    <section className="card" aria-labelledby="desk-powers">
      <div className="powers-head">
        <div>
          <h2 id="desk-powers">What its key can do</h2>
          {key && <p className="quiet small" role="status">
            {busy ? "Asking Gno.land, one try at a time…"
              : !done ? "See for yourself: no wallet, no fee, and nothing is sent."
              : said.some((p) => p.result === "silent") ? "Gno.land didn’t answer every try. Give it a moment and try again."
              : usedUp ? "The desk’s limit is used up, so Gno.land refuses even a normal order."
              : stopped === breakIns.length ? `Gno.land stopped all ${stopped} break‑ins. Each was a dry run, so nothing moved.`
              : `Gno.land stopped ${stopped} of ${breakIns.length} break‑ins. The others are marked below.`}
          </p>}
        </div>
        {key && <Action className={done ? "line sm" : "sm"} busy={busy} onClick={tryAll}>{done ? "Try again" : "Try to break it"}</Action>}
      </div>
      <table className="powers">
        <thead><tr><th scope="col">If the desk tries to</th><th scope="col">What happens</th></tr></thead>
        <tbody>
          {powers.map((power, i) => {
            const result = tries[i]
            const says = typeof result === "object" ? result.says : ""
            const capped = power.rule === "trusted" && typeof result === "object" && result.outcome === "allowed"
            return (
              <Fragment key={power.what}>
                <tr className={says || capped ? "said" : undefined}>
                  <th scope="row">{power.what}</th>
                  <td><Outcome rule={power.rule} result={result} /></td>
                </tr>
                {says && <tr className="says"><td colSpan={2}><span className="quiet small" title={says}>Gno.land: </span><code>{says.replaceAll(CONFIG.namespace, shortAddress(CONFIG.namespace))}</code></td></tr>}
                {capped && <tr className="says"><td colSpan={2} className="quiet small">It can’t check who a buyer pays. The desk’s own code does, and the limit caps what a thief could take.</td></tr>}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function Outcome({ rule, result }: { rule: Power["rule"]; result?: Try }) {
  if (!result) return RULES[rule]
  if (result === "asking") return <span className="tried"><span className="spinner" />Trying</span>
  if (result === "silent") return <span className="quiet">No answer</span>
  if (result.outcome === "failed") return <span className="warn">Failed for another reason</span>
  if (result.outcome === "refused") return <b className="tried"><ShieldCheckIcon />Refused</b>
  return rule === "allowed" ? <b className="tried good"><CheckIcon />Allowed</b> : <b className="tried warn"><TriangleAlertIcon />Allowed</b>
}

/** The market, the desk's orders against it, and its next step or why it waits. */
function Now({ session }: { session: DeskSession }) {
  const desk = useDesk()
  const { orders, config } = useBook()
  const { value: market, failed } = useReread(marketPrice)
  const { value: balance } = useReread(readBalance)
  const mine = deskOrders(orders)
  const open = mine.filter((o) => o.status === "open")
  const reserved = mine.filter((o) => o.status === "reserved")
  return (
    <section className="card pad stack" aria-labelledby="desk-now" style={{ gap: 12 }}>
      <div className="between" style={{ flexWrap: "wrap" }}>
        <h2 id="desk-now">Right now</h2>
        {market !== undefined && <p><b>{market.toFixed(1)} sats</b> <span className="quiet">for 1 GNOT on exchanges</span></p>}
      </div>
      {!config || (market === undefined && !failed) ? <Lines widths={["80%", "60%"]} label="Reading the market" /> : (
        <>
          {mine.length > 0 && (
            <ul className="now-orders">
              {open.slice(0, 3).map((o) => (
                <li key={o.id}>
                  <Order id={o.id} of="Order" />
                  <span>{perGnot(o).toFixed(1)} sats{market !== undefined && <span className="quiet">, {gap(perGnot(o), market)}</span>}</span>
                </li>
              ))}
              {reserved.length > 0 && (
                <li>
                  {reserved.length === 1 ? <Order id={reserved[0].id} of="Order" /> : <span>{reserved.length} orders</span>}
                  <span className="quiet">Reserved by {reserved.length === 1 ? "a buyer" : "buyers"}</span>
                </li>
              )}
            </ul>
          )}
          <p className="quiet small">{market === undefined ? "This page can’t read enough exchanges to tell what the desk does next." : balance !== undefined && nextStep({ desk, market, orders, session, config, balance })}</p>
        </>
      )}
    </section>
  )
}

function gap(price: number, market: number) {
  const percent = (price / market - 1) * 100
  return Math.abs(percent) < 0.05 ? "at the market" : `${Math.abs(percent).toFixed(1)}% ${percent > 0 ? "over" : "under"} it`
}

function Order({ id, of }: { id?: number; of: string }) {
  return <a href={`#${useDesk().realms.base}/order/${id}/watch`}>{of} {id}</a>
}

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
  const { realms } = useDesk()
  const { value: log, failed } = useReread(() => deskLog(realms.swap, 100))
  const pages = usePages(log ?? [], 6)
  if (!log) return failed ? <p className="quiet" role="alert">Gno.land’s indexer isn’t answering. It tries again every 30 seconds.</p> : <Lines widths={["90%", "60%", "80%", "60%"]} label="Reading what the desk did" />
  if (log.length === 0) return <p className="quiet">Nothing yet{realms.real ? " for BTC" : ""} on {CONFIG.place}.</p>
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
