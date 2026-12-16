// Renders every minted Sats Gnome to PNG with the same three.js scene as the gallery, reading the
// traits from the chain (sha256 of the paying transaction and the token id). The deploy script
// collects window.__snaps and writes them next to the app as gnomes/<id>.png and gnomes/<id>-s.png.
// With ?set=bitcoin it renders the gnomes paid for in real bitcoin instead, for gnomes/bitcoin/.
import { BITCOIN_REALMS, TEST_REALMS } from "@/lib/config"
import { qevalJSON } from "@/lib/gno"
import { snapshot } from "@/lib/gnome-scene"
import { gnomeTraits } from "@/lib/gnome-traits"
import type { Gnome } from "@/lib/types"

type Snap = { id: string; large: string; small: string }
declare global {
  interface Window {
    __snaps?: Snap[]
    __snapError?: string
  }
}

async function run() {
  const realms = new URLSearchParams(window.location.search).get("set") === "bitcoin" ? BITCOIN_REALMS : TEST_REALMS
  if (!realms) throw new Error("real bitcoin is only on mainnet")
  const gnomes = await qevalJSON<Gnome[]>(realms.gnomes, "GnomesJSON(100)")
  const snaps: Snap[] = []
  for (const g of gnomes) {
    const t = await gnomeTraits(g.paid_tx, g.id)
    snaps.push({ id: g.id, large: snapshot(t, 512), small: snapshot(t, 180) })
  }
  window.__snaps = snaps
}

run().catch((e) => {
  window.__snapError = String(e)
})
