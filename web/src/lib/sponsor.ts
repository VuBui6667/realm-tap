import { CONFIG, esploraFor } from "@/lib/config"
import { qevalJSON, qevalString, qevalUints } from "@/lib/gno"
import type { Invoice } from "@/lib/types"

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
  /** Where the gnome goes once minted, if the visitor gave an address; the transfer's Gno tx. */
  to?: string | null
  sentTx?: string | null
  sendError?: string
  createdAt: string
  bitcoin?: { confirmed: boolean; height: number | null; time: number | null }
  relayTip?: number
  invoiceStatus?: string
  blocksLeft?: number
  gnome?: string | null
}

const KEY = "realmtap:sponsored"

/** The invoice of this browser's sponsored mint, if any (sponsored mints exist only where the sponsor runs). */
export const mySponsored = () => (CONFIG.sponsor ? Number(localStorage.getItem(KEY)) || null : null)

function sponsorUrl(path: string) {
  if (!CONFIG.sponsor) throw new Error("Sponsored mints run on the Onyx testnet only; switch network to try one")
  return CONFIG.sponsor + path
}

async function asJSON(res: Response) {
  const body = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, body }
}

/** Asks the sponsor to mint a gnome and pay for it, and send it to `to` once minted. Returns the invoice to watch. */
export async function startSponsoredMint(to?: string | null): Promise<number> {
  const { ok, body } = await asJSON(
    await fetch(sponsorUrl("/mint"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(to ? { to } : {}) }),
  )
  const invoice = Number(body.invoice) || null
  if (invoice) localStorage.setItem(KEY, String(invoice))
  if (invoice) return invoice
  if (!ok) throw new Error(body.error ?? "The sponsor is unavailable")
  throw new Error("The sponsor returned no invoice")
}

/** The sponsor's record, then where it stands, read straight from mempool.space and the chain. */
export async function sponsoredStatus(invoice: number): Promise<SponsoredMint> {
  const { ok, body } = await asJSON(await fetch(sponsorUrl(`/mint/${invoice}`)))
  if (!ok) throw new Error(body.error ?? "Can’t reach the sponsor")
  const m = body as SponsoredMint
  const [tx, tip, inv, gnome] = await Promise.all([
    m.txid ? fetch(`${esploraFor("bitcoin-testnet4")}/tx/${m.txid}/status`).then((r) => r.json()).catch(() => null) : null,
    qevalUints(CONFIG.relay, "Tip()").then((n) => n[0]).catch(() => undefined),
    qevalJSON<Invoice>(CONFIG.btcpay, `InvoiceJSON(${invoice})`).catch(() => null),
    qevalString(CONFIG.gnomes, `OrderOf(${invoice}).Gnome`).catch(() => ""),
  ])
  return {
    ...m,
    bitcoin: { confirmed: !!tx?.confirmed, height: tx?.block_height ?? null, time: tx?.block_time ?? null },
    relayTip: tip,
    invoiceStatus: inv?.status,
    blocksLeft: inv?.blocks_left,
    gnome: gnome || null,
  }
}
