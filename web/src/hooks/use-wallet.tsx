import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { callSwap, connectAdena, onAccountChange, silentAccount, WalletMissing } from "@/lib/adena"
import { useChain } from "@/hooks/use-chain"

type WalletState = {
  account: string | null
  /** True while a remembered Adena connection is being restored after a reload. */
  restoring: boolean
  /** True while Adena's connect prompt is open. */
  connecting: boolean
  busy: string | null
  connect: () => Promise<string | null>
  disconnect: () => void
  /** Signs a realm call with Adena; returns true when the chain accepted it. */
  call: (label: string, func: string, args: (string | number)[], sendUgnot?: number, pkgPath?: string) => Promise<boolean>
}

const WalletContext = createContext<WalletState | null>(null)

// Remembers that this browser connected Adena, so a reload reconnects without a prompt.
const REMEMBER = "realmtap.wallet"
const remembered = () => {
  try {
    return localStorage.getItem(REMEMBER) === "adena"
  } catch {
    return false
  }
}
const remember = (on: boolean) => {
  try {
    if (on) localStorage.setItem(REMEMBER, "adena")
    else localStorage.removeItem(REMEMBER)
  } catch {
    // private mode: just don't remember
  }
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const { refresh } = useChain()
  const [account, setAccount] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(remembered)
  const [connecting, setConnecting] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  // Reconnect silently on load, and follow account switches made in Adena.
  useEffect(() => {
    let live = true
    if (remembered()) {
      silentAccount()
        .then((a) => live && a && setAccount(a))
        .finally(() => live && setRestoring(false))
    }
    onAccountChange((a) => {
      if (live && remembered()) setAccount(a)
    })
    return () => {
      live = false
    }
  }, [])

  const connect = useCallback(async () => {
    setConnecting(true)
    try {
      const address = await connectAdena()
      remember(true)
      setAccount(address)
      return address
    } catch (error) {
      if (error instanceof WalletMissing) {
        toast.error("Adena wallet not found", {
          description: "Install Adena, then reload this page. Every realm also works without this app: its gnoweb page has forms.",
          action: { label: "Get Adena", onClick: () => window.open("https://adena.app", "_blank", "noopener,noreferrer") },
        })
      } else toast.error((error as Error).message)
      return null
    } finally {
      setConnecting(false)
    }
  }, [])

  const disconnect = useCallback(() => {
    remember(false)
    setAccount(null)
  }, [])

  const call = useCallback(
    async (label: string, func: string, args: (string | number)[], sendUgnot = 0, pkgPath?: string) => {
      // Busy from the first moment, so the pressed button spins while Adena connects too.
      setBusy(label)
      try {
        // Ask Adena for the current account each time: the user may have switched or locked it.
        const caller = (remembered() ? await silentAccount() : null) ?? account ?? (await connect())
        if (!caller) return false
        if (caller !== account) setAccount(caller)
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

  const value = useMemo(() => ({ account, restoring, connecting, busy, connect, disconnect, call }), [account, restoring, connecting, busy, connect, disconnect, call])
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const value = useContext(WalletContext)
  if (!value) throw new Error("useWallet outside WalletProvider")
  return value
}
