import { useState } from "react"
import { EyeIcon, HandCoinsIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { go } from "@/hooks/use-route"
import { usePending } from "@/hooks/use-pending"
import { mySponsored, startSponsoredMint } from "@/lib/sponsor"

/**
 * "No wallet? We pay the test sats": asks the sponsor Worker to order a gnome and pay for it, then
 * opens the page that follows the proof. A visitor who already has one gets a link back to it.
 */
export function SponsorMintButton({ disabled = false, variant = "outline" }: { disabled?: boolean; variant?: "default" | "outline" }) {
  const [sponsored] = useState(mySponsored)
  const [sponsor, sponsoring] = usePending(async () => {
    try {
      go(`/gnomes/watch/${await startSponsoredMint()}`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  })

  if (sponsored) {
    return <ButtonLink href={`#/gnomes/watch/${sponsored}`} variant={variant}><EyeIcon />Watch your sponsored gnome</ButtonLink>
  }
  return (
    <Button variant={variant} onClick={sponsor} loading={sponsoring} disabled={disabled} title="We pay the test sats; you watch the payment get proven">
      {!sponsoring && <HandCoinsIcon />}
      {sponsoring ? "Paying the test sats…" : "No wallet? We pay the test sats"}
    </Button>
  )
}
