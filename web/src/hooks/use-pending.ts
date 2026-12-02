import { useCallback, useRef, useState } from "react"

/**
 * Tracks an async action so its button can show a spinner for the whole action, including the
 * network work (proofs from mempool.space, lookups) that happens before or instead of Adena.
 * A second press while it runs is ignored.
 */
export function usePending<A extends unknown[]>(action: (...args: A) => Promise<unknown>) {
  const [pending, setPending] = useState(false)
  const running = useRef(false)
  const run = useCallback(
    async (...args: A) => {
      if (running.current) return
      running.current = true
      setPending(true)
      try {
        await action(...args)
      } finally {
        running.current = false
        setPending(false)
      }
    },
    [action],
  )
  return [run, pending] as const
}
