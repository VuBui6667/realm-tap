import { CONFIG } from "@/lib/config"
import { isDeskAddress } from "@/lib/desk"

/**
 * The desk's history: what the swap's events and the owner's session transactions say happened.
 * Read from Gno.land's own transaction indexer; the node itself cannot search past transactions.
 */

export type LogEntry = {
  key: string
  kind: "posted" | "withdrawn" | "reserved" | "filled" | "expired" | "granted" | "revoked"
  order?: number
  /** Who reserved or received the GNOT. */
  buyer?: string
  ugnot?: number
  sats?: number
  /** The Bitcoin payment of a filled order. */
  btcTx?: string
  /** Unix seconds a granted session ends; 0 when it never does. */
  expires?: number
  hash: string
  height: number
  /** Unix seconds; null when the indexer did not give the block's time. */
  time: number | null
}

type Tx = {
  hash: string
  block_height: number
  messages: { typeUrl: string; value: { caller?: string; func?: string; args?: string[] | null; raw?: string } }[]
  response: { events: { type?: string; pkg_path?: string; attrs?: { key: string; value: string }[] }[] | null }
}

const KINDS: Record<string, LogEntry["kind"]> = {
  OrderCreated: "posted",
  OrderCancelled: "withdrawn",
  OrderReserved: "reserved",
  OrderFilled: "filled",
  ReservationExpired: "expired",
}

async function graphql<T>(query: string): Promise<T> {
  const response = await fetch(CONFIG.indexer!, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  })
  if (!response.ok) throw new Error(`the indexer answered ${response.status}`)
  const json = await response.json()
  if (!json.data || json.errors) throw new Error(json.errors?.[0]?.message ?? "the indexer sent no data")
  return json.data as T
}

const FIELDS = `hash block_height messages { typeUrl value {
  ... on MsgCall { caller func args } ... on UnexpectedMessage { raw } } }
  response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }`

/** Block times never change, so each is asked for once. */
const times = new Map<number, number>()
async function loadTimes(heights: number[]) {
  const missing = [...new Set(heights)].filter((h) => !times.has(h))
  if (!missing.length) return
  const data = await graphql<Record<string, { height: number; time: string }[]>>(
    `{ ${missing.map((h) => `b${h}: getBlocks(where: {height: {eq: ${h}}}) { height time }`).join(" ")} }`,
  )
  for (const [block] of Object.values(data)) if (block) times.set(block.height, Math.floor(Date.parse(block.time) / 1000))
}

const ugnotIn = (coins?: { denom: string; amount: number }[]) => Number(coins?.find((c) => c.denom === "ugnot")?.amount ?? 0)

/** Sessions of the owner for the swap alone, opened or ended. */
function sessionEntries(swap: string, txs: Tx[]): LogEntry[] {
  const deskKeys = new Set<string>()
  const entries: LogEntry[] = []
  // Oldest first, so that an ended session is recognised by the key it was opened for.
  for (const tx of [...txs].sort((a, b) => a.block_height - b.block_height)) {
    tx.messages.forEach((m, i) => {
      if (!m.value.raw) return
      const raw = JSON.parse(m.value.raw)
      if (raw.creator !== CONFIG.namespace) return
      const base = { key: `${tx.hash}-${i}`, hash: tx.hash, height: tx.block_height, time: null }
      const id = JSON.stringify(raw.session_key)
      if (m.typeUrl === "create_session" && raw.allow_paths?.length === 1 && raw.allow_paths[0] === `vm/exec:${swap}`) {
        deskKeys.add(id)
        entries.push({ ...base, kind: "granted", ugnot: ugnotIn(raw.spend_limit), expires: Number(raw.expires_at ?? 0) })
      } else if (m.typeUrl === "revoke_all_sessions" ? deskKeys.size > 0 : m.typeUrl === "revoke_session" && deskKeys.has(id)) {
        entries.push({ ...base, kind: "revoked" })
      }
    })
  }
  return entries
}

/** What happened to the orders whose Bitcoin address is on the desk's list. */
function orderEntries(swap: string, txs: Tx[]): LogEntry[] {
  const posted = new Map<number, { ugnot: number; sats: number }>()
  /** What the last buyer had to send: a little over the price, and what a filled order really paid. */
  const asked = new Map<number, number>()
  const entries: LogEntry[] = []
  for (const tx of [...txs].sort((a, b) => a.block_height - b.block_height)) {
    ;(tx.response.events ?? []).forEach((event, i) => {
      const kind = KINDS[event.type ?? ""]
      if (!kind || event.pkg_path !== swap) return
      const attr = Object.fromEntries((event.attrs ?? []).map((a) => [a.key, a.value]))
      const order = Number(attr.id)
      if (kind === "posted") {
        // The event does not carry the Bitcoin address; the call that posted the order does.
        const byDesk = tx.messages.some(
          ({ value: v }) => v.caller === CONFIG.namespace && v.func === "CreateOrder" && v.args?.[0] === attr.sats && isDeskAddress(v.args[1]),
        )
        if (!byDesk) return
        posted.set(order, { ugnot: Number(attr.ugnot), sats: Number(attr.sats) })
      }
      const terms = posted.get(order)
      if (!terms) return
      if (kind === "reserved") asked.set(order, Number(attr.sats))
      entries.push({
        key: `${tx.hash}-${i}`, kind, order, ...terms,
        ...(kind === "reserved" || kind === "filled" ? { sats: asked.get(order) ?? terms.sats } : {}),
        buyer: attr.buyer, btcTx: attr.btc_tx, hash: tx.hash, height: tx.block_height, time: null,
      })
    })
  }
  return entries
}

/** Just before the desk's first session. The indexer walks every block it is asked about, so the whole chain takes it 10 s. */
const SINCE = { mainnet: 2_307_000, onyx: 1_881_000 }[CONFIG.network]

/** Transactions already read for each swap, and the block to go on from: a refresh asks only for what is new. */
const read = new Map<string, { swap: Map<string, Tx>; sessions: Map<string, Tx>; from: number }>()

/** The desk's latest events on one swap, newest first. */
export async function deskLog(swap: string, limit = 30): Promise<LogEntry[]> {
  const seen = read.get(swap) ?? { swap: new Map<string, Tx>(), sessions: new Map<string, Tx>(), from: SINCE }
  read.set(swap, seen)
  const where = `success: {eq: true}, block_height: {gt: ${seen.from}}`
  const order = "order: {heightAndIndex: DESC}, limit: 500"
  const data = await graphql<{ latestBlockHeight: number; swap: Tx[] | null; sessions: Tx[] | null }>(`{
    latestBlockHeight
    swap: getTransactions(where: {${where}, response: {events: {GnoEvent: {pkg_path: {eq: "${swap}"}}}}}, ${order}) { ${FIELDS} }
    sessions: getTransactions(where: {${where}, messages: {typeUrl: {like: "session"}}}, ${order}) { ${FIELDS} }
  }`)
  for (const tx of data.swap ?? []) seen.swap.set(tx.hash, tx)
  for (const tx of data.sessions ?? []) seen.sessions.set(tx.hash, tx)
  seen.from = Math.max(seen.from, data.latestBlockHeight - 20) // a few blocks again, in case the indexer was still writing them

  const entries = [...orderEntries(swap, [...seen.swap.values()]), ...sessionEntries(swap, [...seen.sessions.values()])]
    .sort((a, b) => b.height - a.height)
    .slice(0, limit)
  await loadTimes(entries.map((e) => e.height)).catch(() => undefined) // a log without times still says what happened
  return entries.map((e) => ({ ...e, time: times.get(e.height) ?? null }))
}
