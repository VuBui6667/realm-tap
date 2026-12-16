export const gnot = (ugnot: number) =>
  (ugnot / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 })
export const num = (n: number) => n.toLocaleString("en-US")
export const btc = (sats: number) => (sats / 1e8).toFixed(8)
/** Price in sats for one GNOT. */
export const rate = (priceSats: number, ugnot: number) => Math.round(priceSats / (ugnot / 1e6))
/** The same price as text: one decimal under 100 sats, where it matters. */
export function rateText(priceSats: number, ugnot: number) {
  const r = priceSats / (ugnot / 1e6)
  return r < 100 ? r.toFixed(1).replace(/\.0$/, "") : num(Math.round(r))
}
export const short = (s: string, n = 4) => (s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s)
export const shortAddress = (address: string) => (address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address)

export function ago(unixSeconds: number, now = Date.now() / 1000) {
  // testnet4 miners often stamp min-difficulty blocks ahead of real time: show the clock time instead.
  if (unixSeconds - now > 90) {
    return `stamped ${new Date(unixSeconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
  }
  const seconds = Math.max(0, Math.round(now - unixSeconds))
  if (seconds < 90) return "just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 90) return `${minutes} min ago`
  const hours = seconds / 3600
  if (hours < 36) return `${hours.toFixed(hours < 10 ? 1 : 0)} h ago`
  return `${Math.round(hours / 24)} days ago`
}

/** Rough time for a number of Bitcoin blocks at ten minutes each: "1 h 50 min". */
export function blocksToTime(blocks: number) {
  const minutes = Math.max(0, blocks) * 10
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

/** A moment in the visitor's own time: "Dec 15, 11:21 PM". */
export const clock = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
export const day = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })

// Full-width digits and separators (from Japanese/Chinese keyboards) become ASCII before filtering.
const ascii = (s: string) => s.replace(/[\uFF10-\uFF19\uFF0E\uFF0C]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))

/** What a whole-number field (sats) keeps of typed or pasted text: digits only. */
export const digitsOnly = (s: string) => ascii(s).replace(/\D/g, "").replace(/^0+(?=\d)/, "")

/** What an amount field (GNOT) keeps: digits and one decimal point, at most `places` decimals. */
export function decimalOnly(s: string, places = 6) {
  const t = ascii(s).replace(/,/g, ".").replace(/[^\d.]/g, "")
  const dot = t.indexOf(".")
  if (dot < 0) return t.replace(/^0+(?=\d)/, "")
  return t.slice(0, dot).replace(/^0+(?=\d)/, "") + "." + t.slice(dot + 1).replace(/\./g, "").slice(0, places)
}
