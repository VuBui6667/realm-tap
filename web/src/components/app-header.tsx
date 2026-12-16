import { BlocksIcon, BookOpenIcon, BotIcon, ChartLineIcon, ChevronDownIcon, CirclePlayIcon, CodeIcon, CopyIcon, ListIcon, LogOutIcon, MenuIcon, MessageSquareTextIcon, SparklesIcon, WalletIcon, WaypointsIcon } from "lucide-react"
import { useState } from "react"
import { useCopy } from "@/components/copy-button"
import { useDismiss } from "@/components/kit"
import { Mark } from "@/components/mark"
import { useActivity } from "@/hooks/use-activity"
import { useBitcoin, useBitcoinOnMainnet, useRealms, useRelay } from "@/hooks/use-realms"
import { go, type Route } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, switchNetwork, type NetworkId } from "@/lib/config"
import { blocksToTime, num, shortAddress } from "@/lib/format"
import { relayFresh } from "@/lib/relay"
import { cn } from "@/lib/utils"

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
/** Where a link leads while the visitor pays in real bitcoin: to the same page for it, where there is one. */
function useKeepReal() {
  const { base } = useRealms()
  const { swap } = useBitcoin()
  return (href: string) => (href === "#/gnomes" || href === "#/wall" || (href === "#/" && swap === "open") ? href.replace("#", `#${base}`) : href)
}
const here = (on: boolean) => (on ? ("page" as const) : undefined)

export const Logo = () => <a className="logo" href="#/"><Mark />Realm Tap</a>

export function AppHeader({ page }: { page: Route["page"] }) {
  const { account, restoring, connecting, connect } = useWallet()
  const { due } = useActivity()
  const keepReal = useKeepReal()
  const [menu, setMenu] = useState<"network" | "wallet" | null>(null)
  const close = () => setMenu(null)
  useDismiss(menu !== null, close)
  const at = section(page)

  return (
    <header className="header">
      <div className="header-in">
        <Logo />
        <nav className="nav" aria-label="Main">
          {NAV.map(({ page, href, label, icon: Icon }) => <a key={page} href={keepReal(href)} aria-current={here(at === page)}><Icon />{label}</a>)}
        </nav>
        <div className="header-end">
          <a className="btn ghost sm try" href="#/try" aria-label="Try it, no wallet" aria-current={here(at === "replay")}><CirclePlayIcon /><span>Try it{!account && !restoring && ", no wallet"}</span></a>
          <span className="menu-wrap">
            <NetworkButton open={menu === "network"} onClick={() => setMenu(menu === "network" ? null : "network")} />
            {menu === "network" && <NetworkMenu at={at} close={close} />}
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
  const relay = useRelay()
  const { real } = useRealms()
  return (
    <button type="button" className="btn line sm" aria-label={`Network: ${real ? "Mainnet, real bitcoin" : CONFIG.networkLabel}`} aria-expanded={open} onClick={onClick}>
      <span className={cn("dot", !relay ? "idle" : !relayFresh(relay.time) && "warm")} />{real ? "Real BTC" : CONFIG.networkLabel} <ChevronDownIcon />
    </button>
  )
}

/** What a visitor can pick: which GNOT, and which bitcoin it is paid with. */
type Choice = NetworkId | "bitcoin"
const CHOICES: { id: Choice; label: string; note: string }[] = [
  { id: "onyx", label: "Testnet", note: "Free to try. GNOT and bitcoin are both test coins." },
  { id: "mainnet", label: "Mainnet, test bitcoin", note: "GNOT has value. You pay in free test bitcoin." },
  { id: "bitcoin", label: "Mainnet, real bitcoin", note: "GNOT and bitcoin both have value." },
]

function NetworkMenu({ at, close }: { at: string; close: () => void }) {
  const relay = useRelay()
  const { real } = useRealms()
  const { state: bitcoin, swap } = useBitcoinOnMainnet()
  const current: Choice = real ? "bitcoin" : CONFIG.network
  const pick = (id: Choice) => {
    close()
    if (id === current) return
    // Pages that take either bitcoin stay put; from any other, real bitcoin leads to the market once it is there.
    const page = at === "wall" ? "/wall" : at === "gnomes" || swap !== "open" ? "/gnomes" : "/"
    const network = id === "bitcoin" ? "mainnet" : id
    const path = id === "bitcoin" ? `/bitcoin${page}` : real ? page : undefined
    if (network !== CONFIG.network) switchNetwork(network, path)
    else if (path) go(path)
  }
  return (
    <div className="menu" role="group" aria-label="Network">
      <p className="quiet small">Network</p>
      {CHOICES.map((n) => {
        const shut = n.id === "bitcoin" && bitcoin !== "open"
        return (
          <button key={n.id} type="button" disabled={shut} aria-pressed={n.id === current} onClick={() => pick(n.id)}>
            <span className="radio" /><span><b>{n.label}{shut && bitcoin === "closed" && <span className="tag">Not open yet</span>}{n.id === "mainnet" && <span className="tag warm">Closing soon</span>}</b><span className="quiet small">{n.note}{n.id === "bitcoin" && bitcoin === "open" && swap !== "open" && " Gnomes and the wall only."}</span></span>
          </button>
        )
      })}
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
        <span><b>Order {next.order.id} is waiting for your {num(r.sats)} sats{next.realms.real && " of real bitcoin"}.</b> <span className="warn nowrap">About {blocksToTime(r.blocks_left)} left</span></span>
        <a className="btn sm" href={`#${next.realms.base}/order/${next.order.id}`}>Pay now</a>
      </div>
    </div>
  )
}

/** Phone navigation, pinned to the bottom of the screen. */
export function TabBar({ page }: { page: Route["page"] }) {
  const { due } = useActivity()
  const keepReal = useKeepReal()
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
        <a href={keepReal("#/")} aria-current={tab("market")} onClick={close}><ChartLineIcon />Market</a>
        <a href={keepReal("#/gnomes")} aria-current={tab("gnomes")} onClick={close}><SparklesIcon />Gnomes</a>
        <a href={keepReal("#/wall")} aria-current={tab("wall")} onClick={close}><MessageSquareTextIcon />Wall</a>
        <a href="#/orders" aria-current={tab("orders")} onClick={close}><ListIcon />My orders{due > 0 && <span className="count" aria-label={`${due} waiting for you`}>{due}</span>}</a>
        <button type="button" aria-expanded={open} aria-current={here(open || MORE.some((m) => m.page === at))} onClick={() => setOpen(!open)}><MenuIcon />More</button>
      </nav>
    </>
  )
}
