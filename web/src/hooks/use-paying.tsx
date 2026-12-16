import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { useBitcoin } from "@/hooks/use-realms"
import { takesBoth, type Route } from "@/hooks/use-route"
import { BITCOIN_REALMS } from "@/lib/config"

/** Whether the visitor pays in BTC. Kept for this tab only, so that a new visit starts with testnet bitcoin. */
type Paying = { btc: boolean; choose: (btc: boolean) => void }

const KEY = "realmtap.btc"
const PayingContext = createContext<Paying>({ btc: false, choose: () => undefined })

/**
 * The market, gnomes and the wall have one page for each bitcoin, and there the address decides. The other
 * pages are the same for both, so they keep what was picked last, and picking on them leaves the visitor there.
 */
export function PayingProvider({ route, children }: { route: Route; children: ReactNode }) {
  const { state } = useBitcoin()
  const [picked, setPicked] = useState(() => window.sessionStorage.getItem(KEY) === "1")
  const choose = (btc: boolean) => {
    window.sessionStorage.setItem(KEY, btc ? "1" : "0")
    setPicked(btc)
  }
  const decides = takesBoth(route.page)
  const real = "real" in route && !!route.real
  useEffect(() => {
    if (decides) choose(real)
  }, [decides, real])
  const btc = decides ? real : picked && !!BITCOIN_REALMS && state !== "closed"
  return <PayingContext.Provider value={{ btc, choose }}>{children}</PayingContext.Provider>
}

export const usePaying = () => useContext(PayingContext)

/** Where a link to the market, gnomes or the wall leads: to the page for the bitcoin the visitor pays in. */
export function usePageLink() {
  const { btc } = usePaying()
  const { swap } = useBitcoin()
  return (href: "#/" | "#/sell" | "#/gnomes" | "#/wall") => (btc && (href === "#/gnomes" || href === "#/wall" || swap === "open") ? href.replace("#", "#/bitcoin") : href)
}
