import { CheckIcon, ChevronDownIcon } from "lucide-react"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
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

/**
 * Picks one of a few options. The browser's own select draws its list in the system's style and on
 * top of the button, so this one opens under it, like the header's menus. The focus stays on the button.
 */
export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: "", at: 0 })
  const chosen = Math.max(0, options.findIndex((o) => o.value === value))
  /** The highlighted option while the list is open. */
  const [at, setAt] = useState<number | null>(null)
  const open = at !== null
  const pick = (i: number) => {
    setAt(null)
    if (options[i].value !== value) onChange(options[i].value)
  }
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setAt(null)
    window.addEventListener("pointerdown", outside)
    return () => window.removeEventListener("pointerdown", outside)
  }, [open])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey) return
    const last = options.length - 1
    const here = at ?? chosen
    const typing = e.key.length === 1 && e.key !== " "
    if (typing) {
      // Jumps to the option that starts with what was typed.
      const now = Date.now()
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(), at: now }
      const found = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text))
      setAt(found < 0 ? here : found)
    } else if (e.key === "Enter" || e.key === " ") {
      if (open) pick(here)
      else setAt(chosen)
    } else if (e.key === "ArrowDown") setAt(open ? Math.min(here + 1, last) : chosen)
    else if (e.key === "ArrowUp") setAt(open ? Math.max(here - 1, 0) : chosen)
    else if (e.key === "Home") setAt(0)
    else if (e.key === "End") setAt(last)
    else if (e.key === "Escape" && open) setAt(null)
    else return
    e.preventDefault()
  }

  return (
    <div className="select" ref={box}>
      <button type="button" role="combobox" className="btn line sm" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-activedescendant={open ? `${id}-${at}` : undefined}
        onClick={(e) => { e.currentTarget.focus(); setAt(open ? null : chosen) }} onKeyDown={onKeyDown} onBlur={() => setAt(null)}>
        {options[chosen].label}<ChevronDownIcon />
      </button>
      {open && (
        <div className="menu" role="listbox" id={id} aria-label={label} onMouseDown={(e) => e.preventDefault()}>
          {options.map((o, i) => (
            <div key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === chosen} className={cn(i === at && "at")} onPointerMove={() => setAt(i)} onClick={() => pick(i)}>
              {o.label}{i === chosen && <CheckIcon />}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Grey bars where text is about to be. */
export function Lines({ widths, label }: { widths: string[]; label: string }) {
  return (
    <div className="stack" role="status" aria-label={label}>
      {widths.map((width, i) => <i key={i} className="skeleton" style={{ width }} />)}
    </div>
  )
}
