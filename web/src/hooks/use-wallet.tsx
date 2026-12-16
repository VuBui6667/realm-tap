import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { callSwap, connectAdena, onAccountChange, silentAccount, WalletClosed, WalletMissing } from "@/lib/adena"
import { useChain } from "@/hooks/use-chain"
import { useBitcoin } from "@/hooks/use-realms"
import { balanceOf } from "@/lib/gno"

/** A realm call for Adena to sign. `name` identifies the button that shows it is running. */
export type Call = {
  name: string
  func: string
  args: (string | number)[]
  /** ugnot sent along with the call. */
  send?: number
  pkg?: string
  /** Said once the chain accepted it, when the page itself does not show the result. */
  done?: string
}
export type CallResult = "done" | "closed" | "failed" | "no-account"

type WalletState = {
  account: string | null
  /** ugnot the account holds; null until read. */
  balance: number | null
  /** True while a remembered Adena connection is being restored after a reload. */
  restoring: boolean
  /** True while Adena's connect prompt is open. */
  connecting: boolean
  /** Name of the call Adena is signing or the chain is running. */
  busy: string | null
  /** Adena is not in this browser: the app explains what to do. */
  missing: boolean
  closeMissing: () => void
  connect: () => Promise<string | null>
  disconnect: () => void
  call: (call: Call) => Promise<CallResult>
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
  const { updatedAt } = useChain()
  const { refresh } = useBitcoin()
  const [account, setAccount] = useState<string | null>(null)
  const [balance, setBalance] = useState<number | null>(null)
  const [restoring, setRestoring] = useState(remembered)
  const [connecting, setConnecting] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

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

  useEffect(() => setBalance(null), [account])
  useEffect(() => {
    if (!account) return
    let live = true
    balanceOf(account).then((b) => live && setBalance(b), () => undefined)
    return () => {
      live = false
    }
  }, [account, updatedAt])

  const connect = useCallback(async () => {
    setConnecting(true)
    try {
      const address = await connectAdena()
      remember(true)
      setAccount(address)
      setMissing(false)
      return address
    } catch (error) {
      if (error instanceof WalletMissing) setMissing(true)
      else toast.error((error as Error).message)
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
    async ({ name, func, args, send = 0, pkg, done }: Call): Promise<CallResult> => {
      // Busy from the first moment, so the pressed button spins while Adena connects too.
      setBusy(name)
      try {
        // Ask Adena for the current account each time: the user may have switched or locked it.
        const caller = (remembered() ? await silentAccount() : null) ?? account ?? (await connect())
        if (!caller) return "no-account"
        if (caller !== account) setAccount(caller)
        await callSwap(caller, func, args, send, pkg)
        if (done) toast.success(done)
        await refresh()
        return "done"
      } catch (error) {
        if (error instanceof WalletClosed) return "closed"
        toast.error(`${name} failed: ${(error as Error).message}`)
        return "failed"
      } finally {
        setBusy(null)
      }
    },
    [account, connect, refresh],
  )

  const closeMissing = useCallback(() => setMissing(false), [])
  const value = useMemo(
    () => ({ account, balance, restoring, connecting, busy, missing, closeMissing, connect, disconnect, call }),
    [account, balance, restoring, connecting, busy, missing, closeMissing, connect, disconnect, call],
  )
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const value = useContext(WalletContext)
  if (!value) throw new Error("useWallet outside WalletProvider")
  return value
}
