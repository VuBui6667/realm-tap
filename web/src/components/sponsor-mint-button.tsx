import { useState } from "react"
import { ArrowLeftRightIcon, EyeIcon, HandCoinsIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { go } from "@/hooks/use-route"
import { usePending } from "@/hooks/use-pending"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, switchNetwork } from "@/lib/config"
import { mySponsored, startSponsoredMint } from "@/lib/sponsor"

/**
 * "No wallet? We pay the test sats": asks the sponsor Worker to order a gnome and pay for it, then
 * opens the page that follows the proof. With Adena connected, the gnome is sent to that address once
 * minted. A visitor who already has one gets a link back to it. The sponsor's accounts live on the
 * Onyx testnet, so on mainnet the button offers to switch there instead.
 */
export function SponsorMintButton({ disabled = false, variant = "outline" }: { disabled?: boolean; variant?: "default" | "outline" }) {
  const [sponsored] = useState(mySponsored)
  const { account } = useWallet()
  const [sponsor, sponsoring] = usePending(async () => {
    try {
      go(`/gnomes/watch/${await startSponsoredMint(account)}`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  })

  if (!CONFIG.sponsor) {
    return (
      <Button variant={variant} onClick={() => switchNetwork("onyx")} title="Sponsored gnomes run on the Onyx testnet, where the sats and the gas are free">
        <ArrowLeftRightIcon />No wallet? Try it free on testnet
      </Button>
    )
  }
  if (sponsored) {
    return <ButtonLink href={`#/gnomes/watch/${sponsored}`} variant={variant}><EyeIcon />Watch your sponsored gnome</ButtonLink>
  }
  return (
    <Button variant={variant} onClick={sponsor} loading={sponsoring} disabled={disabled} title={account ? "We pay the test sats; the gnome comes to your connected wallet" : "We pay the test sats; you watch the payment get proven"}>
      {!sponsoring && <HandCoinsIcon />}
      {sponsoring ? "Paying the test sats…" : "No wallet? We pay the test sats"}
    </Button>
  )
}
