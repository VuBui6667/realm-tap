import { CONFIG } from "@/lib/config"

/** A mint paid by the sponsor Worker (sponsor/), and where it stands. */
export type SponsoredMint = {
  invoice: number
  buyer: string
  gnoTx: string
  address: string
  sats: number
  txid: string | null
  fee: number | null
  payError?: string
  after: number
  createdAt: string
  bitcoin?: { confirmed: boolean; height: number | null; time: number | null }
  relayTip?: number
  invoiceStatus?: string
  blocksLeft?: number
  gnome?: string | null
}

const KEY = "realmtap:sponsored"

/** The invoice of this browser's sponsored mint, if any. */
export const mySponsored = () => Number(localStorage.getItem(KEY)) || null

async function asJSON(res: Response) {
  const body = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, body }
}

/** Asks the sponsor to mint a gnome and pay for it. Returns the invoice to watch. */
export async function startSponsoredMint(): Promise<number> {
  const { ok, body } = await asJSON(await fetch(`${CONFIG.sponsor}/mint`, { method: "POST" }))
  const invoice = Number(body.invoice) || null
  if (invoice) localStorage.setItem(KEY, String(invoice))
  if (invoice) return invoice
  if (!ok) throw new Error(body.error ?? "The sponsor is unavailable")
  throw new Error("The sponsor returned no invoice")
}

export async function sponsoredStatus(invoice: number): Promise<SponsoredMint> {
  const { ok, body } = await asJSON(await fetch(`${CONFIG.sponsor}/mint/${invoice}`))
  if (!ok) throw new Error(body.error ?? "Can’t reach the sponsor")
  return body as SponsoredMint
}
