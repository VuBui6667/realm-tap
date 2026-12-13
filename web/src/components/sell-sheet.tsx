import { useMemo, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useChain } from "@/hooks/use-chain"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG } from "@/lib/config"
import { decimalOnly, digitsOnly, gnot, num, rate } from "@/lib/format"

// The realm accepts native segwit (P2WPKH, P2WSH) and taproot outputs.
const addressPattern = (network?: string) =>
  network === "bitcoin-mainnet" ? /^bc1[qp][02-9ac-hj-np-z]{38,58}$/ : /^tb1[qp][02-9ac-hj-np-z]{38,58}$/

export function SellSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { config, orders } = useChain()
  const { busy, call } = useWallet()
  const [amount, setAmount] = useState("25")
  const [price, setPrice] = useState("25000")
  const [address, setAddress] = useState("")
  const [touched, setTouched] = useState(false)

  const prefix = config?.network === "bitcoin-mainnet" ? "bc1" : "tb1"
  const ugnot = Math.round(Number(amount) * 1e6)
  const sats = Math.round(Number(price))
  const cheapest = useMemo(() => {
    const open = orders.filter((o) => o.status === "open")
    return open.length ? Math.min(...open.map((o) => rate(o.price_sats, o.ugnot))) : null
  }, [orders])
  const deposit = Math.max(config?.min_deposit_ugnot ?? 1e6, Math.floor((ugnot * (config?.deposit_bps ?? 100)) / 10_000))

  const errors = {
    amount:
      !(ugnot > 0) ? "Enter how much GNOT to sell."
      : config && ugnot < config.min_order_ugnot ? `At least ${gnot(config.min_order_ugnot)} GNOT.`
      : config && ugnot > config.max_order_ugnot ? `At most ${gnot(config.max_order_ugnot)} GNOT per order.`
      : null,
    price:
      !(sats > 0) ? "Enter a price in sats."
      : config && sats < config.min_price_sats ? `At least ${num(config.min_price_sats)} sats.`
      : null,
    address: !addressPattern(config?.network).test(address.trim()) ? `A ${prefix}q… or ${prefix}p… address.` : null,
  }
  const valid = !errors.amount && !errors.price && !errors.address

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!valid) return
    const ok = await call(`List ${gnot(ugnot)} GNOT`, "CreateOrder", [sats, address.trim()], ugnot)
    if (ok) onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="w-full gap-0 sm:max-w-md"
        onCloseAutoFocus={(event) => {
          // The sheet opens from a link (#/sell), not a Radix trigger: hand focus back to the Sell button on the page.
          const opener = document.querySelector<HTMLElement>('main a[href="#/sell"]')
          if (opener) {
            event.preventDefault()
            opener.focus()
          }
        }}
      >
        <form onSubmit={submit} className="flex h-full flex-col" noValidate>
          <SheetHeader className="border-b p-6">
            <SheetTitle className="text-lg">List GNOT for sale</SheetTitle>
            <SheetDescription>
              Your GNOT stays locked in the realm until a buyer’s Bitcoin payment is proven, or you cancel.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
            {CONFIG.network === "mainnet" && config?.network !== "bitcoin-mainnet" && (
              <Alert variant="destructive">
                <AlertTitle>Real GNOT for test bitcoin</AlertTitle>
                <AlertDescription>
                  On Gno.land mainnet your GNOT has value, but this market is paid in Bitcoin testnet4 coins, which have none. List only what you’re happy to give away, or try it on the testnet.
                </AlertDescription>
              </Alert>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="sell-gnot">Amount to sell</Label>
              <div className="relative">
                <Input id="sell-gnot" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(decimalOnly(e.target.value))}
                  aria-invalid={touched && !!errors.amount} aria-describedby="sell-gnot-help" className="h-11 pr-16 text-base tabular-nums" />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-muted-foreground">GNOT</span>
              </div>
              <span id="sell-gnot-help" className={touched && errors.amount ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                {touched && errors.amount ? errors.amount : config ? `Between ${gnot(config.min_order_ugnot)} and ${num(config.max_order_ugnot / 1e6)} GNOT.` : " "}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sell-sats">Price for all of it</Label>
              <div className="relative">
                <Input id="sell-sats" inputMode="numeric" autoComplete="off" maxLength={15} value={price} onChange={(e) => setPrice(digitsOnly(e.target.value))}
                  aria-invalid={touched && !!errors.price} aria-describedby="sell-sats-help" className="h-11 pr-14 text-base tabular-nums" />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-muted-foreground">sats</span>
              </div>
              <span id="sell-sats-help" className={touched && errors.price ? "text-xs text-destructive" : "text-xs text-muted-foreground tabular-nums"}>
                {touched && errors.price
                  ? errors.price
                  : ugnot > 0 && sats > 0
                    ? `${num(rate(sats, ugnot))} sats per GNOT.${cheapest !== null ? ` The cheapest open order asks ${num(cheapest)}.` : " No other order is open."}`
                    : " "}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sell-addr">Your Bitcoin address</Label>
              <Input id="sell-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={`${prefix}q…`}
                autoComplete="off" spellCheck={false} aria-invalid={touched && !!errors.address} aria-describedby="sell-addr-help"
                className="h-11 font-mono text-[13px]" />
              <span id="sell-addr-help" className={touched && errors.address ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                {touched && errors.address ? errors.address : "A fresh native segwit or taproot address you control. Each address can serve one order only."}
              </span>
            </div>
            <Separator />
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 text-[13px] tabular-nums">
              <dt className="text-muted-foreground">Locked now</dt>
              <dd className="text-right">{!errors.amount ? `${gnot(ugnot)} GNOT` : "—"}</dd>
              <dt className="text-muted-foreground">Buyer’s deposit</dt>
              <dd className="text-right">{!errors.amount ? `${gnot(deposit)} GNOT, yours if they don’t pay` : "—"}</dd>
              <dt className="text-muted-foreground">You receive</dt>
              <dd className="text-right font-medium">{!errors.price ? `${num(sats)} sats or a few more` : "—"}</dd>
            </dl>
          </div>
          <SheetFooter className="flex-row gap-2 border-t px-4 py-6 sm:px-6">
            <SheetClose asChild>
              <Button type="button" variant="outline" size="lg" className="min-w-0 flex-1">Cancel</Button>
            </SheetClose>
            <Button type="submit" size="lg" className="min-w-0 flex-[2]" disabled={!!busy} loading={!!busy?.startsWith("List")}>
              {busy?.startsWith("List") ? "Waiting for Adena…" : !errors.amount ? `Lock ${gnot(ugnot)} GNOT and list` : "Lock GNOT and list"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
