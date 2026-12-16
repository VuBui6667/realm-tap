import { useEffect, useState } from "react"

export type Route =
  | { page: "market" }
  | { page: "sell" }
  | { page: "order"; id: number }
  | { page: "orders"; listed: boolean }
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

// Hash routes keep the build a plain static site: #/ (the market), #/sell, #/order/12, #/orders, #/desk,
// #/gnomes, #/wall, #/wall/5 (pay for a post), #/pay/7 (any btcpay invoice), #/relay, #/how, #/build, #/try.
// #/bitcoin/gnomes, #/bitcoin/wall, #/bitcoin/wall/5 and #/bitcoin/pay/7 are the same pages for real bitcoin.
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "")
  if (path.startsWith("bitcoin/")) {
    const route = parseRoute(path.slice("bitcoin/".length))
    const both = route.page === "wall" || route.page === "wallpost" || route.page === "pay" || route.page === "gnomes"
    return both ? { ...route, real: true } : { page: "notfound", path }
  }
  const [head, arg] = path.split("/")
  if (head === "order" && arg && /^\d+$/.test(arg)) return { page: "order", id: Number(arg) }
  if (head === "pay" && arg && /^\d+$/.test(arg)) return { page: "pay", id: Number(arg) }
  if (head === "orders") return { page: "orders", listed: arg === "listed" }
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
