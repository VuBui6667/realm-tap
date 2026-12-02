// Where the app reads from. Every value can be overridden with a URL parameter,
// e.g. ?rpc=http://127.0.0.1:26657&chain=dev&ns=g1...
const params = new URLSearchParams(window.location.search)
const NS = params.get("ns") ?? "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma"

export const CONFIG = {
  namespace: NS,
  rpc: params.get("rpc") ?? "https://rpc.onyx.testnets.gno.land:443",
  chainId: params.get("chain") ?? "onyx-1",
  chainName: params.get("chainName") ?? "Gno.land Onyx",
  gnoweb: params.get("gnoweb") ?? "https://onyx.testnets.gno.land",
  swap: params.get("swap") ?? `gno.land/r/${NS}/testnet4/btcswap/v5`,
  relay: params.get("relay") ?? `gno.land/r/${NS}/testnet4/btcrelay/v2`,
  mainnetRelay: params.get("mainnetRelay") ?? `gno.land/r/${NS}/btcrelay/v2`,
  wall: params.get("wall") ?? `gno.land/r/${NS}/testnet4/btcwall/v3`,
  home: params.get("home") ?? `gno.land/r/${NS}/realmtap/v3`,
  btcpay: params.get("btcpay") ?? `gno.land/r/${NS}/testnet4/btcpay/v3`,
  btcnames: params.get("btcnames") ?? `gno.land/r/${NS}/testnet4/btcnames/v3`,
  refreshMs: 30_000,
}

const ESPLORA: Record<string, string> = {
  "bitcoin-testnet4": "https://mempool.space/testnet4/api",
  "bitcoin-mainnet": "https://mempool.space/api",
}
const EXPLORER: Record<string, string> = {
  "bitcoin-testnet4": "https://mempool.space/testnet4",
  "bitcoin-mainnet": "https://mempool.space",
}

export const esploraFor = (network?: string) => ESPLORA[network ?? ""] ?? ESPLORA["bitcoin-testnet4"]
export const explorerFor = (network?: string) => EXPLORER[network ?? ""] ?? EXPLORER["bitcoin-testnet4"]
/** gnoweb page of a realm path such as gno.land/r/g1.../testnet4/btcswap/v3 */
export const gnowebUrl = (pkgPath: string) => `${CONFIG.gnoweb}/${pkgPath.replace(/^gno\.land\//, "")}`
export const networkLabel = (network?: string) =>
  network === "bitcoin-mainnet" ? "mainnet" : network === "bitcoin-testnet4" ? "testnet4" : network ?? "…"
