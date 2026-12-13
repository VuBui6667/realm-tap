import { useCallback, useEffect, useRef, useState } from "react"
import { CheckIcon, PlayIcon, RotateCcwIcon, ShieldCheckIcon, ShieldXIcon, XIcon } from "lucide-react"
import { CopyIconButton } from "@/components/copy-button"
import { SponsorMintButton } from "@/components/sponsor-mint-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useChain } from "@/hooks/use-chain"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { num, short } from "@/lib/format"
import { qevalJSON, qevalString, qevalUint } from "@/lib/gno"
import {
  HEX64,
  checkPow,
  getBlockHash,
  getBlockTxs,
  getHeader,
  getMerkleProof,
  getRawTx,
  getTx,
  merkleClimb,
  type BtcTx,
  type Header,
  type MerkleStep,
  type PowCheck,
} from "@/lib/proof"
import type { Gnome, Invoice } from "@/lib/types"
import { cn } from "@/lib/utils"

const NETWORK = "bitcoin-testnet4"
const explorer = explorerFor(NETWORK)
const svgSrc = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
const realmName = (pkg: string) => pkg.replace(/^gno\.land\/r\/g1[a-z0-9]{38}\//, "")

export function ReplayPage() {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex max-w-[760px] flex-col gap-3">
        <Badge className="w-fit bg-good-wash text-good">Start here · no wallet, no bitcoin needed</Badge>
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight sm:text-[32px]">Watch a bitcoin payment get proven on Gno</h1>
        <p className="text-[15px] text-muted-foreground">
          A realm on Gno.land can’t see Bitcoin. Realm Tap gives it a light client: block headers whose proof-of-work the realm checks
          itself, and Merkle proofs that put a transaction inside one of them. Below, replay a real payment step by step, with each check
          redone in your browser, then ask the relay realm about any recent Bitcoin transaction, live. Or let us pay for a gnome and
          follow a new payment from the first call to the mint.
        </p>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="#/replay" onClick={(e) => { e.preventDefault(); document.getElementById("replay-h")?.scrollIntoView({ behavior: "smooth" }) }} size="sm">
            Replay a payment
          </ButtonLink>
          <ButtonLink href="#/replay" onClick={(e) => { e.preventDefault(); document.getElementById("live-h")?.scrollIntoView({ behavior: "smooth" }) }} size="sm" variant="outline">
            Ask the realm live
          </ButtonLink>
          <ButtonLink href="#/replay" onClick={(e) => { e.preventDefault(); document.getElementById("sponsor-h")?.scrollIntoView({ behavior: "smooth" }) }} size="sm" variant="outline">
            Watch a new one, live
          </ButtonLink>
        </div>
      </header>
      <Replay />
      <LiveCheck />
      <SponsoredMint />
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Replay: one paid btcpay invoice, from the realm's request to the payout.

type Story = {
  invoice: Invoice
  gnome: Gnome | null
  tx: BtcTx
  header: Header
  blockHash: string
  pow: PowCheck
  merkle: { root: string; steps: MerkleStep[]; position: number }
}

async function loadStory(invoice: Invoice, gnomes: Gnome[]): Promise<Story> {
  if (!HEX64.test(invoice.paid_tx)) throw new Error("this invoice has no payment on record")
  const tx = await getTx(NETWORK, invoice.paid_tx)
  const blockHash = tx.status.block_hash ?? ""
  if (!HEX64.test(blockHash)) throw new Error("the payment isn’t in a block")
  const [header, proof] = await Promise.all([getHeader(NETWORK, blockHash), getMerkleProof(NETWORK, invoice.paid_tx)])
  const [pow, climb] = await Promise.all([checkPow(header, blockHash), merkleClimb(invoice.paid_tx, proof.merkle, proof.pos)])
  return {
    invoice,
    gnome: gnomes.find((g) => g.invoice === invoice.id) ?? null,
    tx,
    header,
    blockHash,
    pow,
    merkle: { ...climb, position: proof.pos },
  }
}

const STEPS = 5
const STEP_MS = 1400

function Replay() {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null)
  const [gnomes, setGnomes] = useState<Gnome[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [story, setStory] = useState<Story | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shown, setShown] = useState(0)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    let stop = false
    Promise.all([
      qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("paid", 12)'),
      qevalJSON<Gnome[]>(CONFIG.gnomes, "GnomesJSON(48)").catch(() => [] as Gnome[]),
    ])
      .then(([paid, g]) => {
        if (stop) return
        const usable = paid.filter((i) => HEX64.test(i.paid_tx)).slice(0, 6)
        setInvoices(usable)
        setGnomes(g)
        setSelected(usable[0]?.id ?? null)
      })
      .catch((e) => !stop && setError((e as Error).message))
    return () => {
      stop = true
    }
  }, [])

  useEffect(() => {
    const invoice = invoices?.find((i) => i.id === selected)
    if (!invoice) return
    let stop = false
    setStory(null)
    setError(null)
    setShown(0)
    setPlaying(false)
    loadStory(invoice, gnomes)
      .then((s) => !stop && (setStory(s), setPlaying(true)))
      .catch((e) => !stop && setError((e as Error).message))
    return () => {
      stop = true
    }
  }, [selected, invoices, gnomes])

  // Reveal one step at a time while playing.
  useEffect(() => {
    if (!playing || !story) return
    if (shown >= STEPS) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 300 : STEP_MS)
    return () => clearTimeout(timer)
  }, [playing, shown, story])

  const replay = () => {
    setShown(0)
    setPlaying(true)
  }

  return (
    <section aria-labelledby="replay-h" className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-[680px] flex-col gap-1">
          <h2 id="replay-h" className="text-xl font-semibold tracking-tight">1. Replay a real payment</h2>
          <p className="text-sm text-muted-foreground">
            Each of these was paid with testnet4 bitcoin from an ordinary wallet, and the realm settled it once the relay could prove it.
          </p>
        </div>
        <div className="flex gap-2">
          {story && (shown >= STEPS ? (
            <Button variant="outline" size="sm" onClick={replay}><RotateCcwIcon />Play again</Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => { setPlaying(false); setShown(STEPS) }}>Show all steps</Button>
          ))}
        </div>
      </div>

      {invoices === null && !error ? (
        <Skeleton className="h-9 w-80" />
      ) : invoices && invoices.length > 0 ? (
        <div role="radiogroup" aria-label="Payment to replay" className="flex flex-wrap gap-2">
          {invoices.map((inv) => {
            const g = gnomes.find((x) => x.invoice === inv.id)
            const on = inv.id === selected
            return (
              <button
                key={inv.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setSelected(inv.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors",
                  on ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {g ? `Sats Gnome #${g.id}` : inv.memo.startsWith("name ") ? `Name “${inv.memo.slice(5)}”` : inv.memo || `Invoice ${inv.id}`}
                <span className={cn("tabular-nums", on ? "text-background/70" : "text-muted-foreground")}>{num(inv.sats)} sats</span>
              </button>
            )
          })}
        </div>
      ) : null}

      {error && <p className="text-sm text-destructive">Couldn’t load the payment: {error}. mempool.space or the Gno.land RPC may be busy; reload to try again.</p>}

      <ol className="flex flex-col">
        <Step n={1} shown={shown} story={story} title="A realm asks for bitcoin" source="Read from Gno: btcpay">
          {story && <StepInvoice story={story} />}
        </Step>
        <Step n={2} shown={shown} story={story} title="Someone pays from an ordinary Bitcoin wallet" source="Bitcoin data from mempool.space">
          {story && <StepPayment story={story} />}
        </Step>
        <Step n={3} shown={shown} story={story} title={story ? `Miners put it in block ${num(story.tx.status.block_height ?? 0)}` : "Miners put it in a block"} source="Checked in your browser">
          {story && <StepPow story={story} />}
        </Step>
        <Step n={4} shown={shown} story={story} title="The transaction is inside that block" source="Checked in your browser">
          {story && <StepMerkle story={story} />}
        </Step>
        <Step n={5} shown={shown} story={story} title="The realm checks the same proof and pays out" source="Read from Gno" last>
          {story && <StepSettled story={story} />}
        </Step>
      </ol>
    </section>
  )
}

function Step({ n, shown, story, title, source, last, children }: {
  n: number
  shown: number
  story: Story | null
  title: string
  source: string
  last?: boolean
  children: React.ReactNode
}) {
  const visible = story !== null && shown >= n
  const active = story !== null && shown === n - 1
  return (
    <li className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-4">
      <div className="flex flex-col items-center">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums transition-colors duration-300",
            visible ? "border-good bg-good text-white" : active ? "border-brand text-brand-ink" : "text-muted-foreground",
          )}
          aria-hidden="true"
        >
          {visible ? <CheckIcon className="size-4" /> : n}
        </span>
        {!last && <span className={cn("w-px flex-1 transition-colors duration-300", visible ? "bg-good/50" : "bg-border")} aria-hidden="true" />}
      </div>
      <div className={cn("flex min-w-0 flex-col gap-3", last ? "pb-0" : "pb-7")}>
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className={cn("text-base font-semibold", !visible && "text-muted-foreground")}>{title}</h3>
          {visible && <span className="text-xs text-muted-foreground">{source}</span>}
        </div>
        {visible ? (
          <div className="animate-in fade-in-0 slide-in-from-top-1 duration-500">{children}</div>
        ) : active || story === null ? (
          <Skeleton className="h-16 max-w-[720px]" />
        ) : null}
      </div>
    </li>
  )
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className={cn("flex items-start gap-2 text-sm", ok ? "text-good" : "text-destructive")}>
      {ok ? <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <XIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </p>
  )
}

function Field({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 text-sm break-all", mono && "font-mono text-[13px]")}>{children}</dd>
    </div>
  )
}

const Panel = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <Card className={cn("max-w-[760px] gap-3 px-4 py-4 shadow-none sm:px-5", className)}>{children}</Card>
)

function StepInvoice({ story }: { story: Story }) {
  const inv = story.invoice
  const bump = inv.sats - inv.asked_sats
  return (
    <Panel>
      <p className="text-sm">
        The <span className="font-mono text-[13px]">{realmName(inv.merchant_pkg)}</span> realm called <span className="font-mono text-[13px]">btcpay.Open</span>:
        invoice #{inv.id}, pay <span className="font-semibold tabular-nums">{num(inv.sats)} sats</span> to its Bitcoin address within a window of blocks.
      </p>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Pay to" mono>{inv.address}</Field>
        <Field label="Amount">{num(inv.sats)} sats</Field>
        <Field label="Window">blocks {num(inv.after + 1)}–{num(inv.deadline)}</Field>
      </dl>
      {bump > 0 && (
        <p className="text-xs text-muted-foreground">
          The realm asked {num(inv.asked_sats)}; btcpay added {bump} sat{bump === 1 ? "" : "s"} so that no other open invoice to this address has the same amount. The amount is how a payment finds its invoice, so the payer needs no memo.
        </p>
      )}
    </Panel>
  )
}

function StepPayment({ story }: { story: Story }) {
  const { tx, invoice } = story
  const paid = tx.vout.filter((o) => o.scriptpubkey_address === invoice.address).reduce((s, o) => s + o.value, 0)
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="text-muted-foreground">Transaction</span>
        <a href={`${explorer}/tx/${tx.txid}`} target="_blank" rel="noopener noreferrer" className="font-mono text-[13px] underline underline-offset-4">{short(tx.txid, 10)}</a>
        <CopyIconButton text={tx.txid} what="Transaction id" />
      </div>
      <ul className="flex flex-col divide-y rounded-lg border text-sm">
        {tx.vout.slice(0, 6).map((o, i) => {
          const ours = o.scriptpubkey_address === invoice.address
          return (
            <li key={i} className={cn("flex items-center justify-between gap-3 px-3 py-2", ours && "bg-good-wash")}>
              <span className="min-w-0 truncate font-mono text-[13px]">{o.scriptpubkey_address ?? o.scriptpubkey_type}</span>
              <span className={cn("shrink-0 tabular-nums", ours && "font-semibold text-good")}>{num(o.value)} sats</span>
            </li>
          )
        })}
        {tx.vout.length > 6 && <li className="px-3 py-2 text-xs text-muted-foreground">and {tx.vout.length - 6} more outputs</li>}
      </ul>
      <Check ok={paid === invoice.sats}>
        Outputs to the invoice’s address add up to {num(paid)} sats, exactly the {num(invoice.sats)} the invoice asks for.
      </Check>
    </Panel>
  )
}

function StepPow({ story }: { story: Story }) {
  const { header, pow, blockHash } = story
  const fields = [
    { label: "Version", value: `0x${header.version.toString(16)}` },
    { label: "Previous block", value: short(header.prev, 10), mono: true },
    { label: "Merkle root", value: short(header.merkleRoot, 10), mono: true },
    { label: "Time", value: new Date(header.time * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC" },
    { label: "Bits (difficulty)", value: `0x${header.bits.toString(16)}`, mono: true },
    { label: "Nonce", value: num(header.nonce) },
  ]
  return (
    <Panel>
      <p className="text-sm text-muted-foreground">
        A Bitcoin block header is 80 bytes. Your browser just hashed them with SHA-256, twice, like a miner does.
      </p>
      <pre className="overflow-x-auto rounded-lg bg-muted px-3 py-2.5 font-mono text-[12px] leading-relaxed break-all whitespace-pre-wrap">{header.hex}</pre>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {fields.map((f) => <Field key={f.label} label={f.label} mono={f.mono}>{f.value}</Field>)}
      </dl>
      <dl className="grid grid-cols-1 gap-2">
        <Field label="SHA-256(SHA-256(header))" mono>{pow.hash}</Field>
        <Field label="Target the bits allow" mono>{pow.target}</Field>
      </dl>
      <Check ok={pow.hashMatches}>The hash is this block’s id on mempool.space ({short(blockHash, 6)}).</Check>
      <Check ok={pow.meetsTarget}>
        The hash is below the target: it starts with {pow.zeros} zero bits where {pow.targetZeros} are needed. Finding such a nonce is the
        proof-of-work; checking it takes one hash.
      </Check>
      <p className="text-xs text-muted-foreground">
        The relay realm runs these checks in Gno for every header, plus Bitcoin’s difficulty and timestamp rules, and keeps the chain with the most work.
      </p>
    </Panel>
  )
}

function StepMerkle({ story }: { story: Story }) {
  const { merkle, header, tx } = story
  return (
    <Panel>
      <p className="text-sm text-muted-foreground">
        A header commits to all its transactions through one hash, the Merkle root. A proof is the {merkle.steps.length} sibling hash{merkle.steps.length === 1 ? "" : "es"} on the way up from this
        transaction (position {num(merkle.position)} in the block); your browser hashed them in pairs.
      </p>
      <ol className="flex flex-col gap-1.5 font-mono text-[12px]">
        <li className="flex flex-wrap gap-x-2"><span className="text-muted-foreground">tx</span><span className="break-all">{short(tx.txid, 12)}</span></li>
        {merkle.steps.map((s, i) => (
          <li key={i} className="flex flex-wrap gap-x-2">
            <span className="text-muted-foreground">↑ {s.side === "left" ? "sibling ⊕ node" : "node ⊕ sibling"}</span>
            <span className="break-all">{short(s.result, 12)}</span>
          </li>
        ))}
      </ol>
      <Check ok={merkle.root === header.merkleRoot}>
        The climb ends at {short(merkle.root, 8)}, the Merkle root in the header from step 3. The transaction is in that block.
      </Check>
    </Panel>
  )
}

function StepSettled({ story }: { story: Story }) {
  const { invoice, gnome } = story
  const [png, setPng] = useState(true)
  return (
    <Panel className="flex-row flex-wrap items-start gap-5">
      {gnome && (
        <a href="#/gnomes" className="shrink-0" aria-label={`Sats Gnome #${gnome.id} in the gallery`}>
          <img
            src={png ? `gnomes/${gnome.id}.png` : svgSrc(gnome.svg)}
            onError={() => setPng(false)}
            alt={`Sats Gnome #${gnome.id}, whose look comes from the paying transaction`}
            className="size-28 rounded-lg border bg-muted object-cover"
          />
        </a>
      )}
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
        <p className="text-sm">
          A relay bot sent the raw transaction and its Merkle proof to btcpay. The realm parsed the transaction itself, asked the relay
          realm to verify the proof against the header it had checked, and saw enough confirmations of work. Then it marked invoice #{invoice.id} paid
          {gnome ? <>, and the gnomes realm minted <span className="font-semibold">Sats Gnome #{gnome.id}</span>, drawn from this transaction’s hash</> : null}.
        </p>
        <Check ok={invoice.status === "paid"}>btcpay says invoice #{invoice.id} is <span className="font-mono">{invoice.status}</span>.</Check>
        <Check ok={invoice.paid_tx === story.tx.txid}>The payment it recorded is the transaction above, in block {num(invoice.paid_height)}.</Check>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={`${gnowebUrl(CONFIG.btcpay)}:${invoice.id}`} target="_blank" rel="noopener noreferrer" variant="outline" size="sm">Invoice on gnoweb</ButtonLink>
          {gnome && <ButtonLink href={`${gnowebUrl(CONFIG.gnomes)}:${gnome.id}`} target="_blank" rel="noopener noreferrer" variant="outline" size="sm">Gnome on gnoweb</ButtonLink>}
        </div>
        <p className="text-xs text-muted-foreground">
          The relay keeps only the last day or so of headers, so it can no longer re-check this older payment. It can check a recent one right now: try it below.
        </p>
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------------------------------------
// Live check: the relay realm verifies a recent Bitcoin transaction, read-only, no wallet.

type LiveResult = {
  txid: string
  height: number
  blockHash: string
  position: number
  siblings: number
  confirmations: number
  expr: string
  answer: string
  tampered?: { expr: string; answer: string; what: string }
}

/** Raw transactions go into the query whole; keep them small enough for one RPC call. */
const MAX_RAW_HEX = 16_000

function exprFor(raw: string, height: number, proof: string, position: number) {
  return `VerifyRawTx("${raw}", ${height}, "${proof}", ${position}, 1)`
}

async function verifyLive(txid: string): Promise<LiveResult> {
  const tx = await getTx(NETWORK, txid)
  const height = tx.status.block_height
  const blockHash = tx.status.block_hash ?? ""
  if (!tx.status.confirmed || !height || !HEX64.test(blockHash)) throw new Error("that transaction isn’t in a block yet")
  const [raw, proof] = await Promise.all([getRawTx(NETWORK, txid), getMerkleProof(NETWORK, txid)])
  if (raw.length > MAX_RAW_HEX) throw new Error("that transaction is too large to send in one query; pick a smaller one")
  const proofHex = proof.merkle.join("")
  const expr = exprFor(raw, height, proofHex, proof.pos)
  const [answer, confirmations] = await Promise.all([
    qevalString(CONFIG.relay, expr),
    qevalUint(CONFIG.relay, `Confirmations(${height}, "${blockHash}")`).catch(() => 0),
  ])
  return { txid, height, blockHash, position: proof.pos, siblings: proof.merkle.length, confirmations, expr, answer }
}

/** The same question with one hex digit of the proof changed (or the wrong position, for a one-transaction block). */
async function verifyTampered(r: LiveResult, raw: string, proofHex: string): Promise<LiveResult["tampered"]> {
  let expr: string
  let what: string
  if (proofHex.length > 0) {
    const last = proofHex.at(-1) === "0" ? "1" : "0"
    expr = exprFor(raw, r.height, proofHex.slice(0, -1) + last, r.position)
    what = "one hex digit of the Merkle proof changed"
  } else {
    expr = exprFor(raw, r.height, proofHex, r.position + 1)
    what = "the transaction’s position in the block changed"
  }
  return { expr, answer: await qevalString(CONFIG.relay, expr), what }
}

async function pickRecentTx(low: number, tip: number): Promise<string> {
  // A block inside the relay's window that already has confirmations of work: on testnet4 the
  // newest blocks are often minimum-difficulty ones, which count for next to nothing.
  const top = tip - 1
  const bottom = Math.max(low + 10, top - 120)
  for (let attempt = 0; attempt < 6; attempt++) {
    const height = bottom + Math.floor(Math.random() * (top - bottom + 1))
    const hash = await getBlockHash(NETWORK, height)
    if ((await qevalUint(CONFIG.relay, `Confirmations(${height}, "${hash}")`).catch(() => 0)) < 1) continue
    const txs = await getBlockTxs(NETWORK, hash)
    const small = txs.filter((t) => t.size * 2 <= MAX_RAW_HEX && HEX64.test(t.txid))
    const pool = small.filter((t) => !t.vin[0]?.is_coinbase)
    // Many testnet4 blocks hold only their coinbase, whose proof is empty: look for a fuller block first.
    if (pool.length === 0 && attempt < 5) continue
    const pick = (pool.length ? pool : small)[Math.floor(Math.random() * (pool.length || small.length))]
    if (pick) return pick.txid
  }
  throw new Error("couldn’t find a small transaction in recent blocks")
}

function LiveCheck() {
  const { relay } = useChain()
  const [result, setResult] = useState<LiveResult | null>(null)
  const [busy, setBusy] = useState<"pick" | "paste" | "tamper" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pasted, setPasted] = useState("")
  const last = useRef<{ raw: string; proof: string } | null>(null)

  const run = useCallback(async (how: "pick" | "paste", txid?: string) => {
    if (!relay) return
    setBusy(how)
    setError(null)
    try {
      const id = txid ?? (await pickRecentTx(relay.lowest, relay.tip))
      const r = await verifyLive(id)
      const m = r.expr.match(/^VerifyRawTx\("([0-9a-f]+)", \d+, "([0-9a-f]*)"/)
      last.current = m ? { raw: m[1], proof: m[2] } : null
      setResult(r)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }, [relay])

  const tamper = async () => {
    if (!result || !last.current) return
    setBusy("tamper")
    try {
      const t = await verifyTampered(result, last.current.raw, last.current.proof)
      setResult({ ...result, tampered: t })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const pastedTxid = pasted.trim().toLowerCase()
  const pasteValid = HEX64.test(pastedTxid)
  const proven = result !== null && result.answer === result.txid
  const held = relay ? `${num(relay.lowest)}–${num(relay.tip)}` : "…"

  return (
    <section aria-labelledby="live-h" className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex max-w-[720px] flex-col gap-1">
        <h2 id="live-h" className="text-xl font-semibold tracking-tight">2. Ask the realm yourself, live</h2>
        <p className="text-sm text-muted-foreground">
          The relay realm on {CONFIG.place} holds testnet4 blocks {held}. Pick any transaction in them: your browser fetches its raw bytes and
          Merkle proof from mempool.space and asks the realm, in a read-only query that costs nothing, whether Bitcoin contains it.
        </p>
      </div>

      <Card className="max-w-[860px] gap-4 px-4 py-5 shadow-none sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => run("pick")} loading={busy === "pick"} disabled={!relay || busy !== null}>
            <PlayIcon />Check a random recent transaction
          </Button>
          <span className="text-sm text-muted-foreground">or</span>
          <form
            className="flex min-w-0 flex-[1_1_300px] gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (pasteValid) run("paste", pastedTxid)
            }}
          >
            <Input
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Paste a testnet4 txid"
              aria-label="Testnet4 transaction id"
              aria-invalid={pasted.trim() !== "" && !pasteValid}
              className="min-w-0 flex-1 font-mono text-[13px]"
              spellCheck={false}
              autoComplete="off"
            />
            <Button type="submit" variant="outline" loading={busy === "paste"} disabled={!relay || !pasteValid || busy !== null}>Check</Button>
          </form>
        </div>
        {pasted.trim() !== "" && !pasteValid && <p className="text-xs text-muted-foreground">A txid is 64 hex characters.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {result && (
          <div className="flex flex-col gap-4 border-t pt-4" aria-live="polite">
            <div className={cn("flex items-start gap-3 rounded-lg px-4 py-3", proven ? "bg-good-wash" : "bg-destructive/10")}>
              {proven ? <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-good" aria-hidden="true" /> : <ShieldXIcon className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />}
              <div className="flex min-w-0 flex-col gap-1">
                <p className={cn("font-semibold", proven ? "text-good" : "text-destructive")}>
                  {proven ? "The realm says yes: this transaction is in Bitcoin." : "The realm said no."}
                </p>
                <p className="text-sm text-muted-foreground">
                  {proven ? (
                    <>Block {num(result.height)}, position {num(result.position)}, {result.siblings} Merkle step{result.siblings === 1 ? "" : "s"}; the block has {result.confirmations} confirmation{result.confirmations === 1 ? "" : "s"} counted by work.</>
                  ) : result.confirmations === 0 ? (
                    <>Block {num(result.height)} isn’t on the relay’s chain with any work yet (or has been pruned). Try a deeper block.</>
                  ) : (
                    <>The proof didn’t check out against the header the realm holds for block {num(result.height)}.</>
                  )}
                </p>
                <a href={`${explorer}/tx/${result.txid}`} target="_blank" rel="noopener noreferrer" className="w-fit font-mono text-[13px] break-all underline underline-offset-4">{result.txid}</a>
              </div>
            </div>

            <Query label="The query your browser sent" pkg={CONFIG.relay} expr={result.expr} answer={result.answer} />

            {proven && (
              result.tampered ? (
                <div className="flex flex-col gap-2">
                  <Check ok={result.tampered.answer === ""}>
                    {result.tampered.answer === ""
                      ? <>Same question with {result.tampered.what}: the realm refuses (it answers with an empty string).</>
                      : <>Same question with {result.tampered.what}: the realm still answered {short(result.tampered.answer, 8)}.</>}
                  </Check>
                  <Query label="The tampered query" pkg={CONFIG.relay} expr={result.tampered.expr} answer={result.tampered.answer} />
                </div>
              ) : (
                <div>
                  <Button variant="outline" size="sm" onClick={tamper} loading={busy === "tamper"} disabled={busy !== null}>
                    Now tamper with the proof
                  </Button>
                </div>
              )
            )}
          </div>
        )}
      </Card>
      <p className="max-w-[720px] text-xs text-muted-foreground">
        The same call is how btcpay, the swap and the wall prove payments, inside a transaction instead of a query. Anyone can run the query
        with <span className="font-mono">gnokey query vm/qeval</span>; nothing here signs or spends.
      </p>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------
// The replay is a payment that already happened; this starts a new one the visitor can follow.

function SponsoredMint() {
  return (
    <section aria-labelledby="sponsor-h" className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex max-w-[720px] flex-col gap-1">
        <h2 id="sponsor-h" className="text-xl font-semibold tracking-tight">3. Watch a new payment, start to finish</h2>
        <p className="text-sm text-muted-foreground">
          We order a Sats Gnome on Gno.land and pay its exact amount on testnet4 from our own wallet. A page then follows it live:
          the Bitcoin block, the relay checking that block’s header, btcpay proving the payment, and the gnome it mints. It waits for
          one testnet4 block, usually 10 to 30 minutes, and the link keeps working, so you can leave and come back. One per visitor a day.
        </p>
      </div>
      <div>
        <SponsorMintButton variant="default" />
      </div>
    </section>
  )
}

function Query({ label, pkg, expr, answer }: { label: string; pkg: string; expr: string; answer: string }) {
  // Long raw transactions and proofs are cut in the middle for reading; the copy button gives the whole call.
  const shown = expr.replace(/"([0-9a-f]{48,})"/g, (_, h: string) => `"${h.slice(0, 20)}…${h.slice(-20)}"`)
  const full = `gnokey query vm/qeval -remote ${CONFIG.rpc} -data '${pkg}.${expr}'`
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <CopyIconButton text={full} what="gnokey command" />
      </div>
      <pre className="overflow-x-auto rounded-lg bg-muted px-3 py-2.5 font-mono text-[12px] leading-relaxed break-all whitespace-pre-wrap">
        <span className="text-muted-foreground">{realmName(pkg)}.</span>{shown}
        {"\n"}<span className="text-muted-foreground">→ </span>{answer === "" ? '""' : `"${answer}"`}
      </pre>
    </div>
  )
}
