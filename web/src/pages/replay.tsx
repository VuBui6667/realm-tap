import { CheckIcon, XIcon } from "lucide-react"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { CopyButton } from "@/components/copy-button"
import { FreeGnomeButton } from "@/components/free-gnome-button"
import { LiveGnome, useTraits } from "@/components/gnome-image"
import { Action, Ext, Lines, Tabs } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { usePageLink } from "@/hooks/use-paying"
import { usePending } from "@/hooks/use-pending"
import { CONFIG, explorerFor } from "@/lib/config"
import { num, short } from "@/lib/format"
import { HEX64 } from "@/lib/proof"
import { askRelay, askWrong, BITCOIN, loadStory, recentTx, type Answer, type Story } from "@/lib/replay"
import { cn } from "@/lib/utils"

export function ReplayPage() {
  const [tab, setTab] = useState<"replay" | "check">("replay")
  const [story, setStory] = useState<Story | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    setFailed(false)
    loadStory().then(setStory, () => setFailed(true))
  }, [])
  useEffect(load, [load])
  return (
    <main>
      <div className="page-head">
        <div>
          <h1>Watch a bitcoin payment get proven</h1>
          <p className="quiet">{story ? `Someone paid ${num(story.invoice.sats)} sats${story.gnome ? " for a gnome" : ""}${story.elsewhere ? " on Gno.land’s testnet" : ""}.` : "Someone paid for a gnome with bitcoin."} Your browser repeats every check Gno.land made.</p>
        </div>
        <Tabs label="Choose" value={tab} onChange={setTab} options={[{ value: "replay", label: "Replay a payment" }, { value: "check", label: "Check any payment" }]} />
      </div>
      {tab === "check" ? <CheckAny /> : story ? <Replay story={story} /> : failed ? (
        <div className="note bad" role="alert"><div className="stack tight"><p>The payment can’t be read right now. Gno.land or mempool.space isn’t answering.</p><div><button type="button" className="btn line sm" onClick={load}>Try again</button></div></div></div>
      ) : <section className="card pad"><Lines widths={["35%", "90%", "70%", "80%", "50%"]} label="Reading the payment" /></section>}
    </main>
  )
}

const STEPS = ["A realm asks for bitcoin", "Someone pays", "Miners put it in a block", "The payment is in that block", "Gno.land delivers"]

function Replay({ story }: { story: Story }) {
  const [step, setStep] = useState(0)
  const Body = [Asks, Pays, Mined, Inside, Delivers][step]
  return (
    <section className="card replay">
      <ol>
        {STEPS.map((title, i) => (
          <li key={title}>
            <button type="button" className={cn("replay-step", i < step && "past")} aria-pressed={i === step} onClick={() => setStep(i)}>
              <span className="step-num">{i < step ? <CheckIcon /> : i + 1}</span><span>{title}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="replay-body" aria-live="polite">
        <Body story={story} />
        <div className="between">
          <button type="button" className="btn line" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
          <span className="quiet small">{step + 1} of {STEPS.length}</span>
          <button type="button" className="btn" disabled={step === STEPS.length - 1} onClick={() => setStep(step + 1)}>Next</button>
        </div>
      </div>
    </section>
  )
}

/** What a check says when it fails: it never has, but the page must not claim a match it didn't find. */
const Mismatch = ({ children }: { children: string }) => <p className="note bad" role="alert"><XIcon className="bad" />{children}</p>

function Asks({ story: { invoice } }: { story: Story }) {
  return (
    <>
      <h2 className="lead">A realm asks for {num(invoice.sats)} sats</h2>
      <p className="quiet">It names an exact amount, an address and a window of blocks. Only a payment that matches all three counts.</p>
      <dl className="facts left">
        <dt>Amount</dt><dd><b>{num(invoice.sats)} sats</b></dd>
        <dt>Address</dt><dd className="mono">{invoice.address}</dd>
        <dt>Window</dt><dd>Blocks {num(invoice.after + 1)} to {num(invoice.deadline)}</dd>
      </dl>
    </>
  )
}

function Pays({ story: { invoice, tx } }: { story: Story }) {
  const ours = (o: Story["tx"]["vout"][number]) => o.scriptpubkey_address === invoice.address
  const paid = tx.vout.filter(ours).reduce((sum, o) => sum + o.value, 0)
  const rest = tx.vout.length - 6
  return (
    <>
      <h2 className="lead">Someone pays from an ordinary wallet</h2>
      <p className="quiet">A <Ext href={`${explorerFor(BITCOIN)}/tx/${tx.txid}`}>Bitcoin transaction</Ext> lists where its coins go. One line matches what the realm asked for.</p>
      <table className="outputs">
        <thead><tr><th scope="col">Goes to</th><th scope="col" className="end">Sats</th></tr></thead>
        <tbody>
          {tx.vout.slice(0, 6).map((o, i) => (
            <tr key={i}>
              <th scope="row" className={cn("mono", ours(o) && "good")}>{o.scriptpubkey_address ?? "No address"}</th>
              <td className={cn("end", ours(o) && "good")}>{ours(o) ? <b>{num(o.value)}</b> : num(o.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {paid !== invoice.sats ? <Mismatch>These lines don’t add up to the amount that was asked for.</Mismatch>
        : rest > 0 ? <p className="quiet small">And {rest} more.</p>
        : tx.vout.length === 2 && <p className="quiet small">The other line is most likely the payer’s own change.</p>}
    </>
  )
}

function Mined({ story: { tx, pow } }: { story: Story }) {
  const zeros = pow.hash.match(/^0*/)![0].length
  return (
    <>
      <h2 className="lead">Miners put it in block {num(tx.status.block_height ?? 0)}</h2>
      <p className="quiet">Your browser hashed the block’s 80-byte header, just as a miner does. It starts with {zeros} zeros.</p>
      <p className="hash" role="img" aria-label={`The block’s hash, starting with ${zeros} zeros`}><span className="zeros">{pow.hash.slice(0, zeros)}</span>{pow.hash.slice(zeros)}</p>
      {pow.hashMatches && pow.meetsTarget
        ? <p>Finding a hash this small takes an enormous number of tries. Checking it takes one, so nobody can fake it cheaply.</p>
        : <Mismatch>This hash isn’t the block’s own, or isn’t small enough.</Mismatch>}
    </>
  )
}

const joins = (n: number) => `${n} ${n === 1 ? "join" : "joins"}`

function Inside({ story: { tx, header, merkle } }: { story: Story }) {
  const match = merkle.root === header.merkleRoot
  const last = merkle.steps.length
  return (
    <>
      <h2 className="lead">The payment is inside that block</h2>
      <p className="quiet">Hash the payment with its neighbour, and repeat. After {joins(last)} it has to equal the number in the block’s header.</p>
      <ol className="joins">
        <li><span className="quiet">The payment</span><span className="mono">{short(tx.txid, 12)}</span></li>
        {merkle.steps.map((s, i) => {
          const end = i === last - 1 && match
          return <li key={i}><span className={end ? "good" : "quiet"}>{joins(i + 1)}</span><span className={cn("mono", end && "good")}>{short(s.result, 12)}{end && ", a match"}</span></li>
        })}
      </ol>
      {!match && <Mismatch>The last number isn’t the one in the header.</Mismatch>}
    </>
  )
}

function Delivers({ story: { invoice, gnome, elsewhere } }: { story: Story }) {
  const link = usePageLink()
  const traits = useTraits(gnome?.paid_tx, gnome?.id)
  return (
    <div className={gnome ? "two delivers" : undefined}>
      <div className="stack">
        <h2 className="lead">Gno.land checks the same, and delivers</h2>
        <p className="quiet">It repeated all of this inside one transaction and marked <a href={elsewhere ? `?network=onyx#/pay/${invoice.id}` : `#/pay/${invoice.id}`}>the payment</a> as received{gnome ? `, so gnome ${gnome.id} could be minted` : ""}. Nobody approved it.</p>
        <p><b>Want to see a new one happen?</b><br /><span className="quiet">We pay for a gnome, and you follow it live.</span></p>
        <div className="row"><FreeGnomeButton label="Start a live one" /><a className="btn line" href={link("#/")}>Go to the market</a></div>
      </div>
      {gnome && <LiveGnome traits={traits} className="picture" />}
    </div>
  )
}

/** Asks the relay realm about any recent Bitcoin transaction, without a wallet. */
function CheckAny() {
  const { relay } = useChain()
  const [typed, setTyped] = useState("")
  const [result, setResult] = useState<Answer | null>(null)
  const [wrong, setWrong] = useState<{ expr: string; answer: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const txid = typed.trim().toLowerCase()
  const valid = HEX64.test(txid)

  const clear = () => {
    setResult(null)
    setWrong(null)
    setError(null)
  }
  const change = (value: string) => {
    setTyped(value)
    clear()
  }
  const attempt = (job: () => Promise<void>) => async () => {
    setError(null)
    try {
      await job()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const [check, checking] = usePending(attempt(async () => {
    clear()
    setResult(await askRelay(txid))
  }))
  const [pick, picking] = usePending(attempt(async () => {
    if (relay) change(await recentTx(relay.lowest, relay.tip))
  }))
  const [tamper, tampering] = usePending(attempt(async () => {
    if (result) setWrong(await askWrong(result))
  }))
  const yes = result?.answer === result?.txid
  const busy = checking || picking || tampering

  return (
    <section className="card pad stack" style={{ gap: 20 }}>
      <form className="stack tight check-any" onSubmit={(e) => { e.preventDefault(); if (valid && !busy) check() }}>
        <label className="label" htmlFor="txid">Bitcoin testnet4 transaction</label>
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <div className="input" style={{ flex: 1, minWidth: 0 }}><input id="txid" className="mono" placeholder="Paste a transaction id" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => change(e.target.value)} /></div>
          <Action type="submit" style={{ height: 44 }} busy={checking} disabled={!relay || !valid || busy}>Check</Action>
        </div>
        {typed.trim() && !valid ? <p className="warn small" role="status">A transaction id is 64 letters and digits, from 0 to 9 and a to f.</p>
          : <p className="quiet small">It has to be in one of the recent blocks Gno.land holds. <button type="button" className="plain-link" disabled={!relay || busy} onClick={pick}>{picking ? "Looking for one" : "Use a recent one"}</button></p>}
      </form>
      <div className="stack check-any" aria-live="polite">
        {error && <p className="note bad">{error}</p>}
        {result && yes && (
          <>
            <Said ok title="Yes, Bitcoin contains it">Gno.land found <Ext href={`${explorerFor(BITCOIN)}/tx/${result.txid}`}>it</Ext> in block {num(result.question.height)}. Asking cost nothing, and nothing was signed.</Said>
            {!wrong ? <div><Action className="line" busy={tampering} disabled={busy} onClick={tamper}>Change one digit and ask again</Action></div>
              : wrong.answer === "" ? <Said ok title="Now Gno.land says no">{result.question.proof ? "One digit of the proof was changed" : "The payment’s place in the block was changed"}, so it no longer fits the block.</Said>
              : <Said title="Gno.land still said yes">That should not happen. Please report it on GitHub.</Said>}
          </>
        )}
        {result && !yes && (
          <Said title="Gno.land can’t confirm it">{result.confirmations === 0 ? `Block ${num(result.question.height)} is too old for the relay, or has too little work on top of it yet.` : `The proof doesn’t fit the block ${num(result.question.height)} that Gno.land holds.`}</Said>
        )}
        {result && (
          <details>
            <summary>See the question and the answer</summary>
            <div className="stack"><Query expr={result.expr} answer={result.answer} what="the question" />{wrong && <Query expr={wrong.expr} answer={wrong.answer} what="the changed question" />}</div>
          </details>
        )}
      </div>
    </section>
  )
}

function Said({ ok, title, children }: { ok?: boolean; title: string; children: ReactNode }) {
  return <div className={ok ? "note said" : "note warm"}>{ok ? <CheckIcon className="good" /> : <XIcon className="warn" />}<div><b>{title}</b><p>{children}</p></div></div>
}

/** The call the browser made. Long values are cut for reading; the button copies the whole command. */
function Query({ expr, answer, what }: { expr: string; answer: string; what: string }) {
  const shown = expr.replace(/"([0-9a-f]{48,})"/g, (_, hex: string) => `"${hex.slice(0, 20)}…${hex.slice(-20)}"`)
  return (
    <div className="code">
      <CopyButton className="line sm" text={`gnokey query vm/qeval -remote ${CONFIG.rpc} -data '${CONFIG.relay}.${expr}'`} what={what} />
      <pre tabIndex={0} aria-label={what} className="wraps">{shown}{"\n"}<em>answers </em>{answer ? `"${answer}"` : "nothing"}</pre>
    </div>
  )
}
