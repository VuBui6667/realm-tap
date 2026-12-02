import { ExternalLinkIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { CopyIconButton } from "@/components/copy-button"
import { StatusBadge } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ButtonLink } from "@/components/ui/button-link"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useChain } from "@/hooks/use-chain"
import { CONFIG, gnowebUrl } from "@/lib/config"
import { num, shortAddress } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import type { Invoice } from "@/lib/types"
import { cn } from "@/lib/utils"

const SECTIONS = [
  ["steps", "Three steps"],
  ["guarantees", "What btcpay guarantees"],
  ["yours", "Your responsibilities"],
  ["offchain", "From an app off chain"],
  ["api", "API"],
  ["live", "Invoices on chain"],
] as const

const H2 = "scroll-mt-20 pt-6 text-[22px] font-semibold tracking-tight"
const H3 = "pt-2 text-base font-semibold"

const OPEN = `import "${CONFIG.btcpay}"

func Buy(cur realm, item string) uint64 {
	// a Bitcoin address you control, the price in sats, a memo, confirmations wanted (1 to 6)
	id := btcpay.Open(cross(cur), "tb1q…", 5_000, "item "+item, 1)
	orders.Set(itoa(id), item) // remember what it pays for
	return id
}`

const DELIVER = `func Deliver(cur realm, id uint64) {
	if !btcpay.IsPaid(id) {
		panic("not paid yet")
	}
	// hand over orders[id]
}`

const READ = `EXPR='${CONFIG.btcpay}.InvoiceJSON(1)'
curl -s ${CONFIG.rpc} -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qeval","data":"'"$(printf %s "$EXPR" | base64 | tr -d '\\n')"'"}}'`

const OPEN_CLI = `gnokey maketx call -pkgpath ${CONFIG.btcpay} -func Open \\
  -args tb1q… -args 5000 -args "order 42" -args 1 \\
  -gas-wanted 25000000 -gas-fee 25001ugnot -max-deposit 1000000ugnot \\
  -broadcast -chainid ${CONFIG.chainId} -remote ${CONFIG.rpc} shop-key`

const EVENTS: [string, string][] = [
  ["InvoiceOpened", "id, merchant, merchant_pkg, address, sats, after, deadline"],
  ["InvoicePaid", "id, merchant, merchant_pkg, sats, tx, height"],
]

const API: [string, string][] = [
  ["Open(cur, btcAddress, sats, memo, confirmations) uint64", "Opens an invoice; the caller is its merchant."],
  ["IsPaid(id) bool", "Whether it was paid."],
  ["Status(id) string", "open, paid or expired."],
  ["Get(id) Invoice", "A copy: Merchant, MerchantPkg, Address, AskedSats, Sats, Memo, Confirmations, After, Deadline, PaidTx, PaidHeight."],
  ["Terms(id) (merchant, btcAddress, sats, paidTx)", "The same shape as btcinvoice.Terms."],
  ["Pay(cur, id, rawTxHex, height, proofHex, index)", "Settles it with a payment. Anyone may call."],
  ["InvoiceJSON(id), InvoicesJSON(status, max), ConfigJSON()", "For web clients."],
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

function RealmLink({ path }: { path: string }) {
  return (
    <a href={gnowebUrl(path)} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1 font-mono text-[13px] break-all underline-offset-4 hover:underline">
      {path.replace(/g1[a-z0-9]{38}/, (a) => shortAddress(a))}
      <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </a>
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

/** For realm developers: how to take bitcoin with btcpay. The long form is docs/INTEGRATING.md. */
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
        <span className="text-[13px] font-medium text-muted-foreground">For realm developers</span>
        <h1 className="-mt-3 text-[40px] leading-[1.1] font-semibold tracking-tight text-balance">Take bitcoin in your realm</h1>
        <p className="text-lg text-muted-foreground">
          btcpay lets any Gno realm ask for a Bitcoin payment and know, on chain, when it has been made. No bridge, no custodian, no oracle: it checks the payment against Bitcoin headers the relay realm verified itself.
        </p>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 border-y py-5 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Invoices</dt>
          <dd className="min-w-0"><RealmLink path={CONFIG.btcpay} /></dd>
          <dt className="text-muted-foreground">Example integration</dt>
          <dd className="min-w-0"><RealmLink path={CONFIG.btcnames} /></dd>
          <dt className="text-muted-foreground">Checkout page</dt>
          <dd className="min-w-0 font-mono text-[13px] break-all">{`${window.location.origin}${window.location.pathname}#/pay/<invoice id>`}</dd>
        </dl>

        <h2 id="steps" className={H2}>Three steps</h2>
        <h3 className={H3}>1. Open an invoice from your realm</h3>
        <p>Your realm becomes the invoice’s merchant. Keep the id to know what it pays for.</p>
        <Code code={OPEN} what="Code" />

        <h3 className={H3}>2. Send the payer to the checkout page</h3>
        <p>
          Link to <Mono>#/pay/&lt;id&gt;</Mono> on this site. It shows the QR code and the exact amount, watches the address, and lets anyone submit the proof once the payment confirms. gnoweb also shows each invoice at <Mono>…/testnet4/btcpay:&lt;id&gt;</Mono>.
        </p>

        <h3 className={H3}>3. Act once it’s paid</h3>
        <p>There is no callback. Ask btcpay whenever your realm needs to know.</p>
        <Code code={DELIVER} what="Code" />
        <p className="text-muted-foreground">
          The example realm, btcnames, needs no Deliver call at all: <Mono>Owner(name)</Mono> asks <Mono>btcpay.IsPaid</Mono> for the name’s invoice whenever someone looks it up.
        </p>

        <h2 id="guarantees" className={H2}>What btcpay guarantees</h2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li><strong>One payment settles one invoice.</strong> Each open invoice to an address gets an exact amount of its own: the amount you asked, or up to 100 sats more when another open invoice to that address already uses it. Read it with <Mono>btcpay.Get(id).Sats</Mono>, not your price.</li>
          <li><strong>On time.</strong> The payment must be one transaction mined within 12 blocks after the invoice opened. An unpaid invoice expires 36 blocks after that, and its amount is free again.</li>
          <li><strong>Real Bitcoin work.</strong> <Mono>Pay</Mono> parses the raw transaction in Gno, checks the output to your address, and asks the relay for the Merkle proof and the confirmations you chose. On testnet4 they are counted by work, so free minimum-difficulty blocks don’t count.</li>
          <li><strong>Anyone may submit the proof</strong>, and the relay bot does it automatically. A submitter can delay a payment, never forge one.</li>
        </ul>

        <h2 id="yours" className={H2}>Your responsibilities</h2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li><strong>Trust only invoices you opened.</strong> Anyone can open an invoice, so an id passed in by a user proves nothing by itself. Store the ids your realm opened, or check that <Mono>Get(id).MerchantPkg</Mono> is your realm and that its address and amount are yours.</li>
          <li><strong>Pick confirmations for the value at stake.</strong> 1 for a message or a name, 6 for real money on mainnet. A miner who can outpace the network for that many blocks could fake a payment.</li>
          <li><strong>Use an address you control</strong>, preferably a fresh one per realm, so payments to it are easy to tell apart.</li>
        </ul>
        <Alert>
          <AlertTitle>Hackathon software</AlertTitle>
          <AlertDescription>Unaudited, and running on test networks only.</AlertDescription>
        </Alert>

        <h2 id="offchain" className={H2}>From an app off chain, in any language</h2>
        <p>
          A web shop, a bot or a backend can use btcpay without writing a realm. Everything goes through Gno.land’s JSON-RPC at <Mono>{CONFIG.rpc}</Mono>.
        </p>

        <h3 className={H3}>Read an invoice</h3>
        <p>
          <Mono>abci_query</Mono> on the path <Mono>vm/qeval</Mono> runs a read-only expression, sent in base64. The reply’s <Mono>result.response.ResponseBase.Data</Mono> is base64 of <Mono>("&lt;the JSON, Go-quoted&gt;" string)</Mono>.
        </p>
        <Code code={READ} what="Command" />

        <h3 className={H3}>Open an invoice</h3>
        <p>
          This one is a transaction: a call to <Mono>Open</Mono>, signed by an account holding a little GNOT (about 17M gas, plus a ~0.55 GNOT storage deposit). The signer becomes the merchant, so check <Mono>merchant</Mono> against your own address before you trust an invoice.
        </p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li><strong>In the browser</strong>, an Adena wallet signs it: <Mono>adena.DoContract</Mono> with a <Mono>/vm.m_call</Mono> message.</li>
          <li><strong>On a server</strong>, sign with the server’s own key: <Mono>gnokey</Mono> from any language, Go’s <Mono>gnoclient</Mono>, or TypeScript’s <Mono>@gnolang/gno-js-client</Mono>.</li>
        </ul>
        <Code code={OPEN_CLI} what="Command" />
        <p>The new id is in the transaction’s result and in its <Mono>InvoiceOpened</Mono> event. Send the payer to the checkout page; the relay bot submits the proof once the payment confirms.</p>

        <h3 className={H3}>Learn that it was paid</h3>
        <p>btcpay emits two events, readable from each block’s <Mono>block_results</Mono> on the RPC or from a tx-indexer:</p>
        <div className="min-w-0 overflow-x-auto rounded-lg border">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow><TableHead>Event</TableHead><TableHead>Attributes</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {EVENTS.map(([name, attrs]) => (
                <TableRow key={name}>
                  <TableCell className="align-top font-mono">{name}</TableCell>
                  <TableCell className="min-w-[200px] align-top font-mono whitespace-normal text-muted-foreground">{attrs}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p>
          Or simply poll <Mono>Status(id)</Mono>: Bitcoin makes a block every ten minutes, so once a minute is plenty. Expiry is not a transaction and has no event: an open invoice is expired once the relay tip passes <Mono>deadline</Mono> + 36.
        </p>
        <Alert>
          <AlertTitle>When btcpay is the right tool</AlertTitle>
          <AlertDescription>
            If none of your logic lives on Gno.land, a Bitcoin payment processor is simpler. btcpay earns its place when something on chain (a name, a token, an NFT, GNOT in escrow) should change because bitcoin was paid, with no one trusted in between.
          </AlertDescription>
        </Alert>

        <h2 id="api" className={H2}>API</h2>
        <div className="min-w-0 overflow-x-auto rounded-lg border">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow><TableHead>Function</TableHead><TableHead>Does</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {API.map(([fn, does]) => (
                <TableRow key={fn}>
                  <TableCell className="align-top font-mono whitespace-normal">{fn}</TableCell>
                  <TableCell className="min-w-[200px] align-top whitespace-normal text-muted-foreground">{does}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground">
          <Mono>rawTxHex</Mono> is what mempool.space’s <Mono>/tx/&lt;txid&gt;/hex</Mono> returns; <Mono>proofHex</Mono> and <Mono>index</Mono> come from <Mono>/tx/&lt;txid&gt;/merkle-proof</Mono> (<Mono>merkle</Mono> joined, and <Mono>pos</Mono>). Lower level, any realm can call the relay directly: <Mono>btcrelay.VerifyTx(txid, height, proofHex, index, minConf)</Mono>.
        </p>

        <h2 id="live" className={H2}>Invoices on chain</h2>
        <p>The latest invoices btcpay holds, read live from Gno.land. Open one to see its checkout page.</p>
        <LiveInvoices />

        <div className="flex flex-wrap gap-3 pt-4">
          <ButtonLink href={gnowebUrl(CONFIG.btcnames)} target="_blank" rel="noopener noreferrer">Try the example realm</ButtonLink>
          <ButtonLink href="https://github.com/VuBui6667/realm-tap/blob/main/docs/INTEGRATING.md" target="_blank" rel="noopener noreferrer" variant="outline">Read the guide on GitHub</ButtonLink>
        </div>
      </article>
    </div>
  )
}
