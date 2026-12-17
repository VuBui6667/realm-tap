import { BitcoinIcon, BlocksIcon, BookOpenIcon, BotIcon, ChartLineIcon, ChevronDownIcon, CirclePlayIcon, CodeIcon, CopyIcon, ListIcon, LogOutIcon, MenuIcon, MessageSquareTextIcon, SparklesIcon, WalletIcon, WaypointsIcon } from "lucide-react"
import { useState } from "react"
import { useCopy } from "@/components/copy-button"
import { useDismiss } from "@/components/kit"
import { Mark } from "@/components/mark"
import { useActivity } from "@/hooks/use-activity"
import { useChain } from "@/hooks/use-chain"
import { usePageLink, usePaying } from "@/hooks/use-paying"
import { useBitcoin, useBitcoinOnMainnet } from "@/hooks/use-realms"
import { go, samePage, useRoute, type Route } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, switchNetwork, type NetworkId } from "@/lib/config"
import { blocksToTime, num, shortAddress } from "@/lib/format"
import { relayFresh } from "@/lib/relay"
import { cn } from "@/lib/utils"
import { SECTIONS } from "@/landing/where"

const NAV = [
  { page: "market", href: "#/", label: "Market", icon: ChartLineIcon },
  { page: "desk", href: "#/desk", label: "Agent desk", icon: BotIcon },
  { page: "gnomes", href: "#/gnomes", label: "Gnomes", icon: SparklesIcon },
  { page: "wall", href: "#/wall", label: "Wall", icon: MessageSquareTextIcon },
  { page: "relay", href: "#/relay", label: "Relay", icon: BlocksIcon },
  { page: "chains", href: "#/chains", label: "Chains", icon: WaypointsIcon },
  { page: "how", href: "#/how", label: "Learn", icon: BookOpenIcon },
  { page: "build", href: "#/build", label: "Build", icon: CodeIcon },
] as const

/** The pages a phone reaches through More. */
const MORE = [
  { page: "replay", href: "#/try", label: "Try it, no wallet", note: "Watch a real payment get proven", icon: CirclePlayIcon },
  { page: "desk", href: "#/desk", label: "Agent desk", note: "The program that keeps GNOT for sale", icon: BotIcon },
  { page: "relay", href: "#/relay", label: "Relay", note: "Can payments be checked right now?", icon: BlocksIcon },
  { page: "chains", href: "#/chains", label: "Chains", note: "Bitcoin today, and what comes next", icon: WaypointsIcon },
  { page: "how", href: "#/how", label: "Learn", note: "What you need, and what you trust", icon: BookOpenIcon },
  { page: "build", href: "#/build", label: "Build", note: "Take bitcoin in your own app", icon: CodeIcon },
] as const

/** The navigation entry a page belongs to. */
function section(page: Route["page"]) {
  if (page === "sell") return "market"
  if (page === "order") return "orders"
  if (page === "sponsored" || page === "pay") return "gnomes"
  if (page === "wallpost") return "wall"
  return page
}
/** The relay that proves what the visitor pays with, whichever page they are on; null until read. */
function usePayingRelay() {
  const { relay } = useChain()
  const bitcoin = useBitcoin()
  return usePaying().btc ? bitcoin.relay : relay
}
const here = (on: boolean) => (on ? ("page" as const) : undefined)

/** Leads to the landing page, like the logo there. The market has its own entry in the navigation. */
export function Logo() {
  return <a className="logo" href={`#${SECTIONS.top}`}><Mark />Realm Tap</a>
}

export function AppHeader({ page }: { page: Route["page"] }) {
  const { account, restoring, connecting, connect } = useWallet()
  const { due } = useActivity()
  const link = usePageLink()
  const [menu, setMenu] = useState<"network" | "wallet" | null>(null)
  const close = () => setMenu(null)
  useDismiss(menu !== null, close)
  const at = section(page)

  return (
    <header className="header">
      <div className="header-in">
        <Logo />
        <nav className="nav" aria-label="Main">
          {NAV.map(({ page, href, label, icon: Icon }) => <a key={page} href={href === "#/" || href === "#/gnomes" || href === "#/wall" ? link(href) : href} aria-current={here(at === page)}><Icon />{label}</a>)}
        </nav>
        <div className="header-end">
          <a className="btn ghost sm try" href="#/try" aria-label="Try it, no wallet" aria-current={here(at === "replay")}><CirclePlayIcon /><span>Try it{!account && !restoring && ", no wallet"}</span></a>
          <span className="menu-wrap">
            <NetworkButton open={menu === "network"} onClick={() => setMenu(menu === "network" ? null : "network")} />
            {menu === "network" && <NetworkMenu close={close} />}
          </span>
          {account ? (
            <>
              <a className="btn line sm my-orders" href="#/orders" aria-current={here(at === "orders")}><ListIcon />My orders{due > 0 && <span className="count" aria-label={`${due} waiting for you`}>{due}</span>}</a>
              <button type="button" className="btn line sm mono wallet" aria-label={`Wallet ${shortAddress(account)}`} aria-expanded={menu === "wallet"} title={account} onClick={() => setMenu(menu === "wallet" ? null : "wallet")}>
                <WalletIcon />{shortAddress(account)}
              </button>
            </>
          ) : restoring ? (
            <i className="skeleton" style={{ width: 118, height: 32 }} role="status" aria-label="Reconnecting your wallet" />
          ) : (
            // A page whose own main action is to connect or to pay keeps this one quiet.
            <button type="button" className={cn("btn sm", (page === "order" || page === "orders") && "line")} disabled={connecting} onClick={connect}>
              {connecting && <span className="spinner" />}{connecting ? "Connecting…" : "Connect wallet"}
            </button>
          )}
          {menu && <button type="button" className="menu-shade" aria-label="Close the menu" onClick={close} />}
          {menu === "wallet" && account && <WalletMenu account={account} close={close} />}
        </div>
      </div>
    </header>
  )
}

function NetworkButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  const relay = usePayingRelay()
  const { btc } = usePaying()
  return (
    <button type="button" className="btn line sm" aria-label={`Network: ${btc ? "Mainnet, paying in BTC" : CONFIG.networkLabel}`} aria-expanded={open} onClick={onClick}>
      <span className={cn("dot", !relay ? "idle" : !relayFresh(relay.time) && "warm")} />{btc ? "BTC" : CONFIG.networkLabel} <ChevronDownIcon />
    </button>
  )
}

/** The two networks. Both take testnet bitcoin, which is what a visitor starts with; BTC has its own line below them. */
const CHOICES: { id: NetworkId; label: string; note: string }[] = [
  { id: "mainnet", label: "Mainnet", note: "GNOT has value. You pay in testnet bitcoin, which is free." },
  { id: "onyx", label: "Testnet", note: "Practice for free. Neither GNOT nor bitcoin has value here." },
]

function NetworkMenu({ close }: { close: () => void }) {
  const relay = usePayingRelay()
  const { btc: now, choose } = usePaying()
  const route = useRoute()
  const { state: bitcoin, swap } = useBitcoinOnMainnet()
  const pick = (network: NetworkId, btc = false) => {
    close()
    if (btc === now && (btc || network === CONFIG.network)) return
    choose(btc)
    const path = samePage(route, btc)
    if (network !== CONFIG.network) switchNetwork(network, path)
    else if (path) go(path)
  }
  return (
    <div className="menu" role="group" aria-label="Network">
      <p className="quiet small">Network</p>
      {CHOICES.map((n) => (
        <button key={n.id} type="button" aria-pressed={!now && n.id === CONFIG.network} onClick={() => pick(n.id)}>
          <span className="radio" /><span><b>{n.label}</b><span className="quiet small">{n.note}</span></span>
        </button>
      ))}
      {bitcoin === "open" && (
        <button type="button" className="menu-btc" aria-current={now || undefined} onClick={() => pick("mainnet", true)}>
          <BitcoinIcon /><span><b>Pay with bitcoin (BTC){now && <span className="tag">You’re here</span>}</b><span className="quiet small">{swap === "open" ? "On mainnet, for GNOT, gnomes and the wall." : "On mainnet, for gnomes and the wall."}</span></span>
        </button>
      )}
      <a href="#/relay" onClick={close}>
        <BlocksIcon /><span><b>Relay status</b><span className="quiet small">{!relay ? "Not read yet" : relayFresh(relay.time) ? "In step with Bitcoin" : "Behind Bitcoin, payments are paused"}</span></span>
      </a>
    </div>
  )
}

function WalletMenu({ account, close }: { account: string; close: () => void }) {
  const { disconnect } = useWallet()
  const [copied, copy] = useCopy()
  return (
    <div className="menu" role="group" aria-label="Wallet">
      <p className="quiet small">Adena on {CONFIG.networkLabel}</p>
      <button type="button" onClick={() => copy(account)}><CopyIcon /><span><b>{copied ? "Copied" : "Copy address"}</b><span className="quiet small mono">{shortAddress(account)}</span></span></button>
      <a href="#/orders" onClick={close}><ListIcon /><span><b>My orders</b></span></a>
      <button type="button" onClick={() => { close(); disconnect() }}><LogOutIcon /><span><b>Disconnect</b></span></button>
    </div>
  )
}

/** Under the header while an order waits for its payment, on every page but the ones that already say so. */
export function DueStrip({ page }: { page: Route["page"] }) {
  const { buying } = useActivity()
  const next = buying?.filter((s) => s.stage === "pay").sort((a, b) => a.order.reservation!.blocks_left - b.order.reservation!.blocks_left)[0]
  if (!next || page === "orders" || page === "order") return null
  const r = next.order.reservation!
  return (
    <div className="due">
      <div>
        <span className="dot warm" />
        <span><b>Order {next.order.id} is waiting for your {num(r.sats)} sats{next.realms.real && " of BTC"}.</b> <span className="warn nowrap">About {blocksToTime(r.blocks_left)} left</span></span>
        <a className="btn sm" href={`#${next.realms.base}/order/${next.order.id}`}>Pay now</a>
      </div>
    </div>
  )
}

/** Phone navigation, pinned to the bottom of the screen. */
export function TabBar({ page }: { page: Route["page"] }) {
  const { due } = useActivity()
  const link = usePageLink()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  useDismiss(open, close)
  const at = section(page)
  const tab = (p: string) => here(!open && at === p)
  return (
    <>
      {open && (
        <>
          <button type="button" className="more-shade" aria-label="Close the menu" onClick={close} />
          <nav className="more" aria-label="More">
            {MORE.map(({ page, href, label, note, icon: Icon }) => (
              <a key={page} href={href} aria-current={here(at === page)} onClick={close}><Icon /><span><b>{label}</b><span className="quiet small">{note}</span></span></a>
            ))}
          </nav>
        </>
      )}
      <nav className="tabbar" aria-label="Main, phone">
        <a href={link("#/")} aria-current={tab("market")} onClick={close}><ChartLineIcon />Market</a>
        <a href={link("#/gnomes")} aria-current={tab("gnomes")} onClick={close}><SparklesIcon />Gnomes</a>
        <a href={link("#/wall")} aria-current={tab("wall")} onClick={close}><MessageSquareTextIcon />Wall</a>
        <a href="#/orders" aria-current={tab("orders")} onClick={close}><ListIcon />My orders{due > 0 && <span className="count" aria-label={`${due} waiting for you`}>{due}</span>}</a>
        <button type="button" aria-expanded={open} aria-current={here(open || MORE.some((m) => m.page === at))} onClick={() => setOpen(!open)}><MenuIcon />More</button>
      </nav>
    </>
  )
}
