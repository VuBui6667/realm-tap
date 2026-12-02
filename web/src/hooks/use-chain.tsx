import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { bitcoinTip, blocksUpTo } from "@/lib/btc"
import { CONFIG } from "@/lib/config"
import { qevalJSON } from "@/lib/gno"
import type { BtcBlock, Order, RelayStatus, SwapConfig } from "@/lib/types"

type ChainState = {
  config: SwapConfig | null
  relay: RelayStatus | null
  orders: Order[]
  /** Latest Bitcoin blocks the relay has verified, newest first (from mempool.space). */
  blocks: BtcBlock[]
  /** Bitcoin's own tip, to show how far the relay lags. */
  bitcoinTip: number | null
  loading: boolean
  error: string | null
  updatedAt: number | null
  refresh: () => Promise<void>
}

const ChainContext = createContext<ChainState | null>(null)

export function ChainProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<ChainState, "refresh">>({
    config: null, relay: null, orders: [], blocks: [], bitcoinTip: null, loading: true, error: null, updatedAt: null,
  })
  const busy = useRef(false)

  const refresh = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      const [config, relay, orders] = await Promise.all([
        qevalJSON<SwapConfig>(CONFIG.swap, "ConfigJSON()"),
        qevalJSON<RelayStatus>(CONFIG.relay, "Status()"),
        qevalJSON<Order[]>(CONFIG.swap, 'OrdersJSON("", 100)'),
      ])
      // Bitcoin data is a convenience; the realm data above is what matters.
      const [blocks, tip] = await Promise.all([
        blocksUpTo(relay.network, relay.tip).catch(() => [] as BtcBlock[]),
        bitcoinTip(relay.network).catch(() => null),
      ])
      setState({ config, relay, orders, blocks, bitcoinTip: tip, loading: false, error: null, updatedAt: Date.now() })
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error: `Can’t read the realms on ${CONFIG.chainId}: ${(error as Error).message}` }))
    } finally {
      busy.current = false
    }
  }, [])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, CONFIG.refreshMs)
    return () => window.clearInterval(timer)
  }, [refresh])

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh])
  return <ChainContext.Provider value={value}>{children}</ChainContext.Provider>
}

export function useChain() {
  const value = useContext(ChainContext)
  if (!value) throw new Error("useChain outside ChainProvider")
  return value
}
