import { useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"

/** A link that leaves the site. */
export function Ext({ href, children, ...props }: { href: string; children: ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>
}

/** A button that shows it is working. It keeps its width and cannot be pressed twice. */
export function Action({ busy, children, className, disabled, ...props }: { busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cn("btn", className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <span className="spinner" />}
      {children}
    </button>
  )
}

/** Underlined tabs that switch what a section shows. */
export function Tabs<T extends string>({ label, value, onChange, options }: {
  label: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; count?: number }[]
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}{o.count !== undefined && <> <span className="num">{o.count}</span></>}
        </button>
      ))}
    </div>
  )
}

/** Splits a list into pages. A list that shrinks (after a refresh) never leaves the visitor past its end. */
export function usePages<T>(items: T[], size: number, start = 0) {
  const [page, setPage] = useState<number | null>(null)
  const pages = Math.max(1, Math.ceil(items.length / size))
  const at = Math.min(page ?? start, pages - 1)
  return { rows: items.slice(at * size, (at + 1) * size), at, pages, size, total: items.length, setPage }
}

export function Pager({ of, unit, label, bare }: { of: ReturnType<typeof usePages>; unit: string; label: string; bare?: boolean }) {
  const { at, pages, size, total, setPage } = of
  if (pages < 2) return null
  // The first page, the last one, and those around the current one.
  const near = at < 3 ? [0, 1, 2, 3, pages - 1] : at > pages - 4 ? [0, pages - 4, pages - 3, pages - 2, pages - 1] : [0, at - 1, at, at + 1, pages - 1]
  const shown = Array.from({ length: pages }, (_, i) => i).filter((i) => pages < 8 || near.includes(i))
  return (
    <nav className={cn("pager", bare && "bare")} aria-label={label}>
      <span className="quiet small pager-text" role="status">{at * size + 1} to {Math.min((at + 1) * size, total)} of {total} {unit}</span>
      <button type="button" className="btn ghost sm prev" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button>
      <span className="pager-nums">
        {shown.map((i, n) => (
          <span key={i} style={{ display: "contents" }}>
            {n > 0 && i - shown[n - 1] > 1 && <span className="quiet">…</span>}
            <button type="button" aria-label={`Page ${i + 1}`} aria-current={i === at ? "page" : undefined} onClick={() => setPage(i)}>{i + 1}</button>
          </span>
        ))}
      </span>
      <button type="button" className="btn ghost sm next" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Next</button>
    </nav>
  )
}

/** Closes a menu or a sheet with Escape, and gives the focus back to what opened it. */
export function useDismiss(open: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && latest.current()
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [open])
}

/** Grey bars where text is about to be. */
export function Lines({ widths, label }: { widths: string[]; label: string }) {
  return (
    <div className="stack" role="status" aria-label={label}>
      {widths.map((width, i) => <i key={i} className="skeleton" style={{ width }} />)}
    </div>
  )
}
