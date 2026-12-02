import { CopyIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

/** The older copy path, for pages where the Clipboard API is blocked (embedded browsers, some iframes). */
function copyWithSelection(text: string) {
  const area = Object.assign(document.createElement("textarea"), { value: text, readOnly: true })
  area.style.position = "fixed"
  area.style.opacity = "0"
  document.body.appendChild(area)
  area.select()
  try {
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    area.remove()
  }
}

/** Copies text and says so; returns whether it worked. */
export async function copy(text: string, what: string) {
  let ok = false
  try {
    await navigator.clipboard.writeText(text)
    ok = true
  } catch {
    ok = copyWithSelection(text)
  }
  if (ok) toast.success(`${what} copied`)
  else toast.error(`Couldn’t copy the ${what.toLowerCase()}`)
  return ok
}

export function CopyIconButton({ text, what }: { text: string; what: string }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Copy ${what.toLowerCase()}`} onClick={() => copy(text, what)}>
      <CopyIcon />
    </Button>
  )
}
