import { useState } from "react"
import { toast } from "sonner"
import { Action } from "@/components/kit"
import { usePending } from "@/hooks/use-pending"
import { go } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, switchNetwork } from "@/lib/config"
import { mySponsored, startSponsoredMint } from "@/lib/sponsor"
import { cn } from "@/lib/utils"

/**
 * Asks the sponsor Worker to order a gnome and pay for it, then opens the page that follows it. With
 * Adena connected the gnome is sent to that account. Someone who already has one gets back to it. The
 * sponsor's accounts live on the Onyx testnet, so on mainnet the button switches there.
 */
export function FreeGnomeButton({ className, label = "Start and watch", disabled }: { className?: string; label?: string; disabled?: boolean }) {
  const [mine] = useState(mySponsored)
  const { account } = useWallet()
  const [start, starting] = usePending(async () => {
    try {
      go(`/gnomes/watch/${await startSponsoredMint(account)}`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  })
  if (!CONFIG.sponsor) return <button type="button" className={cn("btn", className)} onClick={() => switchNetwork("onyx")}>Get one on the testnet</button>
  if (mine) return <a className={cn("btn", className)} href={`#/gnomes/watch/${mine}`}>Open my free gnome</a>
  return <Action className={className} busy={starting} disabled={disabled} onClick={start}>{starting ? "Paying for it" : label}</Action>
}
