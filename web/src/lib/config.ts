// Where the app reads from. In development every value can be overridden with a URL parameter,
// e.g. ?rpc=http://127.0.0.1:26657&chain=dev&ns=g1... The published site ignores them: a link to
// the real site must not be able to point it at another realm, chain or RPC (and so show another
// Bitcoin address to pay, or send a wallet call elsewhere).
const params = import.meta.env.DEV ? new URLSearchParams(window.location.search) : new URLSearchParams()
const NS = params.get("ns") ?? "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma"

export const CONFIG = {
  namespace: NS,
  rpc: params.get("rpc") ?? "https://rpc.onyx.testnets.gno.land:443",
  chainId: params.get("chain") ?? "onyx-1",
  chainName: params.get("chainName") ?? "Gno.land Onyx",
  gnoweb: params.get("gnoweb") ?? "https://onyx.testnets.gno.land",
  swap: params.get("swap") ?? `gno.land/r/${NS}/testnet4/btcswap/v6`,
  relay: params.get("relay") ?? `gno.land/r/${NS}/testnet4/btcrelay/v2`,
  mainnetRelay: params.get("mainnetRelay") ?? `gno.land/r/${NS}/btcrelay/v2`,
  wall: params.get("wall") ?? `gno.land/r/${NS}/testnet4/btcwall/v4`,
  home: params.get("home") ?? `gno.land/r/${NS}/realmtap/v6`,
  btcpay: params.get("btcpay") ?? `gno.land/r/${NS}/testnet4/btcpay/v4`,
  btcnames: params.get("btcnames") ?? `gno.land/r/${NS}/testnet4/btcnames/v4`,
  gnomes: params.get("gnomes") ?? `gno.land/r/${NS}/testnet4/btcgnomes/v4`,
  // Pays the test sats for a gnome so anyone can watch a real payment get proven (sponsor/).
  sponsor: "https://realm-tap-sponsor.vubui6667.workers.dev",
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
