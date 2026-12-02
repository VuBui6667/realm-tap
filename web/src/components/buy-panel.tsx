import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { relayFresh } from "@/components/app-header"
import { useChain } from "@/hooks/use-chain"
import { go } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { blocksToTime, gnot, num } from "@/lib/format"
import type { Order } from "@/lib/types"
import { cn } from "@/lib/utils"

/** The right-hand panel on Market, and the body of an open order's page. */
export function BuyPanel({ order, className, label = "Selected order", loading = false }: { order: Order | null; className?: string; label?: string; loading?: boolean }) {
  const { config, relay } = useChain()
  const { account, busy, call } = useWallet()

  if (loading) {
    return (
      <Card className={cn("gap-4", className)} aria-busy="true" aria-label="Loading the order book">
        <CardHeader className="gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </CardContent>
        <CardFooter className="mt-auto">
          <Skeleton className="h-10 w-full" />
        </CardFooter>
      </Card>
    )
  }

  if (!order) {
    return (
      <Card className={cn("gap-3", className)}>
        <CardHeader>
          <CardTitle className="text-lg">Nothing to buy yet</CardTitle>
          <CardDescription>
            No one has GNOT listed right now. List some yourself, or come back later: this page refreshes every 30 seconds.
          </CardDescription>
        </CardHeader>
        <CardFooter className="mt-auto">
          <ButtonLink href="#/sell" variant="outline" className="w-full">List GNOT for sale</ButtonLink>
        </CardFooter>
      </Card>
    )
  }

  const mine = account === order.seller
  const nextSats = order.price_sats + order.reservations + 1
  const payWindow = config?.pay_window ?? 12
  const confirmations = config?.min_confirmations ?? 2
  const fresh = relayFresh(relay?.time)

  const reserve = async () => {
    const ok = await call(`Reserve order ${order.id}`, "Reserve", [order.id], order.deposit_ugnot)
    if (ok) go(`/order/${order.id}`)
  }

  return (
    <Card className={cn("gap-5", className)}>
      <CardHeader>
        <CardDescription>
          {label} · <span className="font-mono">#{order.id}</span>
        </CardDescription>
        <CardTitle className="text-2xl tracking-tight">Buy {gnot(order.ugnot)} GNOT</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-0.5 rounded-[10px] bg-muted px-4 py-3.5">
          <span className="text-[13px] text-muted-foreground">You pay</span>
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {num(nextSats)} <span className="text-[15px] font-medium tracking-normal text-muted-foreground">sats</span>
          </span>
          <span className="text-xs text-muted-foreground">
            the price of {num(order.price_sats)} plus {order.reservations + 1} that mark the payment as yours
          </span>
        </div>
        <ol className="flex flex-col gap-3 text-[13px]">
          {[
            ["Reserve.", "The order is held for you alone."],
            [`Pay within ${payWindow} blocks.`, `The exact amount, from any Bitcoin wallet (${blocksToTime(payWindow)}).`],
            ["Receive GNOT.", `Released after ${confirmations} confirmations of work. No one has to approve it.`],
          ].map(([title, note], i) => (
            <li key={title} className="flex gap-2.5">
              <span className="grid size-5 shrink-0 place-items-center rounded-full border text-[11px] font-semibold">{i + 1}</span>
              <span>
                <span className="font-medium">{title}</span> <span className="text-muted-foreground">{note}</span>
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
      <CardFooter className="mt-auto flex-col items-stretch gap-2">
        {mine ? (
          <>
            <Button variant="outline" size="lg" disabled={!!busy} loading={busy === `Cancel order ${order.id}`} onClick={() => call(`Cancel order ${order.id}`, "CancelOrder", [order.id])}>
              Cancel my order
            </Button>
            <span className="text-center text-xs text-muted-foreground">This is your order. Cancelling returns your {gnot(order.ugnot)} GNOT.</span>
          </>
        ) : (
          <>
            <Button size="lg" disabled={!!busy || !fresh} loading={!!busy?.startsWith("Reserve")} onClick={reserve}>
              {busy?.startsWith("Reserve") ? "Waiting for Adena…" : `Reserve with ${gnot(order.deposit_ugnot)} GNOT deposit`}
            </Button>
            <span className="text-center text-xs text-muted-foreground">
              {fresh
                ? "The deposit comes back when the order settles."
                : "The relay is more than 3 hours behind Bitcoin, so the realm refuses new reservations for now."}
            </span>
          </>
        )}
      </CardFooter>
    </Card>
  )
}
