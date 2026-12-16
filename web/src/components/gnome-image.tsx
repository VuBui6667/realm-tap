import { lazy, Suspense, useEffect, useState } from "react"
import { useRealms } from "@/hooks/use-realms"
import { CONFIG, type Realms } from "@/lib/config"
import { qevalString } from "@/lib/gno"
import { gnomeTraits, traitWords, type GnomeTraits } from "@/lib/gnome-traits"
import { cn } from "@/lib/utils"

// three.js loads only when a gnome is shown.
const Gnome3D = lazy(() => import("@/components/gnome-3d"))

/** Pictures drawn in this visit, and the queue that draws them one by one with a single renderer. */
const drawn = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()
const nameOf = (realms: Realms, id: string) => `${realms.gnomes}/${id}`
function draw(realms: Realms, id: string, paidTx?: string) {
  const job = queue.then(async () => {
    const known = drawn.get(nameOf(realms, id))
    if (known) return known
    let url: string
    if (paidTx) {
      const { snapshot } = await import("@/lib/gnome-scene")
      url = snapshot(await gnomeTraits(paidTx, id), 360)
    } else {
      url = `data:image/svg+xml;utf8,${encodeURIComponent(await qevalString(realms.gnomes, `GnomeSVG("${id}")`))}`
    }
    drawn.set(nameOf(realms, id), url)
    await new Promise((r) => setTimeout(r, 0)) // let the page breathe between renders
    return url
  })
  queue = job.catch(() => undefined)
  return job
}

/**
 * A gnome's picture: the one rendered when the site was deployed (those are Onyx's gnomes), or one drawn
 * here when there is none. With its paying transaction it is drawn in 3D, otherwise as the realm's SVG.
 */
export function GnomeImage({ id, paidTx, alt = "", from }: { id: string; paidTx?: string; alt?: string; from?: Realms }) {
  const here = useRealms()
  const realms = from ?? here
  const name = nameOf(realms, id)
  const [missing, setMissing] = useState(CONFIG.network !== "onyx" || drawn.has(name))
  const [url, setUrl] = useState(drawn.get(name))
  useEffect(() => {
    if (!missing || url) return
    let live = true
    draw(realms, id, paidTx).then((u) => live && setUrl(u), () => undefined)
    return () => {
      live = false
    }
  }, [missing, url, realms, id, paidTx])
  if (!missing) return <img src={`gnomes/${id}-s.png`} alt={alt} onError={() => setMissing(true)} />
  return url ? <img src={url} alt={alt} /> : <i className="skeleton" style={{ width: "100%", height: "auto", aspectRatio: "1.25", borderRadius: 0 }} />
}

export function useTraits(paidTx?: string | null, id?: string | null) {
  const [traits, setTraits] = useState<GnomeTraits | null>(null)
  useEffect(() => {
    if (!paidTx || !id) return
    let live = true
    gnomeTraits(paidTx, id).then((t) => live && setTraits(t))
    return () => {
      live = false
    }
  }, [paidTx, id])
  return traits
}

/** A gnome in 3D that turns on its own, and by dragging. */
export function LiveGnome({ traits, className }: { traits: GnomeTraits | null; className: string }) {
  return (
    <div className={cn(className, "live")}>
      {traits && (
        <Suspense fallback={null}>
          <Gnome3D traits={traits} label={`Sats Gnome ${traits.id} in 3D. ${traitWords(traits).line}. Drag to turn it.`} />
        </Suspense>
      )}
    </div>
  )
}

/** Where a gnome will be once its payment says what it looks like. */
export function UnknownGnome({ children, always }: { children: string; always?: boolean }) {
  return <div className="unknown secret" style={always ? { display: "grid" } : undefined}><p>{children}</p></div>
}
