import { esploraFor } from "@/lib/config"
import type { BtcBlock, Order, Payment } from "@/lib/types"

async function getJSON<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return response.json() as Promise<T>
}

/** Up to 15 blocks ending at `height`, newest first. */
export function blocksUpTo(network: string, height: number) {
  return getJSON<BtcBlock[]>(`${esploraFor(network)}/v1/blocks/${height}`)
}

export async function bitcoinTip(network: string): Promise<number> {
  const response = await fetch(`${esploraFor(network)}/blocks/tip/height`)
  if (!response.ok) throw new Error(`tip height: ${response.status}`)
  return Number(await response.text())
}

/** On testnet4 a block 20 minutes after the previous one may be mined at difficulty 1. */
export const isMinDifficulty = (block: BtcBlock) => block.difficulty <= 1

type EsploraTx = {
  txid: string
  status: { confirmed: boolean; block_height?: number; block_hash?: string }
  vout: { scriptpubkey_address?: string; value: number }[]
}

const HEX64 = /^[0-9a-f]{64}$/

/** Transactions to an address: the mempool and the newest confirmed ones, then older confirmed
 * pages until blocks at or below `after`, so dust sent to the address can't hide a payment. */
async function addressTxs(network: string, address: string, after: number): Promise<EsploraTx[]> {
  const base = `${esploraFor(network)}/address/${address}`
  const out = await getJSON<EsploraTx[]>(`${base}/txs`)
  let page = out.filter((tx) => tx.status.confirmed)
  for (let i = 0; i < 6 && page.length >= 25 && (page[page.length - 1].status.block_height ?? 0) > after; i++) {
    page = await getJSON<EsploraTx[]>(`${base}/txs/chain/${page[page.length - 1].txid}`)
    out.push(...page)
  }
  return out
}

// The realms' rule: one transaction paying the exact amount to the address, mined in a block
// after `after` and no later than `deadline`. The oldest match wins: a later duplicate (sent after
// the window, say) must not hide the payment that counts.
export async function findPaidTx(network: string, address: string, sats: number, after: number, deadline: number): Promise<Payment | null> {
  let pending: Payment | null = null
  let best: Payment | null = null
  for (const tx of await addressTxs(network, address, after)) {
    const paid = tx.vout
      .filter((out) => out.scriptpubkey_address === address.toLowerCase())
      .reduce((sum, out) => sum + out.value, 0)
    if (paid !== sats) continue
    // txid and block hash end up in Gno query expressions and URLs: accept only proper hex.
    if (!HEX64.test(tx.txid)) continue
    if (!tx.status.confirmed) {
      pending ??= { txid: tx.txid, height: null }
      continue
    }
    const height = tx.status.block_height ?? 0
    if (!Number.isSafeInteger(height) || !HEX64.test(tx.status.block_hash ?? "")) continue
    if (height > after && height <= deadline && (!best || height < (best.height ?? Infinity))) {
      best = { txid: tx.txid, height, hash: tx.status.block_hash }
    }
  }
  return best ?? pending
}

export async function findPayment(network: string, order: Order): Promise<Payment | null> {
  const r = order.reservation
  return r ? findPaidTx(network, order.btc_address, r.sats, r.after, r.deadline) : null
}

/** Raw transaction and Merkle proof in the shape Claim() takes. */
export async function claimProof(network: string, txid: string) {
  const base = esploraFor(network)
  const raw = (await (await fetch(`${base}/tx/${txid}/hex`)).text()).trim()
  const proof = await getJSON<{ merkle: string[]; pos: number }>(`${base}/tx/${txid}/merkle-proof`)
  return { raw, proof: proof.merkle.join(""), index: proof.pos }
}

export type FeeRates = { fastestFee: number; halfHourFee: number; hourFee: number; minimumFee: number }

/** mempool.space's recommended fee rates, in sat/vB. */
export function feeRates(network: string) {
  return getJSON<FeeRates>(`${esploraFor(network)}/v1/fees/recommended`)
}
