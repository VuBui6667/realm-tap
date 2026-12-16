export type SwapConfig = {
  network: string
  relay_tip: number
  relay_tip_time: number
  min_confirmations: number
  pay_window: number
  claim_grace: number
  min_order_ugnot: number
  max_order_ugnot: number
  min_price_sats: number
  /** Absent on realms deployed before real bitcoin, like the two below. */
  max_price_sats?: number
  min_deposit_ugnot: number
  deposit_bps: number
  reserved_ugnot: number
  max_reserved_ugnot: number
  /** GNOT in all orders together, and the most the realm takes. */
  locked_ugnot?: number
  max_locked_ugnot?: number
}

export type RelayStatus = {
  network: string
  tip: number
  hash: string
  time: number
  lowest: number
  checkpoint: number
}

export type Reservation = {
  buyer: string
  deposit_ugnot: number
  sats: number
  after: number
  /** Estimated last block for the payment: relay tip + blocks_left. Moves out as minimum-difficulty blocks arrive. */
  deadline: number
  /** Window size in blocks of work (pay window plus the relay's lag at reservation time). */
  window: number
  /** Blocks of work mined since the reservation (capped at window + confirmations + grace). */
  used: number
  blocks_left: number
  /** Window, confirmations and grace are over: anyone may expire the reservation. */
  expirable: boolean
}

export type OrderStatus = "open" | "reserved" | "filled" | "cancelled"

export type Order = {
  id: number
  seller: string
  ugnot: number
  price_sats: number
  btc_address: string
  status: OrderStatus
  reservations: number
  deposit_ugnot: number
  filled_tx: string
  reservation: Reservation | null
}

/** A Bitcoin block as mempool.space reports it. */
export type BtcBlock = {
  id: string
  height: number
  timestamp: number
  difficulty: number
}

export type WallConfig = {
  network: string
  address: string
  open: boolean
  relay_tip: number
  min_sats: number
  max_sats: number
  pay_window: number
  claim_grace: number
  confirmations: number
  max_message: number
  posts: number
  paid: number
}

export type WallPost = {
  id: number
  author: string
  message: string
  sats: number
  after: number
  /** Estimated last block for the payment (relay tip + blocks_left). */
  deadline: number
  blocks_left: number
  status: "pending" | "paid" | "expired"
  paid_tx: string
  height: number
}

export type Invoice = {
  id: number
  merchant: string
  merchant_pkg: string
  address: string
  asked_sats: number
  sats: number
  memo: string
  confirmations: number
  after: number
  /** Estimated last block for the payment (relay tip + blocks_left). */
  deadline: number
  blocks_left: number
  status: "open" | "paid" | "expired"
  paid_tx: string
  paid_height: number
}

/** A payment to an order's address that matches its reservation. */
export type Payment = {
  txid: string
  height: number | null
  hash?: string
  confirmations?: number
}

/** A Sats Gnome: a GRC-721 token paid for in bitcoin; its art comes from the paying transaction. */
export type Gnome = {
  id: string
  owner: string
  invoice: number
  paid_tx: string
  svg: string
}

export type GnomesConfig = {
  name: string
  symbol: string
  pay_to: string
  price_sats: number
  max_supply: number
  minted: number
  waiting: number
}
