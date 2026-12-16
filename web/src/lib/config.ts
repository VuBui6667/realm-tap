// Where the app reads from. The visitor picks the network, Gno.land mainnet by default or the Onyx
// testnet, with the switch in the header; the choice is kept in this browser.
// In development every value can also be overridden with a URL parameter, e.g.
// ?rpc=http://127.0.0.1:26657&chain=dev&ns=g1... The published site ignores them: a link to the real
// site must not be able to point it at another realm, chain or RPC (and so show another Bitcoin
// address to pay, or send a wallet call elsewhere). It can only choose between the two networks below.
const params = import.meta.env.DEV ? new URLSearchParams(window.location.search) : new URLSearchParams()
const NS = params.get("ns") ?? "g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma"

/** The Gno.land networks Realm Tap is deployed on. Only these two can be picked (see NETWORK_KEY). */
export const NETWORKS = {
  mainnet: {
    id: "mainnet",
    label: "Mainnet",
    chainName: "Gno.land",
    rpc: "https://rpc.gno.land:443",
    indexer: "https://indexer.gno.land/graphql/query",
    chainId: "gnoland-1",
    gnoweb: "https://gno.land",
    /** A relay that follows Bitcoin mainnet; none on Gno.land mainnet yet. */
    mainnetRelay: null as string | null,
    /**
     * Bitcoin blocks after which a reservation can be ended even though it was paid: the relay here
     * keeps few blocks, and the swap gives up on a reservation once the block it started at is gone.
     */
    reservationBlocks: 24 as number | null,
  },
  onyx: {
    id: "onyx",
    label: "Testnet",
    chainName: "Gno.land Onyx",
    rpc: "https://rpc.onyx.testnets.gno.land:443",
    indexer: "https://indexer.onyx.testnets.gno.land/graphql/query",
    chainId: "onyx-1",
    gnoweb: "https://onyx.testnets.gno.land",
    mainnetRelay: `gno.land/r/${NS}/btcrelay/v2` as string | null,
    /** The testnet relay keeps blocks for a day or more, longer than confirmations take. */
    reservationBlocks: null as number | null,
  },
} as const
export type NetworkId = keyof typeof NETWORKS

/**
 * Which network to read, first match wins:
 * 1. ?network=onyx|mainnet in the link (checkout links from the SDK carry it; invoice ids differ per chain);
 * 2. mainnet for a link to a page for real bitcoin (#/bitcoin/…), which only it takes;
 * 3. the gnoweb the visitor came from: the realms' own pages link here without saying which chain;
 * 4. the visitor's last choice, kept in this browser;
 * 5. mainnet.
 * Every source can only pick one of the two networks above.
 */
const NETWORK_KEY = "realmtap.network"
const asNetwork = (v: string | null | undefined): NetworkId | null => (v === "onyx" || v === "mainnet" ? v : null)
function fromReferrer(): NetworkId | null {
  try {
    const host = new URL(document.referrer).host
    if (host === new URL(NETWORKS.onyx.gnoweb).host) return "onyx"
    if (host === new URL(NETWORKS.mainnet.gnoweb).host) return "mainnet"
  } catch {
    // no referrer
  }
  return null
}
function chosenNetwork(): NetworkId {
  return (
    asNetwork(new URLSearchParams(window.location.search).get("network")) ??
    (/^#\/?bitcoin(\/|$)/.test(window.location.hash) ? "mainnet" : null) ??
    fromReferrer() ??
    asNetwork(window.localStorage.getItem(NETWORK_KEY)) ??
    "mainnet"
  )
}

/** Switch network and reload, so every reader and the wallet start again on the new chain. `path` opens another page there. */
export function switchNetwork(id: NetworkId, path?: string) {
  window.localStorage.setItem(NETWORK_KEY, id)
  // Put the choice in the address too: it outranks the referrer, and a changed query always reloads.
  const url = new URL(window.location.href)
  url.searchParams.set("network", id)
  if (path) url.hash = path
  window.location.replace(url.href)
}

const NET = NETWORKS[chosenNetwork()]

export const CONFIG = {
  network: NET.id as NetworkId,
  networkLabel: NET.label,
  /** The network in a sentence: "Gno.land mainnet" or "the Onyx testnet". */
  place: NET.id === "mainnet" ? "Gno.land mainnet" : "the Onyx testnet",
  namespace: NS,
  rpc: params.get("rpc") ?? NET.rpc,
  /** Gno.land's transaction indexer, for history; null when the RPC is overridden, as it would be another chain's. */
  indexer: params.get("rpc") ? null : NET.indexer,
  chainId: params.get("chain") ?? NET.chainId,
  chainName: params.get("chainName") ?? NET.chainName,
  gnoweb: params.get("gnoweb") ?? NET.gnoweb,
  // Same paths on both networks.
  swap: params.get("swap") ?? `gno.land/r/${NS}/testnet4/btcswap/v6`,
  relay: params.get("relay") ?? `gno.land/r/${NS}/testnet4/btcrelay/v2`,
  mainnetRelay: params.get("mainnetRelay") ?? NET.mainnetRelay,
  wall: params.get("wall") ?? `gno.land/r/${NS}/testnet4/btcwall/v4`,
  home: params.get("home") ?? `gno.land/r/${NS}/realmtap/v6`,
  btcpay: params.get("btcpay") ?? `gno.land/r/${NS}/testnet4/btcpay/v4`,
  btcnames: params.get("btcnames") ?? `gno.land/r/${NS}/testnet4/btcnames/v4`,
  gnomes: params.get("gnomes") ?? `gno.land/r/${NS}/testnet4/btcgnomes/v4`,
  // Pays the test sats for a gnome so anyone can watch a real payment get proven (sponsor/).
  // Its sponsor accounts live on Onyx, so it only serves that network.
  sponsor: NET.id === "onyx" ? "https://realm-tap-sponsor.vubui6667.workers.dev" : null,
  reservationBlocks: NET.reservationBlocks,
  refreshMs: 30_000,
}

/** The relay that follows Bitcoin Cash. It runs on the testnet only, whichever network is picked. */
export const BCH_RELAY = {
  path: `gno.land/r/${NS}/bchrelay`,
  rpc: params.get("bchRpc") ?? NETWORKS.onyx.rpc,
  page: `${NETWORKS.onyx.gnoweb}/r/${NS}/bchrelay`,
}

/**
 * One set of realms that take bitcoin. The same pages serve both sets: the one paid in free testnet4
 * coins, and the one paid in real bitcoin, whose pages live under #/bitcoin/.
 */
export type Realms = {
  real: boolean
  /** What its pages' hash routes start with. */
  base: "" | "/bitcoin"
  network: "bitcoin-testnet4" | "bitcoin-mainnet"
  relay: string
  btcpay: string
  wall: string
  gnomes: string
  swap: string
  /** Bitcoin blocks after which a paid reservation can still be ended early (NETWORKS); null where it can't. */
  reservationBlocks: number | null
}
export const TEST_REALMS: Realms = {
  real: false, base: "", network: "bitcoin-testnet4",
  relay: CONFIG.relay, btcpay: CONFIG.btcpay, wall: CONFIG.wall, gnomes: CONFIG.gnomes,
  swap: CONFIG.swap, reservationBlocks: CONFIG.reservationBlocks,
}
const REAL_NS = params.get("bitcoin") ?? `gno.land/r/${NS}/bitcoin`
/** The realms on Gno.land mainnet that take real bitcoin. Whether they are there yet is asked of the chain (use-realms). */
export const MAINNET_BITCOIN_REALMS: Realms = {
  real: true, base: "/bitcoin", network: "bitcoin-mainnet",
  relay: `${REAL_NS}/btcrelay`, btcpay: `${REAL_NS}/btcpay`, wall: `${REAL_NS}/btcwall`, gnomes: `${REAL_NS}/btcgnomes`,
  // This relay keeps 72 blocks, more than a reservation can last (rules in btcswap).
  swap: `${REAL_NS}/btcswap`, reservationBlocks: null,
}
/** The same, when the picked network is the one that has them. */
export const BITCOIN_REALMS = NET.id === "mainnet" ? MAINNET_BITCOIN_REALMS : null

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
/** Where test coins come from. Real GNOT has no faucet. */
export const GNOT_FAUCET = NET.id === "onyx" ? "https://faucet.gno.land" : null
export const SATS_FAUCET = "https://mempool.space/testnet4/faucet"
export const ADENA = "https://adena.app"
export const REPO = "https://github.com/VuBui6667/realm-tap"
/** gnoweb page of a realm path such as gno.land/r/g1.../testnet4/btcswap/v3 */
export const gnowebUrl = (pkgPath: string) => `${CONFIG.gnoweb}/${pkgPath.replace(/^gno\.land\//, "")}`
/** GnoScan page of a Gno.land transaction, by its base64 hash. */
export const gnoTxUrl = (hash: string) =>
  `https://gnoscan.io/transactions/details?txhash=${encodeURIComponent(hash)}&chainId=${CONFIG.chainId}`
/** Unit for bitcoin amounts: testnet4 coins are tBTC, so nobody reads them as real money. */
export const btcUnit = (network?: string) => (network === "bitcoin-mainnet" ? "BTC" : "tBTC")
export const networkLabel = (network?: string) =>
  network === "bitcoin-mainnet" ? "mainnet" : network === "bitcoin-testnet4" ? "testnet4" : network ?? "…"
