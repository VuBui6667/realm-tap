import { useEffect, type ReactNode } from "react"
import { AppHeader, DueStrip, Logo, TabBar } from "@/components/app-header"
import { Ext } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { useNetworkHealth, type NetworkHealth } from "@/hooks/use-network-health"
import { useBitcoin, useRealms } from "@/hooks/use-realms"
import type { Route } from "@/hooks/use-route"
import { CONFIG, REPO, gnowebUrl, switchNetwork, type Realms } from "@/lib/config"
import { ago } from "@/lib/format"
import { cn } from "@/lib/utils"
import { SECTIONS } from "@/landing/where"

const TITLES: Record<Route["page"], string> = {
  market: "Buy GNOT with bitcoin",
  sell: "Sell GNOT",
  order: "Order",
  orders: "My orders",
  desk: "Agent desk",
  relay: "Relay",
  chains: "More chains",
  how: "Before you pay",
  wall: "Bitcoin wall",
  wallpost: "Pay to post",
  pay: "Pay in bitcoin",
  build: "Take bitcoin in your app",
  gnomes: "Sats Gnomes",
  sponsored: "Your gnome",
  replay: "Watch a payment get proven",
  notfound: "Not found",
}

/** The realm a page reads, named in the footer. */
function footerRealm(page: Route["page"], realms: Realms) {
  switch (page) {
    case "wall":
    case "wallpost": return realms.wall
    case "gnomes":
    case "sponsored": return realms.gnomes
    case "relay":
    case "replay": return CONFIG.relay
    case "pay":
    case "build": return realms.btcpay
    default: return realms.swap
  }
}

const OTHER = CONFIG.network === "mainnet" ? ({ id: "onyx", label: "testnet" } as const) : ({ id: "mainnet", label: "mainnet" } as const)
const HERE = CONFIG.network === "mainnet" ? "Gno.land mainnet" : "The Gno.land testnet"

/** What the visitor should know when the chosen network can't serve the app. */
function healthMessage(health: NetworkHealth): { down: boolean; text: string } | null {
  switch (health.state) {
    case "down":
      return { down: true, text: `${HERE} isn’t answering, so nothing live can load. This page tries again every 30 seconds.` }
    case "halted":
      return { down: true, text: `${HERE} has made no block since ${ago(health.lastBlock)}. You see what it last said, and nothing new goes through until it moves again.` }
    case "pending":
      return { down: false, text: `Realm Tap is waiting for Gno.land to approve it on ${CONFIG.place}. Until then, use the testnet.` }
    case "missing":
      return { down: true, text: `Realm Tap isn’t on ${CONFIG.chainId}.` }
    default:
      return null
  }
}

function StatusBanner() {
  const { error, updatedAt, refresh } = useChain()
  const { health, check } = useNetworkHealth()
  // Before anything was read, the pages themselves say that it can't be.
  const message = healthMessage(health) ?? (error && updatedAt ? { down: true, text: `${HERE} stopped answering. You see what it last said.` } : null)
  if (!message) return null
  return (
    <div className={cn("due alert", message.down && "down")} role={message.down ? "alert" : "status"}>
      <div>
        <span>{message.text}</span>
        <span className="row" style={{ marginLeft: "auto" }}>
          {message.down && <button type="button" className="btn line sm" onClick={() => { check(); refresh() }}>Try again</button>}
          <button type="button" className="btn line sm" onClick={() => switchNetwork(OTHER.id)}>Use {OTHER.label}</button>
        </span>
      </div>
    </div>
  )
}

export function Title({ children }: { children: string }) {
  useEffect(() => {
    document.title = `${children} - Realm Tap`
  }, [children])
  return null
}

/** Everything around a page: header, what waits for the visitor, footer and phone tabs. `menu` marks another page in the menus. */
export function Chrome({ page, menu = page, children }: { page: Route["page"]; menu?: Route["page"]; children: ReactNode }) {
  const realms = useRealms()
  const { state: bitcoin } = useBitcoin()
  const realm = footerRealm(page, realms)
  const coins = realms.real ? "This page takes BTC, and a payment can’t be undone."
    : bitcoin === "open" ? "Unless it says BTC, payments use testnet bitcoin (testnet4), which has no value."
    : "Payments use testnet bitcoin (testnet4), which has no value."
  return (
    <>
      <Title>{TITLES[page]}</Title>
      <AppHeader page={menu} />
      <StatusBanner />
      <DueStrip page={page} />
      {children}
      <footer className="footer">
        <div>
          <span>Realm Tap on <Ext className="link" href={gnowebUrl(realm)}>gnoweb</Ext>: <span className="mono">{realm.split("/").slice(-2).join("/")}</span></span>
          <span>{coins}</span>
          <a className="link" href={`#${SECTIONS.top}`}>What is Realm Tap?</a>
          <Ext className="link" href={`${REPO}/blob/main/SECURITY.md`}>Security</Ext>
        </div>
      </footer>
      <TabBar page={menu} />
    </>
  )
}

/** A checkout has one way out and nothing else to click. */
export function CheckoutChrome({ page, cancel, children }: { page: Route["page"]; cancel: string; children: ReactNode }) {
  return (
    <>
      <Title>{TITLES[page]}</Title>
      <header className="header"><div className="header-in"><Logo /><div className="header-end"><a className="btn ghost sm" href={cancel}>Cancel</a></div></div></header>
      <StatusBanner />
      {children}
    </>
  )
}
