import { CopyIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

export async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error(`Couldn’t copy the ${what.toLowerCase()}`)
  }
}

export function CopyIconButton({ text, what }: { text: string; what: string }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Copy ${what.toLowerCase()}`} onClick={() => copy(text, what)}>
      <CopyIcon />
    </Button>
  )
}
