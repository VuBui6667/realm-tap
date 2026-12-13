/**
 * @realmtap/btcpay: take bitcoin in any app through btcpay, a realm on Gno.land.
 *
 * No dependencies; runs anywhere `fetch` does (browsers, Node 18+, Deno, Bun, workers).
 * It reads btcpay over Gno.land's JSON-RPC, follows its events, looks for payments on
 * Bitcoin through an Esplora API (mempool.space by default), and builds the transaction
 * that opens an invoice. Signing stays with a wallet (Adena) or your own key (gnokey).
 */

/** Gno.land mainnet (gnoland-1), the default. Payments use Bitcoin testnet4. */
export const MAINNET = {
  rpc: "https://rpc.gno.land:443",
  chainId: "gnoland-1",
  btcpay: "gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4",
  relay: "gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2",
  esplora: "https://mempool.space/testnet4/api",
  checkout: "https://realm-tap.pages.dev/?network=mainnet#/pay/",
} as const

/** The Onyx testnet (onyx-1): same realms, free test GNOT. `new BtcPay(ONYX)`. */
export const ONYX = {
  rpc: "https://rpc.onyx.testnets.gno.land:443",
  chainId: "onyx-1",
  btcpay: "gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v4",
  relay: "gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2",
  esplora: "https://mempool.space/testnet4/api",
  checkout: "https://realm-tap.pages.dev/?network=onyx#/pay/",
} as const

export type Options = {
  /** Gno.land JSON-RPC endpoint. */
  rpc?: string
  chainId?: string
  /** btcpay realm path. */
  btcpay?: string
  /** btcrelay realm path, for confirmations. */
  relay?: string
  /** Esplora API for the relay's Bitcoin network. */
  esplora?: string
  /** Checkout page prefix; the invoice id is appended. */
  checkout?: string
  fetch?: typeof fetch
}

export type InvoiceStatus = "open" | "paid" | "expired"

export type Invoice = {
  id: number
  merchant: string
  merchant_pkg: string
  address: string
  asked_sats: number
  sats: number
  memo: string
  confirmations: number
  /** Relay tip when the invoice opened: the payment must be in a later block. */
  after: number
  /** Estimate of the last block the payment may be in (relay tip + blocks_left). */
  deadline: number
  /** About how many Bitcoin blocks remain to pay, counted by work. */
  blocks_left: number
  status: InvoiceStatus
  paid_tx: string
  paid_height: number
}

export type Config = {
  network: string
  relay_tip: number
  min_sats: number
  pay_window: number
  claim_grace: number
  min_confirmations: number
  max_confirmations: number
  invoices: number
  paid: number
}

export type InvoiceEvent = {
  type: "InvoiceOpened" | "InvoicePaid"
  /** Gno.land block height. */
  height: number
  attrs: Record<string, string>
}

export type Payment = {
  txid: string
  /** null while in the mempool. */
  height: number | null
  blockHash?: string
  /** Confirmations counted by the relay (by work on testnet4); 0 until mined and relayed. */
  confirmations: number
}

/** A MsgCall, as Adena's DoContract and gno-js-client take it. */
export type MsgCall = {
  type: "/vm.m_call"
  value: { caller: string; send: string; pkg_path: string; func: string; args: string[] }
}

export type OpenParams = {
  /** A Bitcoin address you control. */
  btcAddress: string
  /** Price in sats, at least 1,000. The invoice may ask up to 100 more to stay unique. */
  sats: number
  /** Up to 140 characters. */
  memo?: string
  /** 1 to 6; 1 is fine for small things. */
  confirmations?: number
}

export class GnoError extends Error {}

export class BtcPay {
  readonly rpc: string
  readonly chainId: string
  readonly btcpay: string
  readonly relay: string
  readonly esplora: string
  readonly checkout: string
  private readonly f: typeof fetch

  constructor(options: Options = {}) {
    this.rpc = options.rpc ?? MAINNET.rpc
    this.chainId = options.chainId ?? MAINNET.chainId
    this.btcpay = options.btcpay ?? MAINNET.btcpay
    this.relay = options.relay ?? MAINNET.relay
    this.esplora = options.esplora ?? MAINNET.esplora
    this.checkout = options.checkout ?? MAINNET.checkout
    this.f = options.fetch ?? globalThis.fetch.bind(globalThis)
  }

  // ---- reading btcpay -------------------------------------------------------------------

  /** One invoice, or null if there is none with that id. */
  async invoice(id: number): Promise<Invoice | null> {
    return parseJSONString<Invoice | null>(await this.qeval(this.btcpay, `InvoiceJSON(${int(id)})`))
  }

  /** Up to max invoices, newest first, optionally only those with one status. */
  async invoices(status: InvoiceStatus | "" = "", max = 20): Promise<Invoice[]> {
    return parseJSONString<Invoice[]>(await this.qeval(this.btcpay, `InvoicesJSON(${JSON.stringify(status)}, ${int(max)})`))
  }

  async status(id: number): Promise<InvoiceStatus> {
    return parseString(await this.qeval(this.btcpay, `Status(${int(id)})`)) as InvoiceStatus
  }

  async isPaid(id: number): Promise<boolean> {
    return parseBool(await this.qeval(this.btcpay, `IsPaid(${int(id)})`))
  }

  /** About how many Bitcoin blocks remain to pay invoice id, counted by work. */
  async blocksLeft(id: number): Promise<number> {
    return parseUint(await this.qeval(this.btcpay, `BlocksLeft(${int(id)})`))
  }

  /** btcpay's rules and counters. */
  async config(): Promise<Config> {
    return parseJSONString<Config>(await this.qeval(this.btcpay, "ConfigJSON()"))
  }

  /** The checkout page for invoice id: QR code, exact amount, live status. */
  checkoutUrl(id: number): string {
    return this.checkout + int(id)
  }

  // ---- opening invoices -----------------------------------------------------------------

  /** The unsigned call that opens an invoice; whoever signs it is the merchant. */
  openMsg(caller: string, p: OpenParams): MsgCall {
    checkOpen(p)
    return {
      type: "/vm.m_call",
      value: {
        caller,
        send: "",
        pkg_path: this.btcpay,
        func: "Open",
        args: [p.btcAddress, String(p.sats), p.memo ?? "", String(p.confirmations ?? 1)],
      },
    }
  }

  /**
   * Opens an invoice with the Adena wallet (window.adena) and returns its id. The connected
   * account signs, pays the gas and the storage deposit (~0.6 GNOT), and becomes the merchant.
   */
  async openWithAdena(adena: AdenaLike, p: OpenParams): Promise<number> {
    const account = await adena.GetAccount()
    const caller = account?.data?.address
    if (!caller) throw new GnoError("Adena did not share an account: connect the wallet first")
    const result = await adena.DoContract(
      { messages: [this.openMsg(caller, p)], networkInfo: { chainId: this.chainId, rpcUrl: this.rpc } },
      { isVisibleResult: false },
    )
    if (result?.status !== "success") throw new GnoError(`Open failed: ${result?.message ?? "declined"}`)
    const data = result?.data?.Data ?? result?.data?.data
    const id = typeof data === "string" ? idFromResult(data) : null
    if (id !== null) return id
    // Wallet didn't return the result: take the newest invoice this account opened.
    const mine = (await this.invoices("", 10)).find((i) => i.merchant === caller && i.address === p.btcAddress)
    if (!mine) throw new GnoError("Open went through but its invoice id was not found")
    return mine.id
  }

  /** The gnokey command that opens an invoice with a key on a server (any language can run it). */
  openCommand(keyName: string, p: OpenParams): string {
    checkOpen(p)
    if (!/^[\w.@-]{1,64}$/.test(keyName)) throw new GnoError("keyName may only hold letters, digits, _ . @ -")
    const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
    return [
      `gnokey maketx call -pkgpath ${this.btcpay} -func Open`,
      `-args ${q(p.btcAddress)} -args ${p.sats} -args ${q(p.memo ?? "")} -args ${p.confirmations ?? 1}`,
      `-gas-wanted 25000000 -gas-fee 25001ugnot -max-deposit 1000000ugnot`,
      `-broadcast -chainid ${this.chainId} -remote ${this.rpc} ${keyName}`,
    ].join(" ")
  }

  // ---- knowing when it's paid -----------------------------------------------------------

  /**
   * Where the payment for an invoice stands on Bitcoin: not seen (null), in the mempool, or
   * mined with N confirmations as the relay counts them. Read-only; btcpay itself only says
   * "paid" once someone (normally the relay bot) submits the proof.
   */
  async payment(invoice: Invoice): Promise<Payment | null> {
    if (invoice.status === "paid") {
      return { txid: invoice.paid_tx, height: invoice.paid_height, confirmations: invoice.confirmations }
    }
    // The mempool and the newest confirmed transactions, then older pages down to the invoice's
    // window, so dust sent to the address can't hide the payment.
    const base = `${this.esplora}/address/${invoice.address}`
    const txs = await this.getJSON<EsploraTx[]>(`${base}/txs`)
    let page = txs.filter((t) => t.status.confirmed)
    for (let i = 0; i < 6 && page.length >= 25 && (page[page.length - 1].status.block_height ?? 0) > invoice.after; i++) {
      page = await this.getJSON<EsploraTx[]>(`${base}/txs/chain/${page[page.length - 1].txid}`)
      txs.push(...page)
    }
    let pending: Payment | null = null
    let best: { tx: EsploraTx; height: number } | null = null
    for (const tx of txs) {
      const paid = tx.vout.filter((o) => o.scriptpubkey_address === invoice.address).reduce((s, o) => s + o.value, 0)
      if (paid !== invoice.sats || !HEX64.test(tx.txid)) continue
      if (!tx.status.confirmed) {
        pending ??= { txid: tx.txid, height: null, confirmations: 0 }
        continue
      }
      const height = tx.status.block_height ?? 0
      // The oldest match wins: a later duplicate (sent after the window) must not hide it.
      if (height > invoice.after && Number.isSafeInteger(height) && (!best || height < best.height)) best = { tx, height }
    }
    if (!best) return pending
    const hash = best.tx.status.block_hash ?? ""
    // The hash goes into a Gno expression: only accept what Esplora should send.
    const confirmations = HEX64.test(hash)
      ? await this.qeval(this.relay, `Confirmations(${best.height},"${hash}")`).then(parseUint, () => 0)
      : 0
    return { txid: best.tx.txid, height: best.height, blockHash: hash || undefined, confirmations }
  }

  /**
   * Calls onChange whenever the invoice changes (status, blocks left), until it is paid or
   * expired or you call the returned stop function. Polls every intervalMs (default 30 s).
   */
  watch(id: number, onChange: (invoice: Invoice) => void, intervalMs = 30_000): () => void {
    let last = ""
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      if (stopped) return
      try {
        const inv = await this.invoice(id)
        if (inv) {
          const key = `${inv.status}:${inv.blocks_left}:${inv.paid_tx}`
          if (key !== last) {
            last = key
            onChange(inv)
          }
          if (inv.status !== "open") return
        }
      } catch {
        // try again next tick
      }
      timer = setTimeout(tick, intervalMs)
    }
    tick()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
    }
  }

  /** btcpay's InvoiceOpened and InvoicePaid events in Gno.land blocks from..to (inclusive). */
  async events(fromHeight: number, toHeight?: number): Promise<InvoiceEvent[]> {
    const to = toHeight ?? (await this.latestHeight())
    const out: InvoiceEvent[] = []
    for (let h = fromHeight; h <= to; h++) {
      const r = await this.getJSON<BlockResults>(`${this.rpc}/block_results?height=${h}`)
      for (const tx of r.result?.results?.deliver_tx ?? []) {
        for (const e of tx?.ResponseBase?.Events ?? []) {
          if (e.pkg_path !== this.btcpay || (e.type !== "InvoiceOpened" && e.type !== "InvoicePaid")) continue
          out.push({ type: e.type, height: h, attrs: Object.fromEntries((e.attrs ?? []).map((a) => [a.key, a.value])) })
        }
      }
    }
    return out
  }

  /** The latest Gno.land block height. */
  async latestHeight(): Promise<number> {
    const s = await this.getJSON<{ result: { sync_info: { latest_block_height: string } } }>(`${this.rpc}/status`)
    return Number(s.result.sync_info.latest_block_height)
  }

  // ---- low level --------------------------------------------------------------------------

  /** Runs a read-only expression in a realm (vm/qeval) and returns what it printed. */
  async qeval(pkgPath: string, expr: string): Promise<string> {
    const res = await this.f(this.rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data: b64(`${pkgPath}.${expr}`) } }),
    })
    if (!res.ok) throw new GnoError(`Gno RPC answered ${res.status}`)
    const body = (await res.json()) as { result?: { response?: { ResponseBase?: { Error: { value?: string } | null; Data: string | null; Log?: string } } } }
    const base = body.result?.response?.ResponseBase
    if (!base || base.Error) {
      const why = base?.Error?.value || base?.Log?.match(/panic: (.*)/)?.[1] || "query failed"
      throw new GnoError(`${expr}: ${why}`)
    }
    return unb64(base.Data ?? "")
  }

  private async getJSON<T>(url: string): Promise<T> {
    const res = await this.f(url)
    if (!res.ok) throw new GnoError(`${url}: ${res.status}`)
    return (await res.json()) as T
  }
}

/** The parts of window.adena this SDK uses. */
export type AdenaLike = {
  GetAccount(): Promise<{ data?: { address?: string } } | undefined>
  DoContract(tx: unknown, options?: unknown): Promise<{ status?: string; message?: string; data?: { Data?: string; data?: string } } | undefined>
}

type EsploraTx = {
  txid: string
  status: { confirmed: boolean; block_height?: number; block_hash?: string }
  vout: { scriptpubkey_address?: string; value: number }[]
}

type BlockResults = {
  result?: { results?: { deliver_tx?: { ResponseBase?: { Events?: { type?: string; pkg_path?: string; attrs?: { key: string; value: string }[] }[] } }[] } }
}

// ---- parsing what qeval prints ----------------------------------------------------------

/** ("..." string) → the string. */
export function parseString(printed: string): string {
  if (/^\(\s*string\)\s*$/.test(printed)) return "" // an empty string prints as "( string)"
  const m = printed.match(/^\("([\s\S]*)" string\)\s*$/)
  if (!m) throw new GnoError(`expected a string, got ${printed.slice(0, 80)}`)
  return JSON.parse(`"${m[1]}"`) as string
}

/** ("{...}" string) → the parsed JSON. */
export function parseJSONString<T>(printed: string): T {
  return JSON.parse(parseString(printed)) as T
}

/** (12 uint64) → 12. */
export function parseUint(printed: string): number {
  const m = printed.match(/\((\d+) u?int(?:64|32)?\)/)
  if (!m) throw new GnoError(`expected a number, got ${printed.slice(0, 80)}`)
  return Number(m[1])
}

/** (true bool) → true. */
export function parseBool(printed: string): boolean {
  const m = printed.match(/\((true|false) bool\)/)
  if (!m) throw new GnoError(`expected a bool, got ${printed.slice(0, 80)}`)
  return m[1] === "true"
}

function idFromResult(data: string): number | null {
  let text = data
  try {
    text = unb64(data)
  } catch {
    // already plain text
  }
  const m = text.match(/\((\d+) uint64\)/)
  return m ? Number(m[1]) : null
}

const HEX64 = /^[0-9a-f]{64}$/

function checkOpen(p: OpenParams) {
  if (!/^[a-zA-Z0-9]{14,90}$/.test(p.btcAddress)) throw new GnoError("btcAddress must be a Bitcoin address")
  if (!Number.isSafeInteger(p.sats) || p.sats < 1000) throw new GnoError("sats must be a whole number, at least 1,000")
  const c = p.confirmations ?? 1
  if (!Number.isInteger(c) || c < 1 || c > 6) throw new GnoError("confirmations must be 1 to 6")
  if ((p.memo ?? "").length > 140) throw new GnoError("memo must be at most 140 characters")
}

function int(n: number): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new GnoError(`not a valid id or count: ${n}`)
  return n
}

function b64(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

function unb64(s: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))
}
