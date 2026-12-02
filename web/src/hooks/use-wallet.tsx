import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { callSwap, connectAdena } from "@/lib/adena"
import { useChain } from "@/hooks/use-chain"

type WalletState = {
  account: string | null
  busy: string | null
  connect: () => Promise<string | null>
  /** Signs a swap call with Adena; returns true when the chain accepted it. */
  call: (label: string, func: string, args: (string | number)[], sendUgnot?: number, pkgPath?: string) => Promise<boolean>
}

const WalletContext = createContext<WalletState | null>(null)

export function WalletProvider({ children }: { children: ReactNode }) {
  const { refresh } = useChain()
  const [account, setAccount] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const connect = useCallback(async () => {
    try {
      const address = await connectAdena()
      setAccount(address)
      return address
    } catch (error) {
      toast.error((error as Error).message)
      return null
    }
  }, [])

  const call = useCallback(
    async (label: string, func: string, args: (string | number)[], sendUgnot = 0, pkgPath?: string) => {
      const caller = account ?? (await connect())
      if (!caller) return false
      setBusy(label)
      try {
        await callSwap(caller, func, args, sendUgnot, pkgPath)
        toast.success(`${label}: done`)
        await refresh()
        return true
      } catch (error) {
        toast.error(`${label} failed: ${(error as Error).message}`)
        return false
      } finally {
        setBusy(null)
      }
    },
    [account, connect, refresh],
  )

  const value = useMemo(() => ({ account, busy, connect, call }), [account, busy, connect, call])
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const value = useContext(WalletContext)
  if (!value) throw new Error("useWallet outside WalletProvider")
  return value
}
