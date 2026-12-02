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

// The realm's rule: one transaction paying the exact amount to the order's
// address, mined in a block after the reservation and no later than its deadline.
export async function findPayment(network: string, order: Order): Promise<Payment | null> {
  const reservation = order.reservation
  if (!reservation) return null
  const txs = await getJSON<EsploraTx[]>(`${esploraFor(network)}/address/${order.btc_address}/txs`)
  let pending: Payment | null = null
  for (const tx of txs) {
    const paid = tx.vout
      .filter((out) => out.scriptpubkey_address === order.btc_address)
      .reduce((sum, out) => sum + out.value, 0)
    if (paid !== reservation.sats) continue
    if (!tx.status.confirmed) {
      pending = { txid: tx.txid, height: null }
      continue
    }
    const height = tx.status.block_height ?? 0
    if (height > reservation.after && height <= reservation.deadline) {
      return { txid: tx.txid, height, hash: tx.status.block_hash }
    }
  }
  return pending
}

/** Raw transaction and Merkle proof in the shape Claim() takes. */
export async function claimProof(network: string, txid: string) {
  const base = esploraFor(network)
  const raw = (await (await fetch(`${base}/tx/${txid}/hex`)).text()).trim()
  const proof = await getJSON<{ merkle: string[]; pos: number }>(`${base}/tx/${txid}/merkle-proof`)
  return { raw, proof: proof.merkle.join(""), index: proof.pos }
}
