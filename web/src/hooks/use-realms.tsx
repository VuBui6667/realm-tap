import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useChain } from "@/hooks/use-chain"
import { bitcoinTip } from "@/lib/btc"
import { BITCOIN_REALMS, MAINNET_BITCOIN_REALMS, NETWORKS, TEST_REALMS, type Realms } from "@/lib/config"
import { packageStatus, qevalJSON } from "@/lib/gno"
import type { Order, RelayStatus, SwapConfig } from "@/lib/types"

/**
 * Whether real bitcoin can be paid on this Gno.land network:
 * - "elsewhere": not on this network, only on mainnet;
 * - "unread": the chain hasn't said yet;
 * - "closed": the realms aren't there, or wait for Gno.land to approve them;
 * - "open": they are live and follow Bitcoin's main network.
 */
type BitcoinState = "elsewhere" | "unread" | "closed" | "open"
/** The orders of one swap realm, and what its payments are proven against. */
export type Market = {
  realms: Realms
  config: SwapConfig | null
  relay: RelayStatus | null
  orders: Order[]
  /** Bitcoin's own newest block: the relay can be a few behind it. */
  bitcoinTip: number | null
  loading: boolean
  updatedAt: number | null
}
type Bitcoin = {
  /** Gnomes, the wall and invoices. */
  state: BitcoinState
  /** The market, on its own: it can still wait for Gno.land's approval while the others are live. */
  swap: BitcoinState
  relay: RelayStatus | null
  market: Market | null
  /** Reads everything again, both markets included. */
  refresh: () => Promise<void>
}

const BitcoinContext = createContext<Bitcoin>({ state: "elsewhere", swap: "elsewhere", relay: null, market: null, refresh: async () => undefined })
const RealmsContext = createContext<Realms>(TEST_REALMS)

const CORE = (r: Realms) => [r.relay, r.btcpay, r.wall, r.gnomes]
const SWAP = (r: Realms) => [r.relay, r.swap]
/** The newest orders, and every reserved one, so that a flood of new orders can't hide one that was paid. */
async function readOrders(swap: string): Promise<Order[]> {
  const [orders, reserved] = await Promise.all([
    qevalJSON<Order[]>(swap, 'OrdersJSON("", 100)'),
    qevalJSON<Order[]>(swap, 'OrdersJSON("reserved", 100)'),
  ])
  for (let page = orders, n = 0; page.length === 100 && n < 4; n++) {
    page = await qevalJSON<Order[]>(swap, `OrdersBeforeJSON("", ${page[99].id}, 100)`)
    orders.push(...page)
  }
  const listed = new Set(orders.map((o) => o.id))
  return [...orders, ...reserved.filter((o) => !listed.has(o.id))]
}

async function readState(packages: string[], rpc?: string): Promise<BitcoinState> {
  const found = await Promise.all(packages.map((p) => packageStatus(p, rpc).catch(() => null)))
  if (found.some((s) => s === "absent" || s === "inert")) return "closed"
  return found.every((s) => s === "live") ? "open" : "unread"
}

/** Asks the chain once whether the realms for real bitcoin are live, then follows their relay. */
export function BitcoinProvider({ children }: { children: ReactNode }) {
  const { updatedAt, refresh: refreshTest } = useChain()
  const [state, setState] = useState<BitcoinState>(BITCOIN_REALMS ? "unread" : "elsewhere")
  const [swap, setSwap] = useState<BitcoinState>(BITCOIN_REALMS ? "unread" : "elsewhere")
  const [market, setMarket] = useState<Omit<Market, "realms" | "relay"> | null>(null)
  const [relay, setRelay] = useState<RelayStatus | null>(null)

  useEffect(() => {
    if (!BITCOIN_REALMS || state !== "unread") return
    let live = true
    readState(CORE(BITCOIN_REALMS)).then((s) => live && setState(s))
    return () => {
      live = false
    }
  }, [state, updatedAt])
  useEffect(() => {
    if (!BITCOIN_REALMS || swap !== "unread") return
    let live = true
    readState(SWAP(BITCOIN_REALMS)).then((s) => live && setSwap(s))
    return () => {
      live = false
    }
  }, [swap, updatedAt])

  const readMarket = useCallback(async () => {
    const r = BITCOIN_REALMS
    if (!r || swap !== "open") return
    try {
      const [config, orders, tip] = await Promise.all([
        qevalJSON<SwapConfig>(r.swap, "ConfigJSON()"),
        readOrders(r.swap),
        bitcoinTip(r.network).catch(() => null),
      ])
      if (config.network !== r.network) return setSwap("closed")
      setMarket({ config, orders, bitcoinTip: tip, loading: false, updatedAt: Date.now() })
    } catch {
      // keeps what was read before, and says so when nothing was
      setMarket((m) => m ?? { config: null, orders: [], bitcoinTip: null, loading: false, updatedAt: null })
    }
  }, [swap])
  useEffect(() => {
    readMarket()
  }, [readMarket, updatedAt])
  useEffect(() => {
    if (!BITCOIN_REALMS || state !== "open") return
    let live = true
    qevalJSON<RelayStatus>(BITCOIN_REALMS.relay, "Status()").then((r) => {
      if (!live) return
      // Never ask for real bitcoin against a relay that follows another network.
      if (r.network === BITCOIN_REALMS!.network) setRelay(r)
      else setState("closed")
    }, () => undefined)
    return () => {
      live = false
    }
  }, [state, updatedAt])

  const refresh = useCallback(async () => {
    await Promise.all([refreshTest(), readMarket()])
  }, [refreshTest, readMarket])
  const value = useMemo((): Bitcoin => ({
    state, swap, relay, refresh,
    market: BITCOIN_REALMS && swap === "open" ? { ...(market ?? { config: null, orders: [], bitcoinTip: null, loading: true, updatedAt: null }), realms: BITCOIN_REALMS, relay } : null,
  }), [state, swap, relay, market, refresh])
  return <BitcoinContext.Provider value={value}>{children}</BitcoinContext.Provider>
}

export const useBitcoin = () => useContext(BitcoinContext)

/** Whether real bitcoin can be paid on mainnet, whichever network is picked: the testnet asks mainnet. */
export function useBitcoinOnMainnet(): { state: BitcoinState; swap: BitcoinState } {
  const { state, swap } = useBitcoin()
  const [there, setThere] = useState<{ state: BitcoinState; swap: BitcoinState }>({ state: "unread", swap: "unread" })
  useEffect(() => {
    if (state !== "elsewhere") return
    let live = true
    const { rpc } = NETWORKS.mainnet
    Promise.all([readState(CORE(MAINNET_BITCOIN_REALMS), rpc), readState(SWAP(MAINNET_BITCOIN_REALMS), rpc)]).then(([state, swap]) => live && setThere({ state, swap }))
    return () => {
      live = false
    }
  }, [state])
  return state === "elsewhere" ? there : { state, swap }
}

/** Which realms the page below reads: the route decides. */
export function RealmsProvider({ real, children }: { real: boolean; children: ReactNode }) {
  return <RealmsContext.Provider value={(real && BITCOIN_REALMS) || TEST_REALMS}>{children}</RealmsContext.Provider>
}

export const useRealms = () => useContext(RealmsContext)

/** The relay this page's payments are proven against; null until read. */
export function useRelay(): RelayStatus | null {
  const { relay } = useChain()
  const bitcoin = useBitcoin()
  return useRealms().real ? bitcoin.relay : relay
}

/** The market for test coins, always there. */
function useTestMarket(): Market {
  const { config, relay, orders, bitcoinTip, loading, updatedAt } = useChain()
  return useMemo(() => ({ realms: TEST_REALMS, config, relay, orders, bitcoinTip, loading, updatedAt }), [config, relay, orders, bitcoinTip, loading, updatedAt])
}

/** Every market of this network, the one for real bitcoin first. */
export function useMarkets(): Market[] {
  const test = useTestMarket()
  const { market } = useBitcoin()
  return useMemo(() => (market ? [market, test] : [test]), [market, test])
}

/** The market this page is about: the route decides. */
export function useMarket(): Market {
  const markets = useMarkets()
  const { real } = useRealms()
  return markets.find((m) => m.realms.real === real) ?? markets[markets.length - 1]
}
