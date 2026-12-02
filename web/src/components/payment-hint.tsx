import { TriangleAlertIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { useChain } from "@/hooks/use-chain"
import { feeRates } from "@/lib/btc"
import { blocksToTime, num } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * What a payer needs before sending: how long is left (in blocks of work, so minimum-difficulty
 * blocks don't count) and a fee that gets mined in time. Shown until the payment is seen.
 */
export function PaymentHint({ network, blocksLeft, className }: { network: string; blocksLeft: number; className?: string }) {
  const { updatedAt } = useChain()
  const [fee, setFee] = useState<number | null>(null)
  useEffect(() => {
    feeRates(network).then((r) => setFee(Math.max(1, Math.ceil(r.halfHourFee))), () => setFee(null))
  }, [network, updatedAt])
  const tight = blocksLeft <= 3
  return (
    <div className={cn("flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-[13px]", tight ? "bg-destructive/10 text-destructive" : "bg-muted", className)}>
      {tight && <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      <span>
        {blocksLeft > 0 ? (
          <>
            About <strong className="font-semibold tabular-nums">{num(blocksLeft)}</strong> {blocksLeft === 1 ? "block" : "blocks"} left to pay ({blocksToTime(blocksLeft)}).{" "}
          </>
        ) : (
          <>The payment window has closed. Don’t pay now. </>
        )}
        {blocksLeft > 0 && (
          <span className={tight ? undefined : "text-muted-foreground"}>
            {fee ? <>Use a fee of at least <strong className="font-semibold tabular-nums">{num(fee)} sat/vB</strong> so it’s mined in time. </> : "Use your wallet’s normal fee so it’s mined in time. "}
            {network !== "bitcoin-mainnet" && "Easy blocks that anyone can mine on testnet don’t use up the window."}
          </span>
        )}
      </span>
    </div>
  )
}
