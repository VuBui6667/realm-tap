import { CONFIG } from "@/lib/config"

// Adena (https://docs.adena.app/integrations) resolves every call to
// { code, status: "success" | "failure", type, message, data } instead of throwing.
type AdenaResult<T = unknown> = { code?: number; status?: string; type?: string; message?: string; data?: T }
type Adena = {
  AddEstablish(name: string): Promise<AdenaResult>
  SwitchNetwork(chainId: string): Promise<AdenaResult>
  AddNetwork(network: { chainId: string; chainName: string; rpcUrl: string }): Promise<AdenaResult>
  GetAccount(): Promise<AdenaResult<{ address: string }>>
  DoContract(tx: unknown, options?: unknown): Promise<AdenaResult>
}

declare global {
  interface Window {
    adena?: Adena
  }
}

const ok = (r?: AdenaResult) => !!r && (r.status === "success" || r.type === "ALREADY_CONNECTED")

export class WalletError extends Error {}

export async function connectAdena(): Promise<string> {
  const adena = window.adena
  if (!adena) throw new WalletError("Adena wallet not found. Install it from adena.app, then reload this page.")
  const established = await adena.AddEstablish("Realm Tap")
  if (!ok(established)) throw new WalletError(`Adena did not connect: ${established?.message ?? "request declined"}`)
  // Make sure Adena knows this chain; DoContract's networkInfo then pins each call to it.
  const switched = await adena.SwitchNetwork(CONFIG.chainId)
  if (!ok(switched)) {
    const added = await adena.AddNetwork({ chainId: CONFIG.chainId, chainName: CONFIG.chainName, rpcUrl: CONFIG.rpc })
    if (ok(added)) await adena.SwitchNetwork(CONFIG.chainId)
  }
  const account = await adena.GetAccount()
  if (!ok(account) || !account.data?.address) throw new WalletError("Adena did not share an account.")
  return account.data.address
}

/** Calls a function of the swap realm (or another realm), optionally attaching ugnot. */
export async function callSwap(caller: string, func: string, args: (string | number)[], sendUgnot = 0, pkgPath = CONFIG.swap) {
  const adena = window.adena
  if (!adena) throw new WalletError("Adena wallet not found.")
  const result = await adena.DoContract(
    {
      messages: [
        {
          type: "/vm.m_call",
          value: {
            caller,
            send: sendUgnot ? `${sendUgnot}ugnot` : "",
            pkg_path: pkgPath,
            func,
            args: args.map(String),
          },
        },
      ],
      networkInfo: { chainId: CONFIG.chainId, rpcUrl: CONFIG.rpc },
    },
    { isVisibleResult: false },
  )
  if (!ok(result)) throw new WalletError(result?.message || `${func} failed`)
  return result
}
