import { cn } from "@/lib/utils"

/** The Realm Tap mark: a Bitcoin block entering a Gno realm. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-5 shrink-0", className)}>
      <path
        className="fill-foreground"
        d="M7 4H15a2 2 0 0 1 2 2V12a3 3 0 0 0 3 3H26a2 2 0 0 1 2 2V25a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V11a7 7 0 0 1 7-7Z"
      />
      <rect className="fill-brand" x="20" y="0" width="12" height="12" rx="3" />
    </svg>
  )
}
