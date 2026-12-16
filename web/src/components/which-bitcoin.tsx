import type { ReactNode } from "react"
import { Chrome } from "@/components/chrome"
import { Lines, Tabs } from "@/components/kit"
import { RealmsProvider, useBitcoin, useRealms } from "@/hooks/use-realms"
import { go, type Route } from "@/hooks/use-route"
import { switchNetwork } from "@/lib/config"

/** Switches a page between test coins and real bitcoin, once real bitcoin can be paid. */
export function WhichBitcoin({ page }: { page: "market" | "gnomes" | "wall" }) {
  const { state, swap, relay } = useBitcoin()
  const { real } = useRealms()
  if ((page === "market" ? swap : state) !== "open" || !relay) return null
  const path = page === "market" ? "" : page
  return (
    <div className="tabs-line">
      <Tabs label="Pay with" value={real ? "real" : "test"} onChange={(v) => go(v === "real" ? `/bitcoin/${path}` : `/${path}`)} options={[{ value: "test", label: "Test bitcoin, free" }, { value: "real", label: "Real bitcoin" }]} />
    </div>
  )
}

/** Says on a checkout that the sats are worth something. Nothing on the pages for test coins. */
export function RealBadge() {
  return useRealms().real ? <span><span className="badge warm">Real bitcoin</span></span> : null
}

/**
 * Shows a page for real bitcoin only when its realms are live and follow Bitcoin's main network.
 * Until then nothing on it could be paid for, so what stands in for it is framed as a test page.
 */
export function RealBitcoinGate({ page, children }: { page: Route["page"]; children: ReactNode }) {
  const { state: core, swap, relay } = useBitcoin()
  const trading = page === "market" || page === "sell" || page === "order"
  const state = trading ? swap : core
  if (state === "open" && relay) return children
  const test = trading ? { href: "#/", label: "See the test market" } : page === "wall" || page === "wallpost" ? { href: "#/wall", label: "Use the test wall" } : { href: "#/gnomes", label: "See the test gnomes" }
  return (
    <RealmsProvider real={false}>
      <Chrome page={page}>
        <main>
          {state === "unread" || state === "open" ? <Lines widths={["40%", "70%", "50%"]} label="Asking Gno.land about real bitcoin" />
            : state === "elsewhere" ? (
              <>
                <div className="page-head"><div><h1>Real bitcoin is on mainnet</h1><p className="quiet">You’re on the testnet, where everything is paid in free test coins.</p></div></div>
                <div className="row"><button type="button" className="btn" onClick={() => switchNetwork("mainnet")}>Use mainnet</button><a className="btn line" href={test.href}>{test.label}</a></div>
              </>
            ) : (
              <>
                <div className="page-head"><div><h1>{trading && core === "open" ? "The market doesn’t take real bitcoin yet" : "Real bitcoin isn’t open yet"}</h1><p className="quiet">Don’t send any for now, as nothing here could count it. The same page works with free test coins.</p></div></div>
                <div className="row"><a className="btn" href={test.href}>{test.label}</a>{trading && core === "open" && <a className="btn line" href="#/bitcoin/gnomes">Get a gnome with real bitcoin</a>}</div>
              </>
            )}
        </main>
      </Chrome>
    </RealmsProvider>
  )
}
