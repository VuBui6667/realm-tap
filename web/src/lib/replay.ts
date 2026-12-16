// What the "Try it" page shows: one paid invoice with every check redone in the browser, and the relay's
// own answer about any recent Bitcoin transaction.
import { CONFIG, NETWORKS } from "@/lib/config"
import { qevalJSON, qevalString, qevalUint } from "@/lib/gno"
import {
  checkPow, getBlockHash, getBlockTxs, getHeader, getMerkleProof, getRawTx, getTx, HEX64, merkleClimb,
  type BtcTx, type Header, type MerkleStep, type PowCheck,
} from "@/lib/proof"
import type { Gnome, Invoice } from "@/lib/types"

export const BITCOIN = "bitcoin-testnet4"

export type Story = {
  invoice: Invoice
  gnome: Gnome | null
  /** Read from the testnet, because this network has no paid invoice yet. */
  elsewhere: boolean
  tx: BtcTx
  header: Header
  pow: PowCheck
  merkle: { root: string; steps: MerkleStep[] }
}

async function paidInvoices(rpc?: string) {
  const [paid, gnomes] = await Promise.all([
    qevalJSON<Invoice[]>(CONFIG.btcpay, 'InvoicesJSON("paid", 12)', rpc),
    qevalJSON<Gnome[]>(CONFIG.gnomes, "GnomesJSON(48)", rpc).catch(() => [] as Gnome[]),
  ])
  return { paid: paid.filter((i) => HEX64.test(i.paid_tx)).sort((a, b) => b.id - a.id), gnomes }
}

/** The newest payment that bought a gnome, or else the newest payment of any kind. */
export async function loadStory(): Promise<Story> {
  let found = await paidInvoices()
  const elsewhere = found.paid.length === 0 && CONFIG.network !== "onyx"
  if (elsewhere) found = await paidInvoices(NETWORKS.onyx.rpc)
  const gnomeOf = (i: Invoice) => found.gnomes.find((g) => g.invoice === i.id) ?? null
  const invoice = found.paid.find(gnomeOf) ?? found.paid[0]
  if (!invoice) throw new Error("no paid invoice yet")
  const tx = await getTx(BITCOIN, invoice.paid_tx)
  const block = tx.status.block_hash ?? ""
  if (!HEX64.test(block)) throw new Error("the payment isn’t in a block")
  const [header, proof] = await Promise.all([getHeader(BITCOIN, block), getMerkleProof(BITCOIN, invoice.paid_tx)])
  const [pow, merkle] = await Promise.all([checkPow(header, block), merkleClimb(invoice.paid_tx, proof.merkle, proof.pos)])
  return { invoice, gnome: gnomeOf(invoice), elsewhere, tx, header, pow, merkle }
}

/** Raw transactions go into the query whole; keep them small enough for one RPC call. */
const MAX_RAW_HEX = 16_000

export type Question = { raw: string; height: number; proof: string; position: number }
const ask = (q: Question) => `VerifyRawTx("${q.raw}", ${q.height}, "${q.proof}", ${q.position}, 1)`

export type Answer = { txid: string; question: Question; expr: string; answer: string; confirmations: number }

/** Asks the relay realm whether Bitcoin contains a transaction. It answers with the transaction's id, or with nothing. */
export async function askRelay(txid: string): Promise<Answer> {
  const tx = await getTx(BITCOIN, txid)
  const height = tx.status.block_height
  const block = tx.status.block_hash ?? ""
  if (!tx.status.confirmed || !height || !HEX64.test(block)) throw new Error("That transaction isn’t in a block yet. Try again once it is.")
  const [raw, proof] = await Promise.all([getRawTx(BITCOIN, txid), getMerkleProof(BITCOIN, txid)])
  if (raw.length > MAX_RAW_HEX) throw new Error("That transaction is too large to send in one question. Pick a smaller one.")
  const question = { raw, height, proof: proof.merkle.join(""), position: proof.pos }
  const expr = ask(question)
  const [answer, confirmations] = await Promise.all([
    qevalString(CONFIG.relay, expr),
    qevalUint(CONFIG.relay, `Confirmations(${height}, "${block}")`).catch(() => 0),
  ])
  return { txid, question, expr, answer, confirmations }
}

/** The same question with one digit of the proof changed (or the position, when a block holds one transaction). */
export async function askWrong({ question: q }: Answer) {
  const last = q.proof.at(-1) === "0" ? "1" : "0"
  const expr = ask(q.proof ? { ...q, proof: q.proof.slice(0, -1) + last } : { ...q, position: q.position + 1 })
  return { expr, answer: await qevalString(CONFIG.relay, expr) }
}

/** A small transaction in a block the relay holds and that has work on top: the newest blocks often have none. */
export async function recentTx(lowest: number, tip: number): Promise<string> {
  const top = tip - 1
  const bottom = Math.max(lowest + 10, top - 120)
  for (let attempt = 0; attempt < 6; attempt++) {
    const height = bottom + Math.floor(Math.random() * (top - bottom + 1))
    const hash = await getBlockHash(BITCOIN, height)
    if ((await qevalUint(CONFIG.relay, `Confirmations(${height}, "${hash}")`).catch(() => 0)) < 1) continue
    const small = (await getBlockTxs(BITCOIN, hash)).filter((t) => t.size * 2 <= MAX_RAW_HEX && HEX64.test(t.txid))
    const paying = small.filter((t) => !t.vin[0]?.is_coinbase)
    // Many testnet4 blocks hold only the miner's own transaction: look for a fuller one first.
    const pool = paying.length > 0 || attempt < 5 ? paying : small
    const pick = pool[Math.floor(Math.random() * pool.length)]
    if (pick) return pick.txid
  }
  throw new Error("No small transaction turned up in the recent blocks. Try again.")
}
