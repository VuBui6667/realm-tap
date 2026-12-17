import { useEffect, useState } from "react"

export type Route =
  | { page: "market"; real?: boolean }
  | { page: "sell"; real?: boolean }
  /** `watch`: opened from the market by anyone, so it must not read like a request to pay. */
  | { page: "order"; id: number; watch?: boolean; real?: boolean }
  /** `listed` names the market an order was just put on, to point at it. */
  | { page: "orders"; listed: "test" | "real" | null }
  | { page: "desk" }
  | { page: "relay" }
  | { page: "chains" }
  | { page: "how"; section?: string }
  | { page: "wall"; real?: boolean }
  | { page: "wallpost"; id: number; real?: boolean }
  | { page: "pay"; id: number; real?: boolean }
  | { page: "build"; section?: string }
  | { page: "gnomes"; real?: boolean }
  | { page: "replay" }
  | { page: "sponsored"; id: number }
  | { page: "notfound"; path: string }

// The address without a hash is the landing page, not the app (src/landing/where.ts).
// Hash routes keep the build a plain static site: #/ (the market), #/sell, #/order/12, #/order/12/watch, #/orders, #/desk,
// #/gnomes, #/wall, #/wall/5 (pay for a post), #/pay/7 (any btcpay invoice), #/relay, #/how, #/build, #/try.
// The market, #/sell, orders, gnomes, the wall and #/pay have the same page for real bitcoin under #/bitcoin/:
// #/bitcoin/ is the market, #/bitcoin/order/12 an order there. #/orders lists both.
const BOTH = new Set<Route["page"]>(["market", "sell", "order", "wall", "wallpost", "pay", "gnomes"])
export const takesBoth = (page: Route["page"]) => BOTH.has(page)
/**
 * The page to show after switching network or bitcoin: the same one. An order, a post or an invoice exists in one
 * place only, so those lead to the list they came from. Undefined for a page that is the same everywhere.
 */
export function samePage(route: Route, btc: boolean): string | undefined {
  if (!BOTH.has(route.page)) return undefined
  if (route.page === "order" && !route.watch) return "/orders"
  const page = route.page === "sell" ? "/sell" : route.page === "gnomes" || route.page === "pay" ? "/gnomes" : route.page === "wall" || route.page === "wallpost" ? "/wall" : "/"
  return btc ? `/bitcoin${page}` : page
}
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "")
  if (path === "bitcoin" || path.startsWith("bitcoin/")) {
    const route = parseRoute(path.slice("bitcoin/".length))
    return BOTH.has(route.page) && !("real" in route) ? ({ ...route, real: true } as Route) : { page: "notfound", path }
  }
  const [head, arg] = path.split("/")
  if (head === "order" && arg && /^\d+$/.test(arg)) return { page: "order", id: Number(arg), watch: path.split("/")[2] === "watch" }
  if (head === "pay" && arg && /^\d+$/.test(arg)) return { page: "pay", id: Number(arg) }
  if (head === "orders") return { page: "orders", listed: arg === "listed" ? "test" : arg === "listed-bitcoin" ? "real" : null }
  if (head === "desk") return { page: "desk" }
  if (head === "relay") return { page: "relay" }
  if (head === "chains") return { page: "chains" }
  if (head === "wall" && arg && /^\d+$/.test(arg)) return { page: "wallpost", id: Number(arg) }
  if (head === "wall") return { page: "wall" }
  if (head === "how") return { page: "how", section: arg }
  if (head === "build") return { page: "build", section: arg }
  if (head === "gnomes" && arg === "watch") return { page: "sponsored", id: Number(path.split("/")[2]) || 0 }
  if (head === "gnomes") return { page: "gnomes" }
  if (head === "try" || head === "replay") return { page: "replay" }
  if (head === "sell") return { page: "sell" }
  if (head === "" || head === "market") return { page: "market" }
  return { page: "notfound", path }
}

export function useRoute(): Route {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return parseRoute(hash)
}

export const go = (to: string) => {
  window.location.hash = to
}
