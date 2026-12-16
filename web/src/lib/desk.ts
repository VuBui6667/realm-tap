import btcPolicy from "../../../desk/policy.btc.json"
import testPolicy from "../../../desk/policy.json"
import btcPayouts from "../../../desk/payouts.btc.txt?raw"
import mainnetPayouts from "../../../desk/payouts.mainnet.txt?raw"
import onyxPayouts from "../../../desk/payouts.onyx.txt?raw"
import { BITCOIN_REALMS, CONFIG, TEST_REALMS, type Realms } from "@/lib/config"
import { queryJSON } from "@/lib/gno"
import type { Order } from "@/lib/types"

/** A desk on one market: its rules and the Bitcoin addresses its owner approved, from the files the desk itself reads (desk/). */
export type Desk = { realms: Realms; policy: typeof testPolicy; payouts: string[]; payoutsFile: string }

const addresses = (file: string) => file.split("\n").map((line) => line.split("#")[0].trim()).filter(Boolean)
export const TEST_DESK: Desk = {
  realms: TEST_REALMS, policy: testPolicy,
  payouts: addresses(CONFIG.network === "mainnet" ? mainnetPayouts : onyxPayouts), payoutsFile: `payouts.${CONFIG.network}.txt`,
}
/** The one that sells for BTC; only Gno.land mainnet has that market. */
export const BTC_DESK: Desk | null = BITCOIN_REALMS && { realms: BITCOIN_REALMS, policy: btcPolicy, payouts: addresses(btcPayouts), payoutsFile: "payouts.btc.txt" }
const PAYOUTS = new Set([...TEST_DESK.payouts, ...(BTC_DESK?.payouts ?? [])])

export const isDeskAddress = (address: string) => PAYOUTS.has(address)

/** An order the desk posted: the owner's, paid to an address on one of the desk's published lists. */
export const isDeskOrder = (o: Order) => o.seller === CONFIG.namespace && isDeskAddress(o.btc_address)

type RawSession = {
  BaseSessionAccount: {
    BaseAccount: { address: string; sequence: string; public_key?: { value: string } | null }
    expires_at?: string
    spend_limit?: string
    spend_used?: string
    spend_period?: string
    spend_reset?: string
  }
  allow_paths?: string[]
}

export type DeskSession = {
  address: string
  /** Its public key; null until the chain knows it. */
  key: Uint8Array | null
  /** Transactions the desk has signed. */
  transactions: number
  /** Unix seconds; 0 when it never ends. */
  expires: number
  limit: number
  used: number
  /** Seconds after which the limit starts over; 0 when it is one limit for the session's whole life. */
  period: number
  expired: boolean
}

const ugnot = (coins?: string) => Number(coins?.match(/(?:^|,)(\d+)ugnot(?:,|$)/)?.[1] ?? 0)

/** The session keys the owner granted to trade on this swap and nothing else, read from the chain's auth module. */
export async function deskSessions(swap: string): Promise<DeskSession[]> {
  const sessions = (await queryJSON<RawSession[] | null>(`auth/accounts/${CONFIG.namespace}/sessions`)) ?? []
  const now = Date.now() / 1000
  return sessions
    .filter((s) => s.allow_paths?.length === 1 && s.allow_paths[0] === `vm/exec:${swap}`)
    .map(({ BaseSessionAccount: s }) => {
      const expires = Number(s.expires_at ?? 0)
      const period = Number(s.spend_period ?? 0)
      const renewed = period > 0 && now >= Number(s.spend_reset ?? 0) + period
      return {
        address: s.BaseAccount.address,
        key: s.BaseAccount.public_key?.value ? Uint8Array.from(atob(s.BaseAccount.public_key.value), (c) => c.charCodeAt(0)) : null,
        transactions: Number(s.BaseAccount.sequence),
        expires,
        limit: ugnot(s.spend_limit),
        used: renewed ? 0 : ugnot(s.spend_used),
        period,
        expired: expires > 0 && now >= expires,
      }
    })
    .sort((a, b) => Number(a.expired) - Number(b.expired) || b.expires - a.expires)
}
