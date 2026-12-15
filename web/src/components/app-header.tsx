import { BookOpenIcon, BlocksIcon, BotIcon, ChevronDownIcon, ChartLineIcon, CodeIcon, CopyIcon, ListIcon, LogOutIcon, MessageSquareTextIcon, PlayCircleIcon, SparklesIcon } from "lucide-react"
import { copy } from "@/components/copy-button"
import { Button, buttonVariants } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ButtonLink } from "@/components/ui/button-link"
import { Dot } from "@/components/status-badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Mark } from "@/components/mark"
import { useChain } from "@/hooks/use-chain"
import { go, type Route } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, NETWORKS, networkLabel, switchNetwork, type NetworkId } from "@/lib/config"
import { shortAddress } from "@/lib/format"
import { cn } from "@/lib/utils"

const NAV = [
  { page: "market", href: "#/market", label: "Market", icon: ChartLineIcon },
  { page: "desk", href: "#/desk", label: "Agent desk", icon: BotIcon },
  { page: "orders", href: "#/orders", label: "Activity", icon: ListIcon },
  { page: "wall", href: "#/wall", label: "Wall", icon: MessageSquareTextIcon },
  { page: "gnomes", href: "#/gnomes", label: "Gnomes", icon: SparklesIcon },
  { page: "relay", href: "#/relay", label: "Relay", icon: BlocksIcon },
  { page: "how", href: "#/how", label: "Learn", icon: BookOpenIcon },
  { page: "build", href: "#/build", label: "Build", icon: CodeIcon },
] as const

/** Seven tabs are all a phone has room for: there the agent desk is reached from the market, whose book it stocks. */
const TABS = NAV.filter((item) => item.page !== "desk")

/** Current page for navigation; an order page belongs to My orders. */
const section = (route: Route) => (route.page === "order" ? "orders" : route.page)

/** The relay is healthy when its newest header is under three hours old (the swap refuses reservations beyond that). */
export function relayFresh(time?: number) {
  return time !== undefined && Date.now() / 1000 - time < 3 * 3600
}

export function AppHeader({ route }: { route: Route }) {
  const { relay } = useChain()
  const { account, restoring, connecting, connect, disconnect } = useWallet()
  const fresh = relayFresh(relay?.time)
  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-4 px-4 xl:gap-6 sm:px-6">
        <a href="#/" className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <Mark />
          <span className="text-[15px] font-semibold tracking-tight">Realm Tap</span>
        </a>
        <nav aria-label="Main" className="hidden gap-1 lg:flex">
          {NAV.map((item) => {
            const current = section(route) === item.page
            return (
              <ButtonLink
                key={item.page}
                href={item.href}
                size="sm"
                variant={current ? "secondary" : "ghost"}
                aria-current={current ? "page" : undefined}
                className={cn(!current && "text-muted-foreground")}
              >
                {item.label}
              </ButtonLink>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ButtonLink href="#/replay" variant={route.page === "replay" ? "secondary" : "ghost"} size="sm" className="hidden md:inline-flex lg:hidden xl:inline-flex" aria-current={route.page === "replay" ? "page" : undefined}>
            <PlayCircleIcon />Try it, no wallet
          </ButtonLink>
          <NetworkSwitch relayNetwork={relay?.network} dot={!relay ? "bg-muted-foreground/40" : fresh ? "bg-good" : "bg-brand"} />
          {account ? (
            <DropdownMenu>
              <DropdownMenuTrigger className={cn(buttonVariants({ variant: "outline", size: "sm" }), "font-mono text-xs")} title={account}>
                <Dot className="bg-good" />
                {shortAddress(account)}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuLabel className="font-mono text-xs font-normal break-all text-muted-foreground">{account}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => copy(account, "Address")}><CopyIcon />Copy address</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => go("/orders")}><ListIcon />My activity</DropdownMenuItem>
                <DropdownMenuItem onSelect={disconnect}><LogOutIcon />Disconnect</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : restoring ? (
            <Skeleton className="h-8 w-[118px]" aria-label="Reconnecting your wallet" />
          ) : (
            <Button size="sm" onClick={connect} loading={connecting}>
              {connecting ? "Connecting…" : "Connect wallet"}
            </Button>
          )}
        </div>
      </div>
    </header>
  )
}

/** Picks the Gno.land network: mainnet by default, or the Onyx testnet. The dot is the relay's health. */
function NetworkSwitch({ relayNetwork, dot }: { relayNetwork?: string; dot: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), CONFIG.network === "onyx" && "border-brand/50")}
        title={`Gno.land ${CONFIG.chainId}: switch network`}
        aria-label={`Network: ${CONFIG.networkLabel} (${CONFIG.chainId}). Switch network`}
      >
        <Dot className={dot} />
        {CONFIG.networkLabel}
        {relayNetwork && <span className="hidden text-muted-foreground sm:inline lg:hidden xl:inline">· {networkLabel(relayNetwork)}</span>}
        <ChevronDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Gno.land network</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={CONFIG.network} onValueChange={(id) => id !== CONFIG.network && switchNetwork(id as NetworkId)}>
          {Object.values(NETWORKS).map((n) => (
            <DropdownMenuRadioItem key={n.id} value={n.id} className="flex-col items-start gap-0">
              <span>{n.id === "mainnet" ? "Mainnet" : "Testnet (Onyx)"}</span>
              <span className="font-mono text-[11px] text-muted-foreground">{n.chainId}{n.id === "onyx" ? " · free test GNOT" : ""}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => go("/relay")}><BlocksIcon />Relay status</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Phone and tablet navigation, pinned to the bottom of the screen below lg. */
export function TabBar({ route }: { route: Route }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t bg-card/95 px-1 pt-1.5 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur lg:hidden"
    >
      {TABS.map((item) => {
        const current = section(route) === item.page || (route.page === "desk" && item.page === "market")
        const Icon = item.icon
        return (
          <a
            key={item.page}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md text-[11px] whitespace-nowrap",
              current ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
            {item.label}
          </a>
        )
      })}
    </nav>
  )
}
