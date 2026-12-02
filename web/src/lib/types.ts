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
  min_deposit_ugnot: number
  deposit_bps: number
  reserved_ugnot: number
  max_reserved_ugnot: number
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
  deadline: number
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

/** A payment to an order's address that matches its reservation. */
export type Payment = {
  txid: string
  height: number | null
  hash?: string
  confirmations?: number
}
