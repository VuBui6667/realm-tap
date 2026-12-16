import { CONFIG } from "@/lib/config"

/** One read-only query to the Gno.land node; returns the reply as text. */
async function query(path: string, data: string, rpc = CONFIG.rpc): Promise<string> {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path, data: btoa(data) } }
  const response = await fetch(rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`Gno RPC answered ${response.status}`)
  const json = await response.json()
  const result = json?.result?.response?.ResponseBase
  if (!result || result.Error) throw new Error(`query ${data || path} failed`)
  return new TextDecoder().decode(Uint8Array.from(atob(result.Data), (c) => c.charCodeAt(0)))
}

// vm/qeval runs a read-only expression in a realm and returns the printed result.
const qevalText = (pkg: string, expr: string, rpc?: string) => query("vm/qeval", `${pkg}.${expr}`, rpc)

/** For the chain's own modules, which answer in JSON, such as auth/accounts/<address>/sessions. */
export const queryJSON = async <T>(path: string) => JSON.parse(await query(path, "")) as T

/** The GNOT an account holds, in ugnot. */
export async function balanceOf(address: string): Promise<number> {
  const coins = JSON.parse(await query(`bank/balances/${address}`, "")) as string
  return Number(coins.match(/(?:^|,)(\d+)ugnot(?:,|$)/)?.[1] ?? 0)
}

/** For realm functions that return a plain string: ("..." string) */
export async function qevalString(pkg: string, expr: string): Promise<string> {
  const text = await qevalText(pkg, expr)
  if (/^\(\s*string\)\s*$/.test(text)) return "" // an empty string prints as "( string)"
  const match = text.match(/^\("([\s\S]*)" string\)\s*$/)
  if (!match) throw new Error(`unexpected reply to ${expr}`)
  return JSON.parse(`"${match[1]}"`) as string
}

/** For realm functions that return a JSON string: ("{...}" string). `rpc` reads another Gno.land network. */
export async function qevalJSON<T>(pkg: string, expr: string, rpc?: string): Promise<T> {
  const text = await qevalText(pkg, expr, rpc)
  const match = text.match(/^\("([\s\S]*)" string\)\s*$/)
  if (!match) throw new Error(`unexpected reply to ${expr}`)
  return JSON.parse(JSON.parse(`"${match[1]}"`)) as T
}

/** For realm functions that return a uint64: (12 uint64) */
export async function qevalUint(pkg: string, expr: string): Promise<number> {
  const text = await qevalText(pkg, expr)
  const match = text.match(/\((\d+) uint64\)/)
  if (!match) throw new Error(`unexpected reply to ${expr}`)
  return Number(match[1])
}

/** For realm functions that return several uint64 values: (1 uint64)\n(2 uint64) */
export async function qevalUints(pkg: string, expr: string): Promise<number[]> {
  const text = await qevalText(pkg, expr)
  return [...text.matchAll(/\((\d+) uint64\)/g)].map((m) => Number(m[1]))
}

/** Status of a package path: "live", "inert" (waiting for approval), "absent"; null when the chain can't say. */
export async function packageStatus(path: string, rpc = CONFIG.rpc): Promise<string | null> {
  const body = { jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qpkgmeta_json", data: btoa(path) } }
  const res = await fetch(rpc, {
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
