import { useCallback, useEffect, useState } from "react"
import { CONFIG } from "@/lib/config"

/**
 * Whether the chosen Gno.land network can serve Realm Tap right now:
 * - "down": its RPC does not answer (the page then shows nothing live);
 * - "halted": the RPC answers but no block has been made for a while;
 * - "pending": the realms are deployed but wait for the chain's package review (Gno.land mainnet
 *   parks every new package until a GPAS approver enables it);
 * - "missing": the realms are not on this chain at all.
 */
export type NetworkHealth =
  | { state: "checking" }
  | { state: "ok" }
  | { state: "down"; error: string }
  | { state: "halted"; lastBlock: number }
  | { state: "pending" }
  | { state: "missing" }

const HALTED_AFTER_S = 10 * 60 // Gno.land makes a block every few seconds

async function rpcStatus(): Promise<{ time: number }> {
  const res = await fetch(`${CONFIG.rpc}/status`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`answered ${res.status}`)
  const time = (await res.json())?.result?.sync_info?.latest_block_time
  if (!time) throw new Error("sent no block time")
  return { time: Date.parse(time) / 1000 }
}

/** Status of a package path: "live", "inert" (waiting for approval), "absent"; null when the chain can't say. */
async function packageStatus(path: string): Promise<string | null> {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qpkgmeta_json", data: btoa(path) } }
  const res = await fetch(CONFIG.rpc, {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const r = (await res.json())?.result?.response?.ResponseBase
  if (!r || r.Error || !r.Data) return null
  const meta = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.Data), (c) => c.charCodeAt(0))))
  return typeof meta?.status === "string" ? meta.status : null
}

export function useNetworkHealth(intervalMs = 30_000) {
  const [health, setHealth] = useState<NetworkHealth>({ state: "checking" })

  const check = useCallback(async () => {
    let lastBlock: number
    try {
      lastBlock = (await rpcStatus()).time
    } catch (e) {
      const error = (e as Error).name === "TimeoutError" ? "no answer in 8 seconds" : (e as Error).message
      setHealth({ state: "down", error })
      return
    }
    if (Date.now() / 1000 - lastBlock > HALTED_AFTER_S) {
      setHealth({ state: "halted", lastBlock })
      return
    }
    const status = await packageStatus(CONFIG.relay).catch(() => null)
    if (status === "inert") setHealth({ state: "pending" })
    else if (status === "absent") setHealth({ state: "missing" })
    else setHealth({ state: "ok" })
  }, [])

  useEffect(() => {
    check()
    const timer = window.setInterval(check, intervalMs)
    return () => window.clearInterval(timer)
  }, [check, intervalMs])

  return { health, check }
}
