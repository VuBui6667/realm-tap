import { useEffect, useMemo, useState, type ReactNode } from "react"
import { CopyButton } from "@/components/copy-button"
import { Ext, Lines, Pager, Tabs, usePages } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { btcpayPrompt } from "@/lib/btcpay-prompt"
import { CONFIG, gnowebUrl, NETWORKS, REPO } from "@/lib/config"
import { num, shortAddress } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import type { Invoice } from "@/lib/types"

type Kind = "realm" | "app" | "ai"
/** Links such as #/build/app open a tab; #/build/live and #/build/rules scroll to a part below the tabs. */
const TAB_OF: Record<string, Kind> = { realm: "realm", app: "app", tools: "app", ai: "ai" }

const OPEN = `import "${CONFIG.btcpay}"

func Buy(cur realm, item string) uint64 {
	id := btcpay.Open(cross(cur), "tb1q…", 5_000, "item "+item, 1)
	orders.Set(itoa(id), item)
	return id
}`

const DELIVER = `func Deliver(cur realm, id uint64) {
	if !btcpay.IsPaid(id) {
		panic("not paid yet")
	}
	// hand over orders[id]
}`

const SDK_OPEN = CONFIG.network === "onyx"
  ? `import { BtcPay, ONYX } from "@realmtap/btcpay"

const pay = new BtcPay(ONYX)`
  : `import { BtcPay } from "@realmtap/btcpay"

const pay = new BtcPay()`

const APP_OPEN = `${SDK_OPEN}
const id = await pay.openWithAdena(window.adena, {
  btcAddress: "tb1q…", sats: 5_000, memo: "order 42",
})
location.href = pay.checkoutUrl(id)`

const APP_WATCH = `pay.watch(id, (invoice) => {
  if (invoice.status === "paid") deliver(invoice)
})`

const MCP = "claude mcp add btcpay -- node /path/to/realm-tap/mcp/server.ts"

const checkoutBase = () => `${window.location.origin}${window.location.pathname}?network=${CONFIG.network}`

function Code({ text, what }: { text: string; what: string }) {
  return (
    <div className="code">
      <CopyButton className="line sm" text={text} what={what} />
      <pre tabIndex={0} aria-label={what}>{text.split("\n").map((line, i) => <span key={i}>{i > 0 && "\n"}{/^\s*\/\//.test(line) ? <em>{line}</em> : line}</span>)}</pre>
    </div>
  )
}

function Step({ title, text, action, children }: { title: string; text: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="guide">
      <div className="stack tight"><h2>{title}</h2><p className="quiet">{text}</p>{action && <div>{action}</div>}</div>
      {children}
    </section>
  )
}

export function BuildPage({ section }: { section?: string }) {
  const [kind, setKind] = useState<Kind>(TAB_OF[section ?? ""] ?? "realm")
  const { invoices, failed } = useInvoices()
  const ready = invoices !== null || failed
  useEffect(() => {
    if (section && TAB_OF[section]) setKind(TAB_OF[section])
  }, [section])
  // Wait for the list above it to have its height before scrolling to it.
  useEffect(() => {
    if (ready && (section === "live" || section === "rules" || section === "reference")) document.getElementById(section)?.scrollIntoView({ block: "start" })
  }, [section, ready])
  return (
    <main>
      <div className="page-head with-tabs">
        <div><h1>Take bitcoin in your app</h1><p className="quiet large">Ask for an amount. Your customer pays from a Bitcoin wallet. You read one answer: paid, or not yet.</p></div>
        <Tabs label="Where your code runs" value={kind} onChange={setKind} options={[{ value: "realm", label: "Gno realm" }, { value: "app", label: "Web app" }, { value: "ai", label: "With an AI" }]} />
      </div>
      <div>
        {kind === "realm" && <RealmGuide latest={invoices?.[0]?.id} />}
        {kind === "app" && <AppGuide />}
        {kind === "ai" && <AiGuide />}
      </div>
      <section className="guide" id="rules">
        <h2>Before you ship</h2>
        <dl className="facts left">
          <dt>Amount</dt><dd>Show the invoice’s sats, not your price. It can be a few sats more, so no two invoices match.</dd>
          <dt>Deadline</dt><dd>About 2 hours, or 12 Bitcoin blocks.</dd>
          <dt>Trust</dt><dd>Anyone can open an invoice. Accept only ids that your app opened.</dd>
          <dt>Confirmations</dt><dd>1 is enough for a small sale: one BTC invoice takes at most 10,000 sats. Ask for more, up to 6, when you sell a lot at once.</dd>
        </dl>
      </section>
      <section className="guide" id="live">
        <div className="stack tight"><h2>Invoices on chain</h2><p className="quiet">The newest ones btcpay holds on {CONFIG.place}, from every app that uses it.</p></div>
        <Invoices invoices={invoices} failed={failed} />
      </section>
      <div className="row" id="reference"><Ext className="btn line" href={`${REPO}/blob/main/docs/INTEGRATING.md`}>Full reference on GitHub</Ext><Ext className="btn ghost" href={gnowebUrl(CONFIG.btcpay)}>btcpay on gnoweb</Ext></div>
    </main>
  )
}

function RealmGuide({ latest }: { latest?: number }) {
  const [elsewhere, setElsewhere] = useState<number | null>(null)
  // Nobody paid this way on mainnet yet: show one from the testnet instead.
  useEffect(() => {
    if (latest !== undefined || CONFIG.network === "onyx") return
    let live = true
    qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("paid", 1)', NETWORKS.onyx.rpc).then((i) => live && setElsewhere(i[0]?.id ?? null), () => undefined)
    return () => {
      live = false
    }
  }, [latest])
  const example = latest !== undefined ? <a className="btn line" href={`#/pay/${latest}`}>See the checkout</a>
    : elsewhere !== null && <a className="btn line" href={`?network=onyx#/pay/${elsewhere}`}>See one on the testnet</a>
  return (
    <>
      <Step title="1. Open an invoice" text="Give your address, the price in sats, a note and how many confirmations you want. Keep the id, so you know what it pays for."><Code text={OPEN} what="the code that opens an invoice" /></Step>
      <Step title="2. Send the customer to checkout" text="The page shows the QR code, the exact amount and the progress. You don’t build anything." action={example}><Code text={`${checkoutBase()}#/pay/<id>`} what="the checkout link" /></Step>
      <Step title="3. Deliver once it’s paid" text={<>btcpay never calls you back. Ask it when you need to know. <Ext href={gnowebUrl(CONFIG.btcnames)}>btcnames</Ext> is a small realm that sells names this way.</>}><Code text={DELIVER} what="the code that delivers" /></Step>
    </>
  )
}

function AppGuide() {
  return (
    <>
      <Step title="1. Open an invoice" text={<>The customer’s Adena wallet signs it. On a server, the SDK prints the command for your own key instead. It’s in the repository’s <Ext href={`${REPO}/tree/main/sdk`}>sdk folder</Ext>.</>}><Code text={APP_OPEN} what="the code that opens an invoice" /></Step>
      <Step title="2. Wait for “paid”" text="It checks every so often and calls you when the status changes."><Code text={APP_WATCH} what="the code that waits" /></Step>
    </>
  )
}

function AiGuide() {
  const prompt = useMemo(() => btcpayPrompt(checkoutBase()), [])
  return (
    <>
      <Step title="Give it one prompt" text="It has the interface, the rules and working examples. Paste it into any coding assistant and say what your app does.">
        <div className="stack">
          <div><CopyButton className="xl" text={prompt}>Copy the prompt</CopyButton></div>
          <details><summary>Read it first</summary><div><pre className="prompt" tabIndex={0}>{prompt}</pre></div></details>
        </div>
      </Step>
      <Step title="Or connect the MCP server" text={<>Your assistant can check invoices and prepare new ones. It never holds a key. It’s in the repository’s <Ext href={`${REPO}/tree/main/mcp`}>mcp folder</Ext>.</>}><Code text={MCP} what="the command" /></Step>
    </>
  )
}

/** btcpay's newest invoices, read again with the rest of the app's data. */
function useInvoices() {
  const { updatedAt } = useChain()
  const [invoices, setInvoices] = useState<Invoice[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("", 50)').then(
      (found) => {
        if (!live) return
        setInvoices(found.sort((a, b) => b.id - a.id))
        setFailed(false)
      },
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [updatedAt])
  return { invoices, failed }
}

const STATUS = { open: ["Waiting", "warn"], paid: ["Paid", "good"], expired: ["Expired", "quiet"] } as const

function Invoices({ invoices, failed }: { invoices: Invoice[] | null; failed: boolean }) {
  const pages = usePages(invoices ?? [], 5)
  if (!invoices) return failed ? <p className="quiet" role="alert">Gno.land isn’t answering this page. It tries again every 30 seconds.</p> : <Lines widths={["100%", "100%", "100%"]} label="Reading the invoices" />
  if (invoices.length === 0) return <p className="quiet">None yet on {CONFIG.place}.</p>
  return (
    <div className="card">
      <div className={pages.pages > 1 ? "rows-invoices" : undefined}>
        <table className="invoices">
          <thead><tr><th scope="col">Invoice</th><th scope="col">For</th><th scope="col" className="end">Sats</th><th scope="col" className="end">Status</th></tr></thead>
          <tbody>
            {pages.rows.map((i) => {
              const by = i.merchant_pkg ? i.merchant_pkg.replace(/\/v\d+$/, "").split("/").pop() : shortAddress(i.merchant)
              const [label, tone] = STATUS[i.status]
              return (
                <tr key={i.id}>
                  <th scope="row"><a className="link" href={`#/pay/${i.id}`}>{i.id}</a></th>
                  <td><span className="memo">{i.memo || by}</span>{i.memo && <span className="quiet small memo">{by}</span>}</td>
                  <td className="end">{num(i.sats)}</td>
                  <td className={`end ${tone}`}>{label}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Pager of={pages} unit="invoices" label="Pages of invoices" />
    </div>
  )
}
