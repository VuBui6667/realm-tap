import { useEffect, useState } from "react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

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

/** Copies text; returns whether it worked, and says so only when it did not. */
export async function copy(text: string) {
  let ok = false
  try {
    await navigator.clipboard.writeText(text)
    ok = true
  } catch {
    ok = copyWithSelection(text)
  }
  if (!ok) toast.error("This browser blocked copying. Select the text and copy it yourself.")
  return ok
}

/** Copies, and answers "Copied" for a moment. */
export function useCopy() {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  return [copied, async (text: string) => setCopied(await copy(text))] as const
}

/** A button whose own label answers "Copied". `what` names it for screen readers when the label is just "Copy". */
export function CopyButton({ text, children = "Copy", what, className = "line" }: { text: string; children?: React.ReactNode; what?: string; className?: string }) {
  const [copied, run] = useCopy()
  return (
    <button type="button" className={cn("btn", className)} aria-label={what && !copied ? `Copy ${what}` : undefined} onClick={() => run(text)}>
      {copied ? "Copied" : children}
    </button>
  )
}
