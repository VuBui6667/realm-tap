import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { OrderStatus } from "@/lib/types"

const LOOK: Record<OrderStatus, { label: string; className: string; dot: string }> = {
  open: { label: "Open", className: "bg-good-wash text-good", dot: "bg-good" },
  reserved: { label: "Reserved", className: "bg-brand-wash text-brand-ink", dot: "bg-brand" },
  filled: { label: "Settled", className: "bg-good-wash text-good", dot: "bg-good" },
  cancelled: { label: "Cancelled", className: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
}

export function StatusBadge({ status, label, className }: { status: OrderStatus; label?: string; className?: string }) {
  const look = LOOK[status]
  return (
    <Badge className={cn(look.className, className)}>
      <span className={cn("size-1.5 rounded-full", look.dot)} />
      {label ?? look.label}
    </Badge>
  )
}

export function Dot({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-1.5 shrink-0 rounded-full", className)} />
}
