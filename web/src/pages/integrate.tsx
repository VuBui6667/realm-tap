import { BotIcon, CheckIcon, CodeIcon, DownloadIcon, ExternalLinkIcon, ServerIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { copy, CopyIconButton } from "@/components/copy-button"
import { StatusBadge } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useChain } from "@/hooks/use-chain"
import { btcpayPrompt } from "@/lib/btcpay-prompt"
import { CONFIG, gnowebUrl } from "@/lib/config"
import { num, shortAddress } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import type { Invoice } from "@/lib/types"
import { cn } from "@/lib/utils"

const SECTIONS = [
  ["ai", "Let an AI do it"],
  ["realm", "In a Gno realm"],
  ["app", "In a web app or backend"],
  ["tools", "SDK and MCP server"],
  ["rules", "Rules to know"],
  ["reference", "Reference"],
  ["live", "Invoices on chain"],
] as const

const H2 = "scroll-mt-20 pt-8 text-[22px] font-semibold tracking-tight"
const STEP = "flex items-center gap-2.5 pt-2 text-base font-semibold"

const FLOW = [
  ["Your app", "asks for 5,000 sats"],
  ["The payer", "pays from any Bitcoin wallet"],
  ["Gno.land", "checks the payment itself"],
  ["Your app", "sees “paid” and delivers"],
]

const WORDS: [string, string][] = [
  ["Invoice", "One request for payment: where to pay, how much, and a short memo."],
  ["Merchant", "Whoever opened the invoice: your realm, or your app’s account."],
  ["Exact amount", "What the payer must send. Usually your price, sometimes a few sats more so that two invoices never share an amount."],
  ["Relay", "A realm that follows Bitcoin’s blocks, so Gno.land can check a payment without trusting anyone."],
]

const REALM_OPEN = `import "${CONFIG.btcpay}"

func Buy(cur realm, item string) uint64 {
	// your Bitcoin address, the price in sats, a memo, confirmations (1 to 6)
	id := btcpay.Open(cross(cur), "tb1q…", 5_000, "item "+item, 1)
	orders.Set(itoa(id), item) // remember what it pays for
	return id
}`

const REALM_DELIVER = `func Deliver(cur realm, id uint64) {
	if !btcpay.IsPaid(id) {
		panic("not paid yet")
	}
	// hand over orders[id]
}`

const APP_OPEN = `gnokey maketx call -pkgpath ${CONFIG.btcpay} -func Open \\
  -args tb1q… -args 5000 -args "order 42" -args 1 \\
  -gas-wanted 25000000 -gas-fee 25001ugnot -max-deposit 1000000ugnot \\
  -broadcast -chainid ${CONFIG.chainId} -remote ${CONFIG.rpc} shop-key`

const APP_READ = `EXPR='${CONFIG.btcpay}.Status(1)'
curl -s ${CONFIG.rpc} -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qeval","data":"'"$(printf %s "$EXPR" | base64 | tr -d '\\n')"'"}}'`

const SDK_SNIPPET = `import { BtcPay } from "@realmtap/btcpay" // sdk/ in the repo, no dependencies

const pay = new BtcPay() // Gno.land mainnet + Bitcoin testnet4 (new BtcPay(ONYX) for the testnet)
const id = await pay.openWithAdena(window.adena, { btcAddress: "tb1q…", sats: 5_000, memo: "order 42" })
location.href = pay.checkoutUrl(id)

pay.watch(id, (invoice) => {
  if (invoice.status === "paid") deliver(invoice)
})`

const MCP_ADD = `claude mcp add btcpay -- node /path/to/realm-tap/mcp/server.ts`

const REPO = "https://github.com/VuBui6667/realm-tap/tree/main"

const RULES: [string, string][] = [
  ["Ask for the exact amount.", "Show the payer Get(id).Sats, not your price. The checkout page already does."],
  ["Payments have a deadline.", "The payment must be mined within about 12 Bitcoin blocks, roughly two hours. Blocks are counted by work, so the easy blocks anyone can mine on testnet don’t use the window up. An unpaid invoice expires about 36 blocks later."],
  ["Trust only invoices you opened.", "Anyone can open an invoice, so keep the ids your app opened, or check who the merchant is."],
  ["Pick confirmations for the value.", "1 is fine for a name or a message; use 6 for real money."],
  ["You never submit the proof yourself.", "The relay bot does it, and anyone may. A submitter can delay a payment, never fake one."],
]

const API: [string, string][] = [
  ["Open(cur, btcAddress, sats, memo, confirmations) uint64", "Opens an invoice; the caller is its merchant."],
  ["IsPaid(id) bool", "Whether it was paid."],
  ["Status(id) string", "open, paid or expired."],
  ["BlocksLeft(id) uint64", "About how many blocks remain to pay, counted by work (0 once the window passed)."],
  ["Get(id) Invoice", "Merchant, MerchantPkg, Address, AskedSats, Sats, Memo, Confirmations, After, PaidTx, PaidHeight."],
  ["Terms(id)", "merchant, btcAddress, sats, paidTx."],
  ["Pay(cur, id, rawTxHex, height, proofHex, index)", "Settles it with a payment. Anyone may call; the relay bot does."],
  ["InvoiceJSON(id), InvoicesJSON(status, max), ConfigJSON()", "JSON for web clients."],
]

const EVENTS: [string, string][] = [
  ["InvoiceOpened", "id, merchant, merchant_pkg, address, sats, after, pay_window"],
  ["InvoicePaid", "id, merchant, merchant_pkg, sats, tx, height"],
]

function Code({ code, what }: { code: string; what: string }) {
  return (
    <div className="relative min-w-0 rounded-lg border bg-muted/50">
      <pre className="overflow-x-auto p-4 pr-12 font-mono text-[13px] leading-relaxed">
        <code>{code}</code>
      </pre>
      <div className="absolute top-2 right-2">
        <CopyIconButton text={code} what={what} />
      </div>
    </div>
  )
}

function Mono({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] [overflow-wrap:anywhere]">{children}</code>
}

function Num({ n }: { n: number }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-semibold tabular-nums" aria-hidden="true">
      {n}
    </span>
  )
}

function SimpleTable({ head, rows, monoFirst = true }: { head: [string, string]; rows: [string, string][]; monoFirst?: boolean }) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border">
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow><TableHead>{head[0]}</TableHead><TableHead>{head[1]}</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(([a, b]) => (
            <TableRow key={a}>
              <TableCell className={cn("align-top whitespace-normal", monoFirst && "font-mono")}>{a}</TableCell>
              <TableCell className="min-w-[200px] align-top whitespace-normal text-muted-foreground">{b}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function LiveInvoices() {
  const { updatedAt } = useChain()
  const [invoices, setInvoices] = useState<Invoice[] | null | undefined>(undefined)
  useEffect(() => {
    qevalJSON<Invoice[]>(CONFIG.btcpay, `InvoicesJSON("", 8)`).then(setInvoices, () => setInvoices(null))
  }, [updatedAt])

  if (invoices === undefined) return <Skeleton className="h-40" />
  if (invoices === null) return <p className="text-muted-foreground">Couldn’t read btcpay just now. It will retry on the next refresh.</p>
  if (invoices.length === 0) return <p className="text-muted-foreground">No invoices yet. Register a name in btcnames to open the first one.</p>
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border">
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            <TableHead>Merchant</TableHead>
            <TableHead>Memo</TableHead>
            <TableHead className="text-right">Sats</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoices.map((inv) => (
            <TableRow key={inv.id}>
              <TableCell><a href={`#/pay/${inv.id}`} className="font-mono underline-offset-4 hover:underline">#{inv.id}</a></TableCell>
              <TableCell className="font-mono">{inv.merchant_pkg ? inv.merchant_pkg.replace(/\/v\d+$/, "").split("/").pop() : shortAddress(inv.merchant)}</TableCell>
              <TableCell className="max-w-[220px] truncate">{inv.memo || "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{num(inv.sats)}</TableCell>
              <TableCell>
                <StatusBadge
                  status={inv.status === "paid" ? "filled" : inv.status === "open" ? "reserved" : "cancelled"}
                  label={inv.status === "paid" ? "Paid" : inv.status === "open" ? "Open" : "Expired"}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/** The prompt an AI coding assistant needs: copy it, download it, or read it here. */
function AiPrompt() {
  const checkoutBase = `${window.location.origin}${window.location.pathname}?network=${CONFIG.network}`
  const prompt = useMemo(() => btcpayPrompt(checkoutBase), [checkoutBase])
  const [copied, setCopied] = useState(false)
  const download = () => {
    const url = URL.createObjectURL(new Blob([prompt], { type: "text/markdown" }))
    const a = Object.assign(document.createElement("a"), { href: url, download: "btcpay-integration.md" })
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <Card className="gap-4 p-5 shadow-none">
      <div className="flex items-start gap-3">
        <BotIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold">Hand it to your AI assistant</span>
          <span className="text-sm text-muted-foreground">
            One Markdown file with everything needed: what btcpay does, the live paths, the API, the rules and working examples. Paste it into Claude, ChatGPT or Cursor, fill in the “My app” part, and ask for the integration.
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={async () => {
            if (!(await copy(prompt, "Prompt"))) return
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          {copied ? <CheckIcon /> : <CodeIcon />}
          {copied ? "Copied" : "Copy prompt"}
        </Button>
        <Button variant="outline" onClick={download}>
          <DownloadIcon />
          Download .md
        </Button>
      </div>
      <details className="group text-sm">
        <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">Show what gets copied ({num(prompt.length)} characters)</summary>
        <pre className="mt-3 max-h-80 overflow-auto rounded-lg border bg-muted/50 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">{prompt}</pre>
      </details>
    </Card>
  )
}

/** For developers: how to take bitcoin with btcpay. The long form is docs/INTEGRATING.md. */
export function IntegratePage({ section }: { section?: string }) {
  useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView({ block: "start" })
  }, [section])

  return (
    <div className="mx-auto flex max-w-[1120px] flex-wrap items-start gap-12 pt-6 pb-10">
      <nav aria-labelledby="toc-h" className="sticky top-20 hidden max-w-[220px] flex-[1_1_200px] flex-col gap-1 lg:flex">
        <h2 id="toc-h" className="mb-1.5 ml-3 text-[13px] font-medium text-muted-foreground">On this page</h2>
        {SECTIONS.map(([id, label]) => (
          <ButtonLink key={id} href={`#/build/${id}`} variant="ghost" size="sm"
            className={cn("justify-start", section === id ? "bg-secondary" : "text-muted-foreground")}>
            {label}
          </ButtonLink>
        ))}
        <Separator className="my-3" />
        <ButtonLink href={gnowebUrl(CONFIG.btcnames)} target="_blank" rel="noopener noreferrer" variant="outline" size="sm" className="justify-start">
          Try the example realm
        </ButtonLink>
      </nav>

      <article className="flex max-w-[720px] min-w-0 flex-[999_1_560px] flex-col gap-5 text-base leading-[1.65]">
        <span className="text-[13px] font-medium text-muted-foreground">For developers</span>
        <h1 className="-mt-3 text-[40px] leading-[1.1] font-semibold tracking-tight text-balance">Take bitcoin payments in your app</h1>
        <p className="text-lg text-muted-foreground">
          Your app asks for an amount. The payer sends it from any Bitcoin wallet. Gno.land checks the payment on its own, so your app can trust it without a bridge, an exchange or anyone in the middle.
        </p>

        <figure className="my-2 flex flex-col gap-4 border-y py-6">
          <ol className="grid grid-cols-1 gap-3 text-[13px] leading-snug sm:grid-cols-4">
            {FLOW.map(([who, what], i) => (
              <li key={i} className="flex items-start gap-2.5 sm:flex-col">
                <Num n={i + 1} />
                <span className="flex flex-col">
                  <span className="font-medium">{who}</span>
                  <span className="text-muted-foreground">{what}</span>
                </span>
              </li>
            ))}
          </ol>
          <figcaption className="text-[13px] text-muted-foreground">
            The piece that does this is <strong className="font-medium text-foreground">btcpay</strong>, a realm on Gno.land. You only open invoices and read whether they were paid; the rest is done for you.
          </figcaption>
        </figure>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          {WORDS.map(([word, meaning]) => (
            <div key={word} className="contents">
              <dt className="font-medium">{word}</dt>
              <dd className="-mt-2 text-muted-foreground sm:mt-0">{meaning}</dd>
            </div>
          ))}
        </dl>

        <h2 id="ai" className={H2}>The fastest way: let an AI do it</h2>
        <AiPrompt />

        <h2 className={cn(H2, "pt-6")}>Or do it yourself. Where does your code run?</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <a href="#/build/realm" className="rounded-xl border p-4 transition-colors hover:bg-muted/50">
            <span className="flex items-center gap-2 font-semibold"><CodeIcon className="size-4" aria-hidden="true" />In a Gno realm</span>
            <span className="mt-1 block text-sm text-muted-foreground">Your logic lives on Gno.land: a name, a token, an NFT, a game. It changes once bitcoin is paid.</span>
          </a>
          <a href="#/build/app" className="rounded-xl border p-4 transition-colors hover:bg-muted/50">
            <span className="flex items-center gap-2 font-semibold"><ServerIcon className="size-4" aria-hidden="true" />In a web app or backend</span>
            <span className="mt-1 block text-sm text-muted-foreground">Any language. You open invoices and read their status over Gno.land’s RPC.</span>
          </a>
        </div>

        <h2 id="realm" className={H2}>In a Gno realm</h2>
        <h3 className={STEP}><Num n={1} />Open an invoice</h3>
        <p>Your realm becomes the invoice’s merchant. Keep the id so you know what it pays for.</p>
        <Code code={REALM_OPEN} what="Code" />
        <h3 className={STEP}><Num n={2} />Send the payer to the checkout page</h3>
        <p>
          Link to <Mono>{`${window.location.origin}${window.location.pathname}#/pay/<id>`}</Mono>. It shows a QR code, the exact amount and the payment’s progress.
        </p>
        <h3 className={STEP}><Num n={3} />Deliver once it’s paid</h3>
        <p>btcpay never calls you back. Ask it whenever you need to know:</p>
        <Code code={REALM_DELIVER} what="Code" />
        <p className="text-sm text-muted-foreground">
          See it working in <a href={gnowebUrl(CONFIG.btcnames)} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">btcnames</a>, a realm that sells names for bitcoin in about 100 lines, and in <a href="#/gnomes" className="font-medium text-foreground underline underline-offset-4">Sats Gnomes</a>, GRC-721 NFTs minted once their invoice is paid.
        </p>

        <h2 id="app" className={H2}>In a web app or backend</h2>
        <h3 className={STEP}><Num n={1} />Open an invoice</h3>
        <p>
          This is a transaction, signed by an account with a little GNOT (about 0.6 GNOT per invoice). That account becomes the merchant.
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li><strong>In the browser:</strong> the user’s Adena wallet signs it, with <Mono>adena.DoContract</Mono>.</li>
          <li><strong>On a server:</strong> your own key signs it, with the <Mono>gnokey</Mono> command (callable from any language), Go’s <Mono>gnoclient</Mono> or TypeScript’s <Mono>@gnolang/gno-js-client</Mono>.</li>
        </ul>
        <Code code={APP_OPEN} what="Command" />
        <h3 className={STEP}><Num n={2} />Send the payer to the checkout page</h3>
        <p>The same link: <Mono>#/pay/&lt;id&gt;</Mono>. The id is in the transaction’s result.</p>
        <h3 className={STEP}><Num n={3} />Find out it was paid</h3>
        <p>
          Either ask every minute or so (Bitcoin is slow, that’s plenty), or listen for the <Mono>InvoicePaid</Mono> event. Asking is one HTTP request; it answers <Mono>("paid" string)</Mono>, base64-encoded:
        </p>
        <Code code={APP_READ} what="Command" />

        <h2 id="tools" className={H2}>SDK and MCP server</h2>
        <p>
          <strong>TypeScript SDK.</strong> <Mono>@realmtap/btcpay</Mono> has no dependencies and runs in browsers and Node. It reads invoices, watches one until it’s paid, follows events, finds the payment on Bitcoin, and opens invoices with Adena, or prints the <Mono>gnokey</Mono> command for a server.
        </p>
        <Code code={SDK_SNIPPET} what="Code" />
        <p>
          <strong>MCP server.</strong> Lets an AI agent check invoices and payments, follow events and prepare new invoices. It never holds a key: opening an invoice still needs the user to sign.
        </p>
        <Code code={MCP_ADD} what="Command" />
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`${REPO}/sdk`} target="_blank" rel="noopener noreferrer" variant="outline" size="sm">SDK on GitHub</ButtonLink>
          <ButtonLink href={`${REPO}/mcp`} target="_blank" rel="noopener noreferrer" variant="outline" size="sm">MCP server on GitHub</ButtonLink>
        </div>

        <h2 id="rules" className={H2}>Rules to know</h2>
        <ul className="flex flex-col gap-3">
          {RULES.map(([rule, why]) => (
            <li key={rule} className="flex flex-col">
              <span className="font-medium">{rule}</span>
              <span className="text-muted-foreground">{why}</span>
            </li>
          ))}
        </ul>
        <Alert>
          <AlertTitle>Hackathon software</AlertTitle>
          <AlertDescription>Unaudited. Live on Gno.land mainnet and the Onyx testnet; payments use Bitcoin testnet4, whose coins have no value.</AlertDescription>
        </Alert>

        <h2 id="reference" className={H2}>Reference</h2>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted-foreground">btcpay realm</dt>
          <dd className="min-w-0"><RealmLink path={CONFIG.btcpay} /></dd>
          <dt className="text-muted-foreground">Example realm</dt>
          <dd className="min-w-0"><RealmLink path={CONFIG.btcnames} /></dd>
          <dt className="text-muted-foreground">RPC</dt>
          <dd className="min-w-0 font-mono text-[13px] break-all">{CONFIG.rpc} · {CONFIG.chainId}</dd>
        </dl>
        <h3 className="pt-2 font-semibold">Functions</h3>
        <SimpleTable head={["Function", "Does"]} rows={API} />
        <h3 className="pt-2 font-semibold">Events</h3>
        <p className="text-sm text-muted-foreground">
          Read them from each block’s <Mono>block_results</Mono> on the RPC, or from a tx-indexer. Expiry has no event: <Mono>Status(id)</Mono> turns <Mono>expired</Mono> about 48 blocks of work after the invoice opened.
        </p>
        <SimpleTable head={["Event", "Attributes"]} rows={EVENTS} />

        <h2 id="live" className={H2}>Invoices on chain</h2>
        <p>The latest invoices btcpay holds, read live from Gno.land. Open one to see its checkout page.</p>
        <LiveInvoices />

        <div className="flex flex-wrap gap-3 pt-4">
          <ButtonLink href={gnowebUrl(CONFIG.btcnames)} target="_blank" rel="noopener noreferrer">Try the example realm</ButtonLink>
          <ButtonLink href="https://github.com/VuBui6667/realm-tap/blob/main/docs/INTEGRATING.md" target="_blank" rel="noopener noreferrer" variant="outline">Read the full guide</ButtonLink>
        </div>
      </article>
    </div>
  )
}

function RealmLink({ path }: { path: string }) {
  return (
    <a href={gnowebUrl(path)} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1 font-mono text-[13px] break-all underline-offset-4 hover:underline">
      {path.replace(/g1[a-z0-9]{38}/, (a) => shortAddress(a))}
      <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </a>
  )
}
