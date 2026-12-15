import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { useMemo, useState } from "react"
import { BlockStrip } from "@/components/block-strip"
import { BuyPanel } from "@/components/buy-panel"
import { SellSheet } from "@/components/sell-sheet"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useChain } from "@/hooks/use-chain"
import { go } from "@/hooks/use-route"
import { btcUnit, explorerFor, networkLabel } from "@/lib/config"
import { isDeskOrder } from "@/lib/desk"
import { btc, gnot, num, rate, short, shortAddress } from "@/lib/format"
import type { Order } from "@/lib/types"
import { cn } from "@/lib/utils"

const byRate = (a: Order, b: Order) => rate(a.price_sats, a.ugnot) - rate(b.price_sats, b.ugnot) || a.id - b.id

export function MarketPage({ sell }: { sell: boolean }) {
  const { orders, relay, loading, updatedAt } = useChain()
  // Nothing read yet: show placeholders, not "0" and empty-state copy.
  const initial = loading && updatedAt === null
  const count = (n: number) => (initial ? <Skeleton className="inline-block h-3.5 w-3 align-middle" /> : n)
  const rows = <div className="flex flex-col gap-2 p-4" aria-busy="true" aria-label="Loading orders">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
  const [filter, setFilter] = useState("")
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const match = (o: Order) => !filter.trim() || o.seller.toLowerCase().includes(filter.trim().toLowerCase())
  const open = useMemo(() => orders.filter((o) => o.status === "open").sort(byRate), [orders])
  const reserved = useMemo(() => orders.filter((o) => o.status === "reserved"), [orders])
  const filled = useMemo(() => orders.filter((o) => o.status === "filled"), [orders])
  const selected = open.find((o) => o.id === selectedId) ?? open[0] ?? null
  const largest = Math.max(1, ...open.map((o) => o.ugnot))
  const shownOpen = open.filter(match)

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[820px] text-[15px] text-muted-foreground">
        <span className="font-medium text-foreground">Realm Tap checks Bitcoin’s proof-of-work on Gno.land</span>, so a realm can take real
        bitcoin with no bridge and no custodian. Trade GNOT for bitcoin here, mint a{" "}
        <a href="#/gnomes" className="font-medium text-foreground underline underline-offset-4">Sats Gnome</a>, post on the{" "}
        <a href="#/wall" className="font-medium text-foreground underline underline-offset-4">wall</a>, or{" "}
        <a href="#/build" className="font-medium text-foreground underline underline-offset-4">take bitcoin in your own realm</a>.
        No wallet? <a href="#/replay" className="font-medium text-foreground underline underline-offset-4">Watch a payment get proven</a> and ask the realm yourself.
      </p>
      <section aria-labelledby="chain-h" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="chain-h" className="text-[15px] font-semibold">Bitcoin blocks verified on Gno</h2>
            <span className="text-[13px] text-muted-foreground">
              {relay ? networkLabel(relay.network) : <Skeleton className="inline-block h-3 w-14 align-middle" />} · payouts only count work in these headers
            </span>
          </div>
          <a href="#/how/work" className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Why some blocks barely count
          </a>
        </div>
        <div className="hidden sm:block"><BlockStrip /></div>
        <div className="sm:hidden"><BlockStrip count={6} compact /></div>
      </section>

      <div className="flex flex-wrap items-stretch gap-6">
        <div className="flex min-w-0 flex-[999_1_620px]">
          <Card className="min-w-0 flex-1 gap-0 overflow-hidden py-0">
            <Tabs defaultValue="open" className="flex-1 gap-0">
              <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3.5">
                <h1 className="mr-1 text-lg font-semibold tracking-tight">Order book</h1>
                <TabsList>
                  <TabsTrigger value="open">Open <span className="text-muted-foreground tabular-nums">{count(open.length)}</span></TabsTrigger>
                  <TabsTrigger value="reserved">Reserved <span className="text-muted-foreground tabular-nums">{count(reserved.length)}</span></TabsTrigger>
                  <TabsTrigger value="filled">Settled <span className="text-muted-foreground tabular-nums">{count(filled.length)}</span></TabsTrigger>
                </TabsList>
                <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
                  <Input type="search" placeholder="Filter by seller" aria-label="Filter by seller" value={filter}
                    onChange={(e) => setFilter(e.target.value)} className="h-8 min-w-0 flex-1 sm:w-44 sm:flex-none" />
                  <ButtonLink href="#/sell" variant="outline" size="sm"><PlusIcon />Sell GNOT</ButtonLink>
                </div>
                {relay?.network === "bitcoin-testnet4" && (
                  <p className="w-full text-[13px] text-muted-foreground">
                    Paid in Bitcoin testnet4 coins, which have no real value. 1 tBTC = 100,000,000 sats.
                    {orders.some(isDeskOrder) && (
                      <>
                        {" "}Orders marked Desk are posted by{" "}
                        <a href="#/desk" className="font-medium text-foreground underline underline-offset-4">an agent on a limited key</a>.
                      </>
                    )}
                  </p>
                )}
              </div>

              <TabsContent value="open">
                {initial ? (
                  rows
                ) : shownOpen.length === 0 ? (
                  <Empty action={false}>{filter ? "No open order from that seller." : "No open orders right now. Use Sell GNOT to start the book."}</Empty>
                ) : (
                  <>
                    <Table className="hidden tabular-nums md:table">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="h-9 pl-4">Price <span className="font-normal text-muted-foreground">sats per GNOT ↑</span></TableHead>
                          <TableHead className="h-9 text-right text-muted-foreground">Amount</TableHead>
                          <TableHead className="h-9 text-right text-muted-foreground">Total</TableHead>
                          <TableHead className="h-9 text-muted-foreground">Seller</TableHead>
                          <TableHead className="h-9 pr-4 text-right text-muted-foreground">Deposit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {shownOpen.map((o) => (
                          <TableRow key={o.id} data-state={selected?.id === o.id ? "selected" : undefined} tabIndex={0}
                            aria-selected={selected?.id === o.id} className="cursor-pointer"
                            onClick={() => setSelectedId(o.id)} onKeyDown={(e) => e.key === "Enter" && setSelectedId(o.id)}>
                            <TableCell className="py-3 pl-4">
                              <span className="text-[15px] font-semibold">{num(rate(o.price_sats, o.ugnot))}</span>
                              <span className="ml-2 font-mono text-[11px] text-muted-foreground">#{o.id}</span>
                            </TableCell>
                            <TableCell className="py-3 text-right">
                              <span className="inline-flex items-center justify-end gap-3">
                                <DepthBar value={o.ugnot / largest} strong={selected?.id === o.id} />
                                <span className="min-w-[76px] font-medium">{gnot(o.ugnot)} GNOT</span>
                              </span>
                            </TableCell>
                            <TableCell className="py-3 text-right text-muted-foreground">
                              {num(o.price_sats)} sats
                              <span className="block text-xs">{btc(o.price_sats)} {btcUnit(relay?.network)}</span>
                            </TableCell>
                            <TableCell className="py-3 font-mono text-xs text-muted-foreground" title={o.seller}>{shortAddress(o.seller)}{isDeskOrder(o) && <DeskTag />}</TableCell>
                            <TableCell className="py-3 pr-4 text-right text-muted-foreground">{gnot(o.deposit_ugnot)} GNOT</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <ul className="flex flex-col md:hidden">
                      {shownOpen.map((o) => (
                        <li key={o.id} className="border-b last:border-b-0">
                          <a href={`#/order/${o.id}`} className="flex items-center gap-3 px-4 py-3.5">
                            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                              <span className="flex items-baseline justify-between gap-2 tabular-nums">
                                <span className="text-base font-semibold">{gnot(o.ugnot)} GNOT</span>
                                <span className="text-[13px]"><span className="font-medium">{num(rate(o.price_sats, o.ugnot))}</span> <span className="text-muted-foreground">sats each</span></span>
                              </span>
                              <DepthBar value={o.ugnot / largest} wide />
                              <span className="text-xs text-muted-foreground tabular-nums">{num(o.price_sats)} sats total ({btc(o.price_sats)} {btcUnit(relay?.network)}) · #{o.id}{isDeskOrder(o) && <DeskTag />}</span>
                            </span>
                            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </TabsContent>

              <TabsContent value="reserved">
                {initial ? (
                  rows
                ) : reserved.filter(match).length === 0 ? (
                  <Empty action={false}>No order is reserved right now.</Empty>
                ) : (
                  <Table className="tabular-nums">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="h-9 pl-4">Price</TableHead>
                        <TableHead className="h-9 text-right text-muted-foreground">Amount</TableHead>
                        <TableHead className="h-9 text-muted-foreground">Reserved by</TableHead>
                        <TableHead className="h-9 pr-4 text-right text-muted-foreground">Blocks left to pay</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reserved.filter(match).map((o) => (
                        <TableRow key={o.id} className="cursor-pointer" tabIndex={0} onClick={() => go(`/order/${o.id}`)} onKeyDown={(e) => e.key === "Enter" && go(`/order/${o.id}`)}>
                          <TableCell className="py-3 pl-4"><span className="text-[15px] font-semibold">{num(rate(o.price_sats, o.ugnot))}</span><span className="ml-2 font-mono text-[11px] text-muted-foreground">#{o.id}</span></TableCell>
                          <TableCell className="py-3 text-right font-medium">{gnot(o.ugnot)} GNOT</TableCell>
                          <TableCell className="py-3 font-mono text-xs text-muted-foreground">{o.reservation ? shortAddress(o.reservation.buyer) : "—"}</TableCell>
                          <TableCell className="py-3 pr-4 text-right">{o.reservation ? `about ${num(o.reservation.blocks_left)}` : "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                <p className="border-t px-4 py-3 text-[13px] text-muted-foreground">A reserved order can’t be taken until it settles or its payment window ends.</p>
              </TabsContent>

              <TabsContent value="filled">
                {initial ? (
                  rows
                ) : filled.filter(match).length === 0 ? (
                  <Empty action={false}>No order has settled yet.</Empty>
                ) : (
                  <Table className="tabular-nums">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="h-9 pl-4">Price</TableHead>
                        <TableHead className="h-9 text-right text-muted-foreground">Amount</TableHead>
                        <TableHead className="h-9 pr-4 text-muted-foreground">Bitcoin transaction</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filled.filter(match).map((o) => (
                        <TableRow key={o.id}>
                          <TableCell className="py-3 pl-4"><a href={`#/order/${o.id}`} className="hover:underline"><span className="text-[15px] font-semibold">{num(rate(o.price_sats, o.ugnot))}</span><span className="ml-2 font-mono text-[11px] text-muted-foreground">#{o.id}</span></a></TableCell>
                          <TableCell className="py-3 text-right font-medium">{gnot(o.ugnot)} GNOT</TableCell>
                          <TableCell className="py-3 pr-4 font-mono text-xs">
                            <a href={`${explorerFor(relay?.network)}/tx/${o.filled_tx}`} target="_blank" rel="noopener noreferrer" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{short(o.filled_tx, 6)}</a>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>
            </Tabs>
            <div className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 border-t px-4 py-3 text-xs text-muted-foreground tabular-nums">
              <span>Live from the swap realm. Bars compare each order’s size with the largest.</span>
              {open.length > 0 && (
                <span>
                  {gnot(open.reduce((sum, o) => sum + o.ugnot, 0))} GNOT for sale · {num(rate(open[0].price_sats, open[0].ugnot))}
                  {open.length > 1 ? ` to ${num(rate(open[open.length - 1].price_sats, open[open.length - 1].ugnot))}` : ""} sats
                </span>
              )}
            </div>
          </Card>
        </div>
        <div className="hidden flex-[1_1_320px] md:flex md:max-w-[380px]">
          <BuyPanel order={selected} loading={initial} className="flex-1" label={selected && selected.id === open[0]?.id ? "Cheapest order" : "Selected order"} />
        </div>
      </div>

      <SellSheet open={sell} onOpenChange={(value) => !value && go("/market")} />
    </div>
  )
}

/** Marks an order the agent desk posted. */
function DeskTag() {
  return <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-sans text-[11px] text-foreground">Desk</span>
}

function DepthBar({ value, strong = false, wide = false }: { value: number; strong?: boolean; wide?: boolean }) {
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-muted", wide ? "w-full" : "w-20")} aria-hidden="true">
      <span className={cn("block h-full rounded-full", strong ? "bg-foreground" : "bg-muted-foreground")} style={{ width: `${Math.max(4, Math.round(value * 100))}%` }} />
    </span>
  )
}

function Empty({ children, action = true }: { children: React.ReactNode; action?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p className="max-w-[44ch] text-muted-foreground">{children}</p>
      {action && <ButtonLink href="#/sell" variant="outline" size="sm"><PlusIcon />List GNOT for sale</ButtonLink>}
    </div>
  )
}
