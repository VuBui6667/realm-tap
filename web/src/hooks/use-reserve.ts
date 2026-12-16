import { useCallback, useState } from "react"
import { useBitcoin, useRealms } from "@/hooks/use-realms"
import { useWallet, type CallResult } from "@/hooks/use-wallet"
import { qevalJSON } from "@/lib/gno"
import type { Order } from "@/lib/types"

/** Roughly what Adena adds for gas on top of a deposit, in ugnot. */
export const GAS_UGNOT = 50_000

export type ReserveResult = CallResult | "taken"

/** Reserves an order with its deposit. Looks at the order first, so nobody signs for one that is already taken. */
export function useReserve() {
  const { refresh } = useBitcoin()
  const { swap } = useRealms()
  const { call } = useWallet()
  const [reserving, setReserving] = useState<number | null>(null)

  const reserve = useCallback(
    async (order: Order): Promise<ReserveResult> => {
      setReserving(order.id)
      const taken = async () => {
        const now = await qevalJSON<Order | null>(swap, `OrderJSON(${order.id})`).catch(() => order)
        return now?.status !== "open"
      }
      try {
        if (await taken()) {
          await refresh()
          return "taken"
        }
        const result = await call({ name: `Reserve order ${order.id}`, func: "Reserve", args: [order.id], send: order.deposit_ugnot, pkg: swap })
        if (result === "failed" && (await taken())) {
          await refresh()
          return "taken"
        }
        return result
      } finally {
        setReserving(null)
      }
    },
    [call, refresh, swap],
  )
  return { reserve, reserving }
}
