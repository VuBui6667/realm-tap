import { useEffect, useState } from "react"
import { Dot } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { ButtonLink } from "@/components/ui/button-link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { relayFresh } from "@/components/app-header"
import { useChain } from "@/hooks/use-chain"
import { bitcoinTip, blocksUpTo, isMinDifficulty } from "@/lib/btc"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { ago, num, short } from "@/lib/format"
import { qevalJSON, qevalUints } from "@/lib/gno"
import type { BtcBlock, RelayStatus } from "@/lib/types"
import { cn } from "@/lib/utils"

type RelayView = { status: RelayStatus; blocks: BtcBlock[]; bitcoinTip: number | null }

/** Status of the mainnet relay, read when its tab opens. */
function useMainnetRelay(pkg: string | null, active: boolean) {
  const [view, setView] = useState<RelayView | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!active || !pkg) return
    let stop = false
    ;(async () => {
      try {
        // The mainnet relay predates Status(); Window() gives its lowest and tip heights.
        const status = await qevalJSON<RelayStatus>(pkg, "Status()").catch(async () => {
          const [lowest, tip] = await qevalUints(pkg, "Window()")
          if (!tip) throw new Error("no Status() or Window() answer")
          return { network: "bitcoin-mainnet", tip, lowest, hash: "", time: 0, checkpoint: 0 } satisfies RelayStatus
        })
        const [blocks, tip] = await Promise.all([
          blocksUpTo(status.network, status.tip).catch(() => [] as BtcBlock[]),
          bitcoinTip(status.network).catch(() => null),
        ])
        if (!status.time && blocks[0]?.height === status.tip) status.time = blocks[0].timestamp
        if (!stop) setView({ status, blocks, bitcoinTip: tip })
      } catch (e) {
        if (!stop) setError((e as Error).message)
      }
    })()
    return () => {
      stop = true
    }
  }, [pkg, active])
  return { view, error }
}

export function RelayPage() {
  const { relay, blocks, bitcoinTip: tip, config } = useChain()
  const [tab, setTab] = useState("testnet4")
  const mainnet = useMainnetRelay(CONFIG.mainnetRelay, tab === "mainnet")
  const fresh = relayFresh(relay?.time)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-[720px] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Relay</h1>
          {relay && (
            <Badge className={fresh ? "bg-good-wash text-good" : "bg-brand-wash text-brand-ink"}>
              <Dot className={fresh ? "bg-good" : "bg-brand"} />
              {fresh ? "In sync" : "Behind"}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground">
          The realm that keeps Bitcoin’s block headers on Gno.land. Anyone can submit headers; the realm keeps only those that pass Bitcoin’s own rules. Payments to the swap, the wall, btcpay and the gnomes are proven only against these headers.
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="gap-5">
        <TabsList>
          <TabsTrigger value="testnet4">Bitcoin testnet4</TabsTrigger>
          {CONFIG.mainnetRelay && <TabsTrigger value="mainnet">Bitcoin mainnet</TabsTrigger>}
        </TabsList>
        <TabsContent value="testnet4">
          {relay ? (
            <RelayDetail view={{ status: relay, blocks, bitcoinTip: tip }} pkg={CONFIG.relay} confirmations={config?.min_confirmations} />
          ) : (
            <Skeleton className="h-96" />
          )}
        </TabsContent>
        <TabsContent value="mainnet">
          {mainnet.view && CONFIG.mainnetRelay ? (
            <RelayDetail view={mainnet.view} pkg={CONFIG.mainnetRelay} />
          ) : mainnet.error ? (
            <p className="text-muted-foreground">Can’t read the mainnet relay: {mainnet.error}</p>
          ) : (
            <Skeleton className="h-96" />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Checkpoints of relays whose Status predates the checkpoint field, read from their source on Onyx. */
const KNOWN_CHECKPOINTS: Record<string, number> = { "bitcoin-mainnet": 977760 }

function RelayDetail({ view, pkg, confirmations }: { view: RelayView; pkg: string; confirmations?: number }) {
  const { status, blocks, bitcoinTip } = view
  const testnet = status.network === "bitcoin-testnet4"
  const lag = bitcoinTip !== null ? Math.max(0, bitcoinTip - status.tip) : null
  const kept = blocks.filter((b) => b.height <= status.tip).slice(0, 8)
  const when = status.time ? ago(status.time) : null
  const mined = !when ? "Verified on Gno" : when.startsWith("stamped") ? `Stamped ${when.slice(8)}, ahead of the clock` : `Mined ${when}`
  const checkpoint = status.checkpoint || KNOWN_CHECKPOINTS[status.network]
  const stats = [
    { label: "Tip", value: num(status.tip), note: `${mined}${lag !== null ? ` · ${lag} block${lag === 1 ? "" : "s"} behind Bitcoin` : ""}` },
    { label: "Headers kept", value: num(status.tip - status.lowest + 1), note: `Blocks ${num(status.lowest)} to ${num(status.tip)}; older ones pruned` },
    checkpoint
      ? { label: "Checkpoint", value: num(checkpoint), note: "Where the realm started, hard-coded in its source; compare with any explorer" }
      : { label: "Checkpoint", value: "—", note: "See the realm’s source on gnoweb" },
    confirmations
      ? { label: "Payouts need", value: `${confirmations} confirmations`, note: testnet ? "Counted by work, not by block count" : "Counted by work" }
      : { label: "Used by", value: "Nothing yet", note: "It shows the light client keeps up with real Bitcoin; payments run on testnet4" },
  ]
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-xl border bg-card px-[18px] py-4">
            <dt className="text-[13px] text-muted-foreground">{s.label}</dt>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums">{s.value}</dd>
            <dd className="text-xs text-muted-foreground">{s.note}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-stretch gap-6">
        <div className="flex min-w-0 flex-[999_1_600px]">
          <Card className="min-w-0 flex-1 gap-0 overflow-hidden py-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b px-5 py-4">
              <h2 className="text-base font-semibold">Latest headers</h2>
              <span className="text-xs text-muted-foreground">newest first · block data from mempool.space{testnet ? " · testnet4 miners may stamp a block up to 2 h ahead, so times can run out of order" : ""}</span>
            </div>
            {kept.length === 0 ? (
              <p className="px-5 py-8 text-muted-foreground">mempool.space didn’t answer, so the header list is empty. The stats above come from the realm.</p>
            ) : (
              <Table className="tabular-nums">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-9 pl-5 text-muted-foreground">Height</TableHead>
                    <TableHead className="h-9 text-muted-foreground">Block hash</TableHead>
                    <TableHead className="h-9 text-muted-foreground">Work</TableHead>
                    <TableHead className="h-9 pr-5 text-right text-muted-foreground">Mined</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {kept.map((b) => {
                    const full = !testnet || !isMinDifficulty(b)
                    const tip = b.height === status.tip
                    return (
                      <TableRow key={b.id}>
                        <TableCell className="py-3 pl-5 font-medium">{num(b.height)}</TableCell>
                        <TableCell className="py-3 font-mono text-xs">
                          <a href={`${explorerFor(status.network)}/block/${b.id}`} target="_blank" rel="noopener noreferrer" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{short(b.id, 8)}</a>
                        </TableCell>
                        <TableCell className="py-3">
                          <span className="inline-flex items-center gap-2">
                            <span className="block h-1 w-12 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                              <span className={cn("block h-full", tip ? "bg-brand" : full ? "bg-foreground" : "bg-input")} style={{ width: full ? "100%" : "6%" }} />
                            </span>
                            <span className={full ? "font-medium" : "text-muted-foreground"}>{full ? "Full" : "Min difficulty"}</span>
                          </span>
                        </TableCell>
                        <TableCell className="py-3 pr-5 text-right text-muted-foreground">{ago(b.timestamp)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>
        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 md:max-w-[400px]">
          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="text-base">Run the relay yourself</CardTitle>
              <CardDescription>{testnet ? "Headers are public. If the bot stops, anyone can keep the relay at the tip and settle payouts." : "Headers are public. If the bot stops, anyone can keep the relay at the tip."}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <pre className="rounded-lg bg-muted px-3.5 py-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">{`python3 scripts/relay_bot.py \\\n  --network ${testnet ? "testnet4" : "mainnet"} \\\n  --key <your-gnokey>`}</pre>
              <span className="text-xs text-muted-foreground">Each submission costs a little GNOT in gas and storage. A wrong header is rejected, so a careless or hostile relayer can delay payouts, never forge one.</span>
            </CardContent>
          </Card>
          <Card className="gap-3">
            <CardHeader><CardTitle className="text-base">The realm</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3">
              <span className="font-mono text-xs break-all">{pkg}</span>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={gnowebUrl(pkg)} target="_blank" rel="noopener noreferrer" variant="outline" size="sm">Open on gnoweb</ButtonLink>
                <ButtonLink href="#/how/relay" variant="ghost" size="sm">What it checks</ButtonLink>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
