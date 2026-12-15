import { useEffect, useState } from "react"
import { Dot, StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useChain } from "@/hooks/use-chain"
import { go } from "@/hooks/use-route"
import { CONFIG, explorerFor, gnoTxUrl } from "@/lib/config"
import { deskSessions, isDeskOrder, POLICY, type DeskSession } from "@/lib/desk"
import { deskLog, type LogEntry } from "@/lib/desk-log"
import { gnot, num, rate, short, shortAddress } from "@/lib/format"

const SOURCE = "https://github.com/VuBui6667/realm-tap/tree/main/desk"

/** The desk's session, read again whenever the order book is. undefined while loading, null when there is none. */
function useDeskSession() {
  const { updatedAt } = useChain()
  const [session, setSession] = useState<DeskSession | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let stop = false
    deskSessions().then(
      (found) => {
        if (stop) return
        setSession(found[0] ?? null)
        setError(null)
      },
      (e: Error) => !stop && setError(e.message),
    )
    return () => {
      stop = true
    }
  }, [updatedAt])
  return { session, error }
}

export function DeskPage() {
  const { orders, loading, updatedAt, relay } = useChain()
  const { session, error } = useDeskSession()
  const live = !!session && !session.expired && session.used < session.limit
  const desk = orders.filter(isDeskOrder)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-[720px] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Agent desk</h1>
          {session !== undefined && (
            <Badge className={live ? "bg-good-wash text-good" : "bg-muted text-muted-foreground"}>
              <Dot className={live ? "bg-good" : "bg-muted-foreground"} />
              {live ? "Allowed to trade" : "Not allowed to trade"}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground">
          A program that keeps GNOT for sale on this market at the going price, without holding its owner’s key. It signs with a Gno.land
          session key: the chain lets that key call the swap and nothing else, up to a limit, until a date, or until the owner ends it.
        </p>
      </div>

      <div className="flex flex-wrap items-stretch gap-6">
        <Card className="min-w-0 flex-[1_1_360px]">
          <CardHeader>
            <CardTitle>What the chain allows it</CardTitle>
            <CardDescription>Read from {CONFIG.chainId} just now, not from the desk.</CardDescription>
          </CardHeader>
          <CardContent>
            {error ? (
              <p className="text-sm text-muted-foreground">Can’t read the session: {error}</p>
            ) : session === undefined ? (
              <Skeleton className="h-40" />
            ) : session === null ? (
              <p className="text-sm text-muted-foreground">
                The owner has no session open for a desk on {CONFIG.place}, so no desk can post or withdraw anything there.
              </p>
            ) : (
              <SessionFacts session={session} />
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 flex-[1_1_360px]">
          <CardHeader>
            <CardTitle>How it prices</CardTitle>
            <CardDescription>Its own rules, set by the owner in a file. The chain does not check these.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Asks</dt>
              <dd>{POLICY.spreads_pct.map((s) => `${s}%`).join(" and ")} over the market, one order each</dd>
              <dt className="text-muted-foreground">Market price</dt>
              <dd>The median of up to four exchanges. It holds when fewer than two answer, or when they differ by more than {POLICY.max_price_gap_pct}%.</dd>
              <dt className="text-muted-foreground">Floor</dt>
              <dd>Never under {num(POLICY.min_sats_per_gnot)} sats per GNOT</dd>
              <dt className="text-muted-foreground">Order size</dt>
              <dd>{POLICY.order_gnot} to {POLICY.max_order_gnot} GNOT</dd>
              <dt className="text-muted-foreground">Withdraws</dt>
              <dd>An order that falls {POLICY.reprice_below_pct}% under the market</dd>
              <dt className="text-muted-foreground">Keeps back</dt>
              <dd>{POLICY.keep_owner_gnot} GNOT in the owner’s account</dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <div className="border-b px-4 py-3.5">
          <h2 className="text-lg font-semibold tracking-tight">Its orders</h2>
          <p className="text-[13px] text-muted-foreground">
            The owner’s orders that pay a Bitcoin address on the desk’s{" "}
            <a href={`${SOURCE}/payouts.${CONFIG.network}.txt`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">published list</a>.
          </p>
        </div>
        {loading && updatedAt === null ? (
          <div className="p-4"><Skeleton className="h-20" /></div>
        ) : desk.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">The desk has posted nothing on {CONFIG.place} yet.</p>
        ) : (
          <Table className="tabular-nums">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-9 pl-4">Order</TableHead>
                <TableHead className="h-9 text-right text-muted-foreground">Amount</TableHead>
                <TableHead className="h-9 text-right text-muted-foreground">Sats per GNOT</TableHead>
                <TableHead className="h-9 text-muted-foreground">Status</TableHead>
                <TableHead className="hidden h-9 pr-4 text-muted-foreground sm:table-cell">Pays to</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {desk.map((o) => (
                <TableRow key={o.id} className="cursor-pointer" tabIndex={0} onClick={() => go(`/order/${o.id}`)} onKeyDown={(e) => e.key === "Enter" && go(`/order/${o.id}`)}>
                  <TableCell className="py-3 pl-4 font-mono text-xs">#{o.id}</TableCell>
                  <TableCell className="py-3 text-right font-medium">{gnot(o.ugnot)} GNOT</TableCell>
                  <TableCell className="py-3 text-right">{num(rate(o.price_sats, o.ugnot))}</TableCell>
                  <TableCell className="py-3"><StatusBadge status={o.status} /></TableCell>
                  <TableCell className="hidden py-3 pr-4 font-mono text-xs sm:table-cell">
                    <a href={`${explorerFor(relay?.network)}/address/${o.btc_address}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                      className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{short(o.btc_address, 7)}</a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {CONFIG.indexer && <DeskLog />}

      <section aria-labelledby="stolen-h" className="flex flex-col gap-4">
        <div className="flex max-w-[720px] flex-col gap-1">
          <h2 id="stolen-h" className="text-lg font-semibold tracking-tight">If someone stole the desk’s key</h2>
          <p className="text-sm text-muted-foreground">
            A session limits which realm is called and how much is spent. It cannot check a price or an address, so a thief could still
            sell cheaply to themselves. The limit is the most the owner can lose.
          </p>
        </div>
        <div className="flex flex-wrap items-stretch gap-6">
          <Outcomes title="Gno.land refuses" tone="bg-good" items={[
            "Sending the owner’s GNOT anywhere",
            "Calling any other realm, or running its own code",
            "Deploying a package, or opening another session",
            "Spending past the limit, storage deposits and fees included",
            "Anything at all after the end date, or once the owner ends the session",
          ]} />
          <Outcomes title="Only the desk’s own code prevents" tone="bg-brand" items={[
            "Asking less than the floor",
            "Taking payment at an address off the published list",
            "Withdrawing the owner’s other orders (their GNOT goes back to the owner)",
          ]} />
        </div>
        <p className="text-sm text-muted-foreground">
          <a href={SOURCE} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">Read the code and run your own desk</a>.
          {" "}One command, <code className="font-mono text-foreground">desk.py guardrails</code>, tries these refusals against the chain without spending anything.
        </p>
      </section>
    </div>
  )
}

function SessionFacts({ session }: { session: DeskSession }) {
  const left = Math.max(0, session.limit - session.used)
  const end = session.expires ? new Date(session.expires * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : null
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm tabular-nums">
          <span><span className="text-2xl font-semibold tracking-tight">{gnot(Math.round(left / 1e4) * 1e4)}</span> GNOT left to spend</span>
          <span className="text-muted-foreground">of {gnot(session.limit)}{session.period ? ` every ${num(Math.round(session.period / 3600))} h` : " in all"}</span>
        </div>
        <Progress value={session.limit ? (left / session.limit) * 100 : 0} aria-label="Share of the limit left" />
        <p className="text-xs text-muted-foreground">Posting an order uses the limit up for good, even when its GNOT comes back.</p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
        <dt className="text-muted-foreground">{session.expired ? "Ended" : "Ends"}</dt><dd>{end ?? "When the owner ends it"}</dd>
        <dt className="text-muted-foreground">May call</dt><dd className="font-mono text-xs break-all">{CONFIG.swap}</dd>
        <dt className="text-muted-foreground">Its key</dt><dd className="font-mono text-xs" title={session.address}>{shortAddress(session.address)}</dd>
        <dt className="text-muted-foreground">Sells for</dt><dd className="font-mono text-xs" title={CONFIG.namespace}>{shortAddress(CONFIG.namespace)}</dd>
        <dt className="text-muted-foreground">Signed</dt><dd className="tabular-nums">{num(session.transactions)} transaction{session.transactions === 1 ? "" : "s"}</dd>
      </dl>
    </div>
  )
}

const KIND: Record<LogEntry["kind"], { label: string; dot: string }> = {
  posted: { label: "Posted", dot: "bg-foreground" },
  withdrawn: { label: "Withdrawn", dot: "bg-muted-foreground" },
  reserved: { label: "Reserved", dot: "bg-brand" },
  filled: { label: "Sold", dot: "bg-good" },
  expired: { label: "Reservation ended", dot: "bg-muted-foreground" },
  granted: { label: "Session opened", dot: "bg-good" },
  revoked: { label: "Session ended", dot: "bg-muted-foreground" },
}

function Details({ entry: e }: { entry: LogEntry }) {
  const { relay } = useChain()
  if (e.kind === "revoked") return <>By the owner</>
  if (e.kind === "granted") {
    const until = e.expires ? `, until ${new Date(e.expires * 1000).toLocaleDateString([], { day: "numeric", month: "short" })}` : ""
    return <>By the owner: up to {gnot(e.ugnot ?? 0)} GNOT{until}</>
  }
  const order = <a href={`#/order/${e.order}`} className="font-medium underline-offset-4 hover:underline">Order #{e.order}</a>
  const amount = `${gnot(e.ugnot ?? 0)} GNOT`
  switch (e.kind) {
    case "reserved":
      return <>{order}: {shortAddress(e.buyer ?? "")} has to pay {num(e.sats ?? 0)} sats</>
    case "filled":
      return (
        <>
          {order}: {amount} to {shortAddress(e.buyer ?? "")}, paid in{" "}
          <a href={`${explorerFor(relay?.network)}/tx/${e.btcTx}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">bitcoin</a>
        </>
      )
    case "expired":
      return <>{order}: not paid in time, for sale again</>
    case "withdrawn":
      return <>{order}: {amount} back to the owner</>
    default:
      return <>{order}: {amount} for {num(e.sats ?? 0)} sats</>
  }
}

/** Everything the desk and its owner did, from Gno.land's transaction indexer. */
function DeskLog() {
  const { updatedAt } = useChain()
  const [log, setLog] = useState<LogEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let stop = false
    deskLog().then(
      (entries) => {
        if (stop) return
        setLog(entries)
        setFailed(false)
      },
      () => !stop && setFailed(true),
    )
    return () => {
      stop = true
    }
  }, [updatedAt])

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="border-b px-4 py-3.5">
        <h2 className="text-lg font-semibold tracking-tight">What happened</h2>
        <p className="text-[13px] text-muted-foreground">
          Every step is a Gno.land transaction, newest first. Calls the chain refuses never get into a block, so none show here.
        </p>
      </div>
      {!log ? (
        failed ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">Can’t reach Gno.land’s transaction indexer. Trying again every 30 seconds.</p>
        ) : (
          <div className="p-4"><Skeleton className="h-32" /></div>
        )
      ) : log.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">Nothing yet on {CONFIG.place}.</p>
      ) : (
        <ol className="divide-y">
          {log.map((e) => (
            <li key={e.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[170px_minmax(0,1fr)_auto]">
              <span className="flex items-baseline gap-2.5 font-medium"><Dot className={`${KIND[e.kind].dot} relative -top-px`} />{KIND[e.kind].label}</span>
              <span className="order-last col-span-2 text-muted-foreground tabular-nums sm:order-none sm:col-span-1"><Details entry={e} /></span>
              <a href={gnoTxUrl(e.hash)} target="_blank" rel="noopener noreferrer" title={`Transaction ${e.hash}`}
                className="text-right text-xs text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline">
                {e.time ? (
                  <time dateTime={new Date(e.time * 1000).toISOString()}>
                    {new Date(e.time * 1000).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </time>
                ) : `block ${num(e.height)}`}
                <span className="ml-4 hidden font-mono sm:inline">{short(e.hash.replace(/=$/, ""), 4)}</span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function Outcomes({ title, tone, items }: { title: string; tone: string; items: string[] }) {
  return (
    <Card className="min-w-0 flex-[1_1_360px]">
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2.5 text-sm">
          {items.map((item) => (
            <li key={item} className="flex items-baseline gap-2.5"><Dot className={`${tone} relative -top-px`} />{item}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
