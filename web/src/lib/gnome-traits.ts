// A Sats Gnome's traits, derived exactly as the btcgnomes realm derives them for its SVG:
// sha256(paid_tx + "/" + token id), one byte per trait. The 3D gnome on the web and the SVG on
// gnoweb are the same gnome.

export const PALETTES = {
  skies: [["#1d2b53", "#3b4a8a"], ["#2a1b3d", "#6a3d7a"], ["#0f3b3a", "#2f7a6d"], ["#3d1f2b", "#a0524f"], ["#10243e", "#2c5d8a"], ["#22223b", "#4a4e69"]],
  hats: [["#e63946", "#a4161a"], ["#f4a261", "#c8691d"], ["#3a86ff", "#1f4fb0"], ["#2a9d8f", "#1b6b61"], ["#9b5de5", "#6930c3"], ["#ffb703", "#c98a00"], ["#ef476f", "#b02e50"], ["#43aa8b", "#2b7a62"]],
  coats: [["#457b9d", "#2f5a75"], ["#6a994e", "#4a7034"], ["#bc6c25", "#8a4d18"], ["#7b2cbf", "#57208a"], ["#c1121f", "#8c0d16"], ["#2b9348", "#1d6b33"]],
  skins: ["#f6d5b8", "#eab894", "#d49a6a", "#a8714a", "#7b4f32"],
  beards: [["#ffffff", "#d9dde3"], ["#f1ece2", "#cfc6b4"], ["#e9c46a", "#c9a043"], ["#bdbdbd", "#9a9a9a"], ["#d4a373", "#b07f4f"]],
  grounds: [["#2d6a4f", "#1b4332"], ["#386641", "#264d2e"], ["#3a5a40", "#283e2c"], ["#52796f", "#354f52"]],
} as const

export const ITEMS = ["lantern", "mug", "pickaxe", "coin", "mushroom", "candle"] as const
export const HAT_PATTERNS = ["plain", "band", "dots", "star"] as const
export const EYES = ["bright", "happy", "sleepy"] as const

export type GnomeTraits = {
  id: string
  sky: readonly [string, string]
  hat: readonly [string, string]
  coat: readonly [string, string]
  skin: string
  beard: readonly [string, string]
  ground: readonly [string, string]
  lean: -1 | 1
  hatPattern: (typeof HAT_PATTERNS)[number]
  item: (typeof ITEMS)[number]
  moon: boolean
  eyes: (typeof EYES)[number]
  mushrooms: 0 | 1 | 2
  /** 18 bytes that place the stars. */
  stars: number[]
}

const pick = <T,>(b: Uint8Array, i: number, list: readonly T[]) => list[b[i] % list.length]

export function traitsFromBytes(b: Uint8Array, id: string): GnomeTraits {
  return {
    id,
    sky: pick(b, 0, PALETTES.skies),
    hat: pick(b, 1, PALETTES.hats),
    coat: pick(b, 2, PALETTES.coats),
    skin: pick(b, 3, PALETTES.skins),
    beard: pick(b, 4, PALETTES.beards),
    ground: pick(b, 5, PALETTES.grounds),
    lean: b[6] % 2 === 0 ? -1 : 1,
    hatPattern: pick(b, 7, HAT_PATTERNS),
    item: pick(b, 8, ITEMS),
    moon: b[9] % 3 === 0,
    eyes: pick(b, 10, EYES),
    mushrooms: (b[11] % 3) as 0 | 1 | 2,
    stars: Array.from(b.slice(12, 30)),
  }
}

/** The traits of gnome `id` paid by Bitcoin transaction `paidTx`. */
export async function gnomeTraits(paidTx: string, id: string): Promise<GnomeTraits> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${paidTx}/${id}`))
  return traitsFromBytes(new Uint8Array(digest), id)
}

/** A sample gnome for previews, from any seed text. */
export async function sampleTraits(seed: string): Promise<GnomeTraits> {
  return gnomeTraits(seed, "?")
}

const HAT_NAMES = ["Red", "Orange", "Blue", "Teal", "Purple", "Yellow", "Pink", "Green"]
const COAT_NAMES = ["blue", "green", "brown", "purple", "red", "dark green"]
const PATTERN_NAMES = { plain: "", band: "banded", dots: "spotted", star: "starred" } as const

/** A gnome's look in words. */
export function traitWords(t: GnomeTraits) {
  const hat = HAT_NAMES[PALETTES.hats.findIndex((h) => h[0] === t.hat[0])]
  const coat = COAT_NAMES[PALETTES.coats.findIndex((c) => c[0] === t.coat[0])]
  const pattern = PATTERN_NAMES[t.hatPattern]
  return { hat, pattern, coat, item: t.item, line: `${hat} ${pattern ? `${pattern} ` : ""}hat, ${coat} coat, ${t.item}${t.moon ? ", moon" : ""}` }
}
