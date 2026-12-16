import { ChevronLeftIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Chrome } from "@/components/chrome"
import { Lines } from "@/components/kit"
import { RealmsProvider, useBitcoin, useRealms } from "@/hooks/use-realms"
import type { Route } from "@/hooks/use-route"
import { switchNetwork } from "@/lib/config"

const BACK = { market: ["#/", "Market"], gnomes: ["#/gnomes", "Gnomes"], wall: ["#/wall", "Wall"] } as const

/** On a page paid in BTC, the way back to the same page for testnet bitcoin. The way there is in the network menu. */
export function BackToTestnet({ page }: { page: keyof typeof BACK }) {
  const [href, name] = BACK[page]
  return useRealms().real ? <a className="to-testnet" href={href}><ChevronLeftIcon />{name} for testnet bitcoin</a> : null
}

/** Says on a checkout that the sats are worth something. Nothing on the pages for test coins. */
export function RealBadge() {
  return useRealms().real ? <span><span className="badge warm">Pay in BTC</span></span> : null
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
  const test = trading ? { href: "#/", label: "Use testnet bitcoin" } : page === "wall" || page === "wallpost" ? { href: "#/wall", label: "Use testnet bitcoin" } : { href: "#/gnomes", label: "Use testnet bitcoin" }
  return (
    <RealmsProvider real={false}>
      <Chrome page={page}>
        <main>
          {state === "unread" || state === "open" ? <Lines widths={["40%", "70%", "50%"]} label="Asking Gno.land about BTC" />
            : state === "elsewhere" ? (
              <>
                <div className="page-head"><div><h1>BTC is taken on mainnet</h1><p className="quiet">You’re on the testnet, where everything is paid in free testnet bitcoin.</p></div></div>
                <div className="row"><button type="button" className="btn" onClick={() => switchNetwork("mainnet")}>Use mainnet</button><a className="btn line" href={test.href}>{test.label}</a></div>
              </>
            ) : (
              <>
                <div className="page-head"><div><h1>{trading && core === "open" ? "The market doesn’t take BTC yet" : "You can’t pay with BTC yet"}</h1><p className="quiet">Don’t send any for now, as nothing here could count it. The same page works with free testnet bitcoin.</p></div></div>
                <div className="row"><a className="btn" href={test.href}>{test.label}</a>{trading && core === "open" && <a className="btn line" href="#/bitcoin/gnomes">Get a gnome with BTC</a>}</div>
              </>
            )}
        </main>
      </Chrome>
    </RealmsProvider>
  )
}
