import { Skeleton } from "@/components/ui/skeleton"
import { useChain } from "@/hooks/use-chain"
import { isMinDifficulty } from "@/lib/btc"
import { ago, num } from "@/lib/format"
import { cn } from "@/lib/utils"

/** The latest Bitcoin blocks the relay realm has verified, oldest first, with how much work each carries. */
export function BlockStrip({ count = 8, compact = false }: { count?: number; compact?: boolean }) {
  const { relay, blocks, bitcoinTip, loading } = useChain()
  if (loading && !relay) {
    return (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(124px,1fr))] gap-2">
        {Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-[86px] rounded-[10px]" />)}
      </div>
    )
  }
  if (!relay) return null
  const testnet = relay.network === "bitcoin-testnet4"
  const verified = blocks.filter((b) => b.height <= relay.tip).slice(0, count).reverse()
  const lag = bitcoinTip !== null ? Math.max(0, bitcoinTip - relay.tip) : 0

  return (
    <ol
      aria-label="Latest blocks verified on Gno, oldest first"
      className={cn(
        compact
          ? "-mx-4 flex gap-1.5 overflow-x-auto px-4 pt-0.5 pb-1 outline-offset-[-3px]"
          : "grid grid-cols-[repeat(auto-fit,minmax(124px,1fr))] gap-2",
      )}
    >
      {verified.map((block) => {
        const tip = block.height === relay.tip
        const full = !testnet || !isMinDifficulty(block)
        return (
          <li
            key={block.id}
            className={cn(
              "flex flex-col gap-2 rounded-[10px] border bg-card px-3 py-2.5",
              compact && "w-[84px] shrink-0 gap-1.5 px-2 py-2",
              tip && "border-brand ring-[3px] ring-brand-wash",
            )}
          >
            <span className="flex flex-col">
              <span className="font-mono text-xs whitespace-nowrap">{num(block.height)}</span>
              {!compact && <span className="text-[11px] whitespace-nowrap text-muted-foreground">{ago(block.timestamp)}</span>}
            </span>
            <span className="block h-1 overflow-hidden rounded-full bg-muted">
              <span
                className={cn("block h-full rounded-full", tip ? "bg-brand" : full ? "bg-foreground" : "bg-input")}
                style={{ width: full ? "100%" : "6%" }}
              />
            </span>
            {!compact && (
              <span className={cn("text-xs whitespace-nowrap", full ? "font-medium" : "text-muted-foreground")}>
                {tip ? "Tip · " : ""}
                {full ? (tip ? "full work" : "Full work") : "Min difficulty"}
              </span>
            )}
          </li>
        )
      })}
      {!compact && (
        <li className="flex flex-col justify-center gap-0.5 rounded-[10px] border border-dashed border-input px-3 py-2.5 text-xs text-muted-foreground">
          {lag > 0 ? (
            <>
              <span className="whitespace-nowrap">{lag} newer on Bitcoin</span>
              <span className="whitespace-nowrap">not relayed yet</span>
            </>
          ) : (
            <>
              <span>Next block</span>
              <span className="whitespace-nowrap">not mined yet</span>
            </>
          )}
        </li>
      )}
    </ol>
  )
}
