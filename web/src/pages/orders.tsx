import { PlusIcon } from "lucide-react"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useChain } from "@/hooks/use-chain"
import { useWallet } from "@/hooks/use-wallet"
import { blocksToTime, gnot, num, shortAddress } from "@/lib/format"
import type { Order } from "@/lib/types"

export function OrdersPage() {
  const { orders, relay } = useChain()
  const { account, connect, busy, call } = useWallet()

  if (!account) {
    return (
      <div className="mx-auto flex max-w-[560px] flex-col items-center gap-3 py-16 text-center">
        <h1 className="text-[28px] font-semibold tracking-tight">My orders</h1>
        <p className="text-muted-foreground">Connect Adena to see the orders you reserved and the GNOT you listed.</p>
        <Button onClick={connect}>Connect wallet</Button>
      </div>
    )
  }

  // After a claim the realm forgets the buyer, so "buying" covers live reservations only.
  const buying = orders.filter((o) => o.reservation?.buyer === account)
  const selling = orders.filter((o) => o.seller === account)
  const due = buying.find((o) => o.status === "reserved")
  const tip = relay?.tip ?? 0

  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">My orders</h1>
          <p className="text-muted-foreground">
            Reservations you hold and GNOT you listed, for <span className="font-mono text-[13px]">{shortAddress(account)}</span>.
          </p>
        </div>
        <ButtonLink href="#/" variant="outline">Back to market</ButtonLink>
      </div>

      {due?.reservation && (
        <a href={`#/order/${due.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-brand-wash px-5 py-4">
          <span className="size-2 shrink-0 rounded-full bg-brand ring-4 ring-card" aria-hidden="true" />
          <span className="flex min-w-[280px] flex-1 flex-col">
            <span className="font-semibold">Order {due.id} is waiting for your payment</span>
            <span className="text-[13px] text-brand-ink">
              Send exactly {num(due.reservation.sats)} sats before block {num(due.reservation.deadline)}, {blocksToTime(Math.max(0, due.reservation.deadline - tip))} from now.
            </span>
          </span>
          <span className="font-medium whitespace-nowrap">Pay now →</span>
        </a>
      )}

      <Tabs defaultValue={selling.length && !buying.length ? "selling" : "buying"} className="gap-4">
        <TabsList>
          <TabsTrigger value="buying">Buying <span className="text-muted-foreground tabular-nums">{buying.length}</span></TabsTrigger>
          <TabsTrigger value="selling">Selling <span className="text-muted-foreground tabular-nums">{selling.length}</span></TabsTrigger>
        </TabsList>
        <TabsContent value="buying">
          {buying.length === 0 ? (
            <EmptyCard title="No reservations" text="Reserve an order on the market to buy GNOT with bitcoin. Settled purchases show up in your wallet’s history." href="#/" action="Go to the market" />
          ) : (
            <OrderTable orders={buying} />
          )}
        </TabsContent>
        <TabsContent value="selling">
          {selling.length === 0 ? (
            <EmptyCard title="You haven’t listed any GNOT" text="Set a price in sats and a Bitcoin address. Buyers pay you directly; the realm releases your GNOT only after it proves the payment." href="#/sell" action="List GNOT for sale" />
          ) : (
            <OrderTable orders={selling} onCancel={(o) => call(`Cancel order ${o.id}`, "CancelOrder", [o.id])} busy={!!busy} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function OrderTable({ orders, onCancel, busy }: { orders: Order[]; onCancel?: (o: Order) => void; busy?: boolean }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-10 pl-5 text-muted-foreground">Order</TableHead>
            <TableHead className="h-10 text-muted-foreground">Status</TableHead>
            <TableHead className="h-10 text-right text-muted-foreground">GNOT</TableHead>
            <TableHead className="h-10 text-right text-muted-foreground">Sats</TableHead>
            <TableHead className="h-10 text-muted-foreground">Detail</TableHead>
            <TableHead className="h-10 pr-5 text-right"><span className="sr-only">Action</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell className="py-4 pl-5 font-mono text-xs text-muted-foreground">#{o.id}</TableCell>
              <TableCell className="py-4"><StatusBadge status={o.status} label={o.status === "reserved" ? "Waiting for payment" : undefined} /></TableCell>
              <TableCell className="py-4 text-right font-medium">{gnot(o.ugnot)}</TableCell>
              <TableCell className="py-4 text-right">{num(o.reservation?.sats ?? o.price_sats)}</TableCell>
              <TableCell className="py-4 text-muted-foreground">
                {o.reservation ? `Pay before block ${num(o.reservation.deadline)}` : o.status === "open" ? `Pays to ${shortAddress(o.btc_address)}` : o.status === "filled" ? "Released to the buyer" : "Cancelled"}
              </TableCell>
              <TableCell className="py-4 pr-5 text-right">
                <span className="inline-flex gap-2">
                  {onCancel && o.status === "open" && <Button variant="ghost" size="sm" disabled={busy} onClick={() => onCancel(o)}>Cancel</Button>}
                  <ButtonLink href={`#/order/${o.id}`} size="sm" variant={o.status === "reserved" && !onCancel ? "default" : "outline"}>
                    {o.status === "reserved" && !onCancel ? "Pay" : "Open"}
                  </ButtonLink>
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}

function EmptyCard({ title, text, href, action }: { title: string; text: string; href: string; action: string }) {
  return (
    <Card className="items-center gap-3 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted"><PlusIcon className="size-[18px]" aria-hidden="true" /></span>
      <span className="font-semibold">{title}</span>
      <span className="max-w-[44ch] px-6 text-muted-foreground">{text}</span>
      <ButtonLink href={href} className="mt-2">{action}</ButtonLink>
    </Card>
  )
}
