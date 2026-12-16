import { CONFIG } from "@/lib/config"

/**
 * Dry runs on Gno.land: .app/simulate executes a transaction, answers what would happen and keeps nothing.
 * For calls and transfers the node does not check the signature, so a page can ask "what if this key
 * signed that?" without holding the key. Every other check runs, the session's permissions included.
 */

// Just enough of the protobuf encoding the node reads (tm2 and gno.land .proto files).
const utf8 = new TextEncoder()
function varint(n: number | bigint): number[] {
  const out: number[] = []
  let v = BigInt(n)
  for (; v > 127n; v >>= 7n) out.push(Number(v & 127n) | 128)
  return [...out, Number(v)]
}
const bytes = (field: number, value: ArrayLike<number>) => (value.length ? [...varint((field << 3) | 2), ...varint(value.length), ...Array.from(value)] : [])
const text = (field: number, value: string) => bytes(field, utf8.encode(value))
/** A positive sint64. */
const int = (field: number, value: number) => [...varint(field << 3), ...varint(BigInt(value) * 2n)]
const any = (type: string, value: number[]) => [...text(1, type), ...bytes(2, value)]
const publicKey = (key: ArrayLike<number>) => any("/tm.PubKeySecp256k1", bytes(1, key))

export type Message = number[]
const ugnot = (amount: number) => (amount ? `${amount}ugnot` : "")

export const callMessage = (caller: string, pkg: string, func: string, args: string[], send = 0): Message =>
  any("/vm.m_call", [...text(1, caller), ...text(2, ugnot(send)), ...text(3, ugnot(1e6)), ...text(4, pkg), ...text(5, func), ...args.flatMap((a) => text(6, a))])
export const sendMessage = (from: string, to: string, amount: number): Message =>
  any("/bank.MsgSend", [...text(1, from), ...text(2, to), ...text(3, ugnot(amount))])
/** Opens another session, for `key`, that may do anything. */
export const sessionMessage = (owner: string, key: ArrayLike<number>, expires: number, limit: number): Message =>
  any("/auth.m_create_session", [...text(1, owner), ...bytes(2, publicKey(key)), ...int(3, expires), ...text(4, "*"), ...text(5, ugnot(limit))])

const GAS = 60_000_000

export type DryRun = {
  outcome: "allowed" | "refused" | "failed"
  /** The chain's own reason; empty when allowed. */
  says: string
}

/** Runs a message as if the session key signed it. `refused` means the session's permissions stopped it. */
export async function dryRunAsSession(message: Message, session: { address: string; key: ArrayLike<number> }): Promise<DryRun> {
  const signature = [...bytes(1, publicKey(session.key)), ...bytes(2, new Uint8Array(64)), ...text(3, session.address)]
  const tx = [...bytes(1, message), ...bytes(2, [...int(1, GAS), ...text(2, ugnot(GAS / 1000 + 1))]), ...bytes(3, signature)]
  const response = await fetch(CONFIG.rpc, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: ".app/simulate", data: btoa(String.fromCharCode(...tx)) } }),
  })
  if (!response.ok) throw new Error(`Gno RPC answered ${response.status}`)
  const value = (await response.json())?.result?.response?.Value
  if (!value) throw new Error("Gno.land did not run it")
  const result = fields(fields(Uint8Array.from(atob(value), (c) => c.charCodeAt(0))).get(1))
  const error = result.get(1)
  if (!error) return { outcome: "allowed", says: "" }
  const type = read(fields(error).get(1))
  const says = read(result.get(4)).match(/^\s*0\s+\S+:\d+ - (.+)$/m)?.[1] ?? type.replace(/^.*\./, "")
  return { outcome: type === "/std.SessionNotAllowedError" ? "refused" : "failed", says }
}

const read = (value?: Uint8Array) => new TextDecoder().decode(value)

/** The length-delimited fields of a protobuf message; the last one wins, numbers are skipped. */
function fields(message: Uint8Array = new Uint8Array()): Map<number, Uint8Array> {
  const out = new Map<number, Uint8Array>()
  let at = 0
  const next = () => {
    let value = 0
    for (let shift = 1; ; shift *= 128) {
      const byte = message[at++]
      value += (byte & 127) * shift
      if (!(byte & 128)) return value
    }
  }
  while (at < message.length) {
    const tag = next()
    const size = next()
    if (tag % 8 === 0) continue
    if (tag % 8 !== 2) throw new Error("unexpected reply from Gno.land")
    out.set(tag >> 3, message.subarray(at, at + size))
    at += size
  }
  return out
}
