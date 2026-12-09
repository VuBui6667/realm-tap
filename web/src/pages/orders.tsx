import { PlusIcon } from "lucide-react"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useChain } from "@/hooks/use-chain"
import { usePayments, type PaymentItem } from "@/hooks/use-payments"
import { useWallet } from "@/hooks/use-wallet"
import { blocksToTime, gnot, num, shortAddress } from "@/lib/format"
import type { Order } from "@/lib/types"

export function OrdersPage() {
  const { orders } = useChain()
  const { account, restoring, connecting, connect, busy, call } = useWallet()
  const payments = usePayments(account)

  if (!account && restoring) {
    return (
      <div className="mx-auto flex max-w-[1120px] flex-col gap-6" aria-busy="true" aria-label="Reconnecting your wallet">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-5 w-80" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-40" />
      </div>
    )
  }
  if (!account) {
    return (
      <div className="mx-auto flex max-w-[560px] flex-col items-center gap-3 py-16 text-center">
        <h1 className="text-[28px] font-semibold tracking-tight">My activity</h1>
        <p className="text-muted-foreground">Connect Adena to see your swap orders and the bitcoin payments you started: gnomes, wall posts and invoices.</p>
        <Button onClick={connect} loading={connecting}>{connecting ? "Connecting…" : "Connect wallet"}</Button>
      </div>
    )
  }

  // After a claim the realm forgets the buyer, so "buying" covers live reservations only.
  const buying = orders.filter((o) => o.reservation?.buyer === account)
  const selling = orders.filter((o) => o.seller === account)
  const due = buying.find((o) => o.status === "reserved")
  const waitingPayments = payments?.filter((p) => p.state === "waiting").length ?? 0

  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">My activity</h1>
          <p className="text-muted-foreground">
            Swap orders and bitcoin payments for <span className="font-mono text-[13px]">{shortAddress(account)}</span>.
          </p>
        </div>
        <ButtonLink href="#/market" variant="outline">Back to market</ButtonLink>
      </div>

      {due?.reservation && (
        <a href={`#/order/${due.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-brand-wash px-5 py-4">
          <span className="size-2 shrink-0 rounded-full bg-brand ring-4 ring-card" aria-hidden="true" />
          <span className="flex min-w-[280px] flex-1 flex-col">
            <span className="font-semibold">Order {due.id} is waiting for your payment</span>
            <span className="text-[13px] text-brand-ink">
              Send exactly {num(due.reservation.sats)} sats within about {num(due.reservation.blocks_left)} blocks ({blocksToTime(due.reservation.blocks_left)}).
            </span>
          </span>
          <span className="font-medium whitespace-nowrap">Pay now →</span>
        </a>
      )}

      <Tabs defaultValue={buying.length ? "buying" : selling.length ? "selling" : "payments"} className="gap-4">
        <TabsList>
          <TabsTrigger value="buying">Buying <span className="text-muted-foreground tabular-nums">{buying.length}</span></TabsTrigger>
          <TabsTrigger value="selling">Selling <span className="text-muted-foreground tabular-nums">{selling.length}</span></TabsTrigger>
          <TabsTrigger value="payments">
            Payments <span className="text-muted-foreground tabular-nums">{payments ? payments.length : "…"}</span>
            {waitingPayments > 0 && <span className="size-1.5 rounded-full bg-brand" aria-label={`${waitingPayments} waiting`} />}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="buying">
          {buying.length === 0 ? (
            <EmptyCard title="No reservations waiting" text="Reserve an order on the market to buy GNOT with bitcoin. Once a purchase settles the market forgets the buyer, so completed ones show in your wallet’s history, not here." href="#/market" action="Go to the market" />
          ) : (
            <OrderTable orders={buying} />
          )}
        </TabsContent>
        <TabsContent value="selling">
          {selling.length === 0 ? (
            <EmptyCard title="You haven’t listed any GNOT" text="Set a price in sats and a Bitcoin address. Buyers pay you directly; the realm releases your GNOT only after it proves the payment." href="#/sell" action="List GNOT for sale" />
          ) : (
            <OrderTable orders={selling} onCancel={(o) => call(`Cancel order ${o.id}`, "CancelOrder", [o.id])} busy={busy} />
          )}
        </TabsContent>
        <TabsContent value="payments">
          {payments === null ? (
            <Skeleton className="h-40" />
          ) : payments.length === 0 ? (
            <EmptyCard title="No payments yet" text="Mint a Sats Gnome or post on the Bitcoin wall: what you pay for in bitcoin shows up here." href="#/gnomes" action="See the gnomes" />
          ) : (
            <PaymentList items={payments} />
          )}
        </TabsContent>
      </Tabs>

      <p className="text-[13px] text-muted-foreground">
        Orders and payments made on earlier versions of the realms (before the 2 December updates) aren’t listed here; they stay on gnoweb.
      </p>
    </div>
  )
}

function PaymentList({ items }: { items: PaymentItem[] }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <ul className="divide-y">
        {items.map((p) => (
          <li key={p.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
            <span className="flex min-w-0 flex-[1_1_240px] flex-col">
              <span className="text-xs text-muted-foreground">{p.kind}</span>
              <span className="truncate font-medium">{p.title}</span>
            </span>
            <span className="text-right tabular-nums">{num(p.sats)} sats</span>
            <StatusBadge
              status={p.state === "waiting" ? "reserved" : p.state === "done" ? "filled" : "cancelled"}
              label={p.state === "waiting" ? "Waiting for payment" : p.state === "done" ? "Done" : "Expired"}
            />
            <span className="min-w-0 flex-[1_1_180px] text-[13px] text-muted-foreground">{p.detail}</span>
            <ButtonLink href={p.href} size="sm" variant={p.state === "waiting" ? "default" : "outline"}>
              {p.state === "waiting" ? "Pay" : "Open"}
            </ButtonLink>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function OrderTable({ orders, onCancel, busy }: { orders: Order[]; onCancel?: (o: Order) => void; busy?: string | null }) {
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
                {o.reservation ? `About ${num(o.reservation.blocks_left)} blocks left to pay` : o.status === "open" ? `Pays to ${shortAddress(o.btc_address)}` : o.status === "filled" ? "Released to the buyer" : "Cancelled"}
              </TableCell>
              <TableCell className="py-4 pr-5 text-right">
                <span className="inline-flex gap-2">
                  {onCancel && o.status === "open" && <Button variant="ghost" size="sm" disabled={!!busy} loading={busy === `Cancel order ${o.id}`} onClick={() => onCancel(o)}>Cancel</Button>}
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
