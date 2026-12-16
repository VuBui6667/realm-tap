import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { useChain } from "@/hooks/use-chain"
import { BITCOIN_REALMS, MAINNET_BITCOIN_REALMS, NETWORKS, TEST_REALMS, type Realms } from "@/lib/config"
import { packageStatus, qevalJSON } from "@/lib/gno"
import type { RelayStatus } from "@/lib/types"

/**
 * Whether real bitcoin can be paid on this Gno.land network:
 * - "elsewhere": not on this network, only on mainnet;
 * - "unread": the chain hasn't said yet;
 * - "closed": the realms aren't there, or wait for Gno.land to approve them;
 * - "open": they are live and follow Bitcoin's main network.
 */
type BitcoinState = "elsewhere" | "unread" | "closed" | "open"
type Bitcoin = { state: BitcoinState; relay: RelayStatus | null }

const BitcoinContext = createContext<Bitcoin>({ state: "elsewhere", relay: null })
const RealmsContext = createContext<Realms>(TEST_REALMS)

async function readState(r: Realms, rpc?: string): Promise<BitcoinState> {
  const found = await Promise.all([r.relay, r.btcpay, r.wall, r.gnomes].map((p) => packageStatus(p, rpc).catch(() => null)))
  if (found.some((s) => s === "absent" || s === "inert")) return "closed"
  return found.every((s) => s === "live") ? "open" : "unread"
}

/** Asks the chain once whether the realms for real bitcoin are live, then follows their relay. */
export function BitcoinProvider({ children }: { children: ReactNode }) {
  const { updatedAt } = useChain()
  const [state, setState] = useState<BitcoinState>(BITCOIN_REALMS ? "unread" : "elsewhere")
  const [relay, setRelay] = useState<RelayStatus | null>(null)

  useEffect(() => {
    if (!BITCOIN_REALMS || state !== "unread") return
    let live = true
    readState(BITCOIN_REALMS).then((s) => live && setState(s))
    return () => {
      live = false
    }
  }, [state, updatedAt])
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

  const value = useMemo(() => ({ state, relay }), [state, relay])
  return <BitcoinContext.Provider value={value}>{children}</BitcoinContext.Provider>
}

export const useBitcoin = () => useContext(BitcoinContext)

/** Whether real bitcoin can be paid on mainnet, whichever network is picked: the testnet asks mainnet. */
export function useBitcoinOnMainnet(): BitcoinState {
  const { state } = useBitcoin()
  const [there, setThere] = useState<BitcoinState>("unread")
  useEffect(() => {
    if (state !== "elsewhere") return
    let live = true
    readState(MAINNET_BITCOIN_REALMS, NETWORKS.mainnet.rpc).then((s) => live && setThere(s))
    return () => {
      live = false
    }
  }, [state])
  return state === "elsewhere" ? there : state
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
