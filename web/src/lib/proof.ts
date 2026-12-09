// What a Bitcoin light client checks, redone in the browser with WebCrypto: a block header's
// proof-of-work and a transaction's Merkle path. The replay page runs these next to the realm's
// own answers, so a reader can see the same facts checked twice.
import { esploraFor } from "@/lib/config"

export const HEX64 = /^[0-9a-f]{64}$/
const HEX = /^(?:[0-9a-f]{2})*$/

export function fromHex(hex: string): Uint8Array {
  if (!HEX.test(hex)) throw new Error("not hex")
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16)
  return out
}

export const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")

/** Bitcoin shows hashes byte-reversed ("display order"). */
export const reverseHex = (hex: string) => toHex(fromHex(hex).reverse())

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource))
}

/** SHA-256 twice, as Bitcoin hashes headers, transactions and Merkle nodes. */
export async function sha256d(bytes: Uint8Array): Promise<Uint8Array> {
  return sha256(await sha256(bytes))
}

const u32le = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0

export type Header = {
  hex: string
  version: number
  prev: string
  merkleRoot: string
  time: number
  bits: number
  nonce: number
}

/** The six fields of an 80-byte block header. */
export function parseHeader(hex: string): Header {
  const b = fromHex(hex)
  if (b.length !== 80) throw new Error("a block header is 80 bytes")
  return {
    hex,
    version: u32le(b, 0),
    prev: toHex(b.slice(4, 36).reverse()),
    merkleRoot: toHex(b.slice(36, 68).reverse()),
    time: u32le(b, 68),
    bits: u32le(b, 72),
    nonce: u32le(b, 76),
  }
}

/** The target a compact `bits` value encodes: the block hash must not exceed it. */
export function bitsToTarget(bits: number): bigint {
  const exponent = bits >>> 24
  const mantissa = BigInt(bits & 0x007fffff)
  return exponent <= 3 ? mantissa >> BigInt(8 * (3 - exponent)) : mantissa << BigInt(8 * (exponent - 3))
}

/** Leading zero bits of a 256-bit number: how much work a hash below it shows. */
export function zeroBits(n: bigint): number {
  return n === 0n ? 256 : 256 - n.toString(2).length
}

export type PowCheck = { hash: string; target: string; hashMatches: boolean; meetsTarget: boolean; zeros: number; targetZeros: number }

/** Hash the header and compare it with the block's id and with the target its bits name. */
export async function checkPow(header: Header, blockHash: string): Promise<PowCheck> {
  const hash = toHex((await sha256d(fromHex(header.hex))).reverse())
  const value = BigInt(`0x${hash}`)
  const target = bitsToTarget(header.bits)
  return {
    hash,
    target: target.toString(16).padStart(64, "0"),
    hashMatches: hash === blockHash,
    meetsTarget: value <= target,
    zeros: zeroBits(value),
    targetZeros: zeroBits(target),
  }
}

export type MerkleStep = { sibling: string; side: "left" | "right"; result: string }

/** Climb from a txid to the Merkle root along a proof (siblings in display order, leaf first). */
export async function merkleClimb(txid: string, siblings: string[], position: number): Promise<{ root: string; steps: MerkleStep[] }> {
  let node = fromHex(txid).reverse()
  let pos = position
  const steps: MerkleStep[] = []
  for (const sibling of siblings) {
    const s = fromHex(sibling).reverse()
    const right = pos & 1 // our node is the right child: the sibling goes first
    const pair = new Uint8Array(64)
    pair.set(right ? s : node, 0)
    pair.set(right ? node : s, 32)
    node = await sha256d(pair)
    steps.push({ sibling, side: right ? "left" : "right", result: toHex(node.slice().reverse()) })
    pos >>>= 1
  }
  return { root: toHex(node.reverse()), steps }
}

// mempool.space (Esplora) reads. Every value that later goes into a Gno query is checked as hex.

async function getJSON<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`mempool.space answered ${response.status}`)
  return response.json() as Promise<T>
}

async function getText(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`mempool.space answered ${response.status}`)
  return (await response.text()).trim()
}

export type BtcTx = {
  txid: string
  size: number
  weight: number
  fee: number
  vin: { is_coinbase: boolean }[]
  vout: { scriptpubkey_address?: string; scriptpubkey_type: string; value: number }[]
  status: { confirmed: boolean; block_height?: number; block_hash?: string; block_time?: number }
}

export const getTx = (network: string, txid: string) => getJSON<BtcTx>(`${esploraFor(network)}/tx/${txid}`)

export async function getRawTx(network: string, txid: string) {
  const raw = await getText(`${esploraFor(network)}/tx/${txid}/hex`)
  if (!HEX.test(raw)) throw new Error("unexpected transaction data")
  return raw
}

export async function getHeader(network: string, blockHash: string) {
  const hex = await getText(`${esploraFor(network)}/block/${blockHash}/header`)
  return parseHeader(hex)
}

export async function getMerkleProof(network: string, txid: string) {
  const proof = await getJSON<{ block_height: number; merkle: string[]; pos: number }>(`${esploraFor(network)}/tx/${txid}/merkle-proof`)
  if (!proof.merkle.every((h) => HEX64.test(h)) || !Number.isSafeInteger(proof.pos)) throw new Error("unexpected proof data")
  return proof
}

export async function getBlockHash(network: string, height: number) {
  const hash = await getText(`${esploraFor(network)}/block-height/${height}`)
  if (!HEX64.test(hash)) throw new Error("unexpected block hash")
  return hash
}

/** The first transactions of a block (up to 25), with their sizes. */
export const getBlockTxs = (network: string, blockHash: string) => getJSON<BtcTx[]>(`${esploraFor(network)}/block/${blockHash}/txs/0`)
