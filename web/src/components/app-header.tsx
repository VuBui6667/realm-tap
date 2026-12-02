import { BookOpenIcon, BlocksIcon, ChartLineIcon, CodeIcon, ListIcon, MessageSquareTextIcon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Dot } from "@/components/status-badge"
import { Mark } from "@/components/mark"
import { useChain } from "@/hooks/use-chain"
import type { Route } from "@/hooks/use-route"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, networkLabel } from "@/lib/config"
import { shortAddress } from "@/lib/format"
import { cn } from "@/lib/utils"

const NAV = [
  { page: "market", href: "#/", label: "Market", icon: ChartLineIcon },
  { page: "orders", href: "#/orders", label: "My orders", icon: ListIcon },
  { page: "wall", href: "#/wall", label: "Wall", icon: MessageSquareTextIcon },
  { page: "gnomes", href: "#/gnomes", label: "Gnomes", icon: SparklesIcon },
  { page: "relay", href: "#/relay", label: "Relay", icon: BlocksIcon },
  { page: "how", href: "#/how", label: "How it works", icon: BookOpenIcon },
  { page: "build", href: "#/build", label: "Build with it", icon: CodeIcon },
] as const

/** Current page for navigation; an order page belongs to My orders. */
const section = (route: Route) => (route.page === "order" ? "orders" : route.page)

/** The relay is healthy when its newest header is under three hours old (the swap refuses reservations beyond that). */
export function relayFresh(time?: number) {
  return time !== undefined && Date.now() / 1000 - time < 3 * 3600
}

export function AppHeader({ route }: { route: Route }) {
  const { relay } = useChain()
  const { account, connect } = useWallet()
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
          <ButtonLink href="#/relay" variant="outline" size="sm" className="hidden sm:inline-flex" title={`Gno.land ${CONFIG.chainId}`}>
            <Dot className={fresh ? "bg-good" : "bg-brand"} />
            Onyx · {networkLabel(relay?.network)}
          </ButtonLink>
          {account ? (
            <Button variant="outline" size="sm" className="font-mono text-xs" title={account}>
              {shortAddress(account)}
            </Button>
          ) : (
            <Button size="sm" onClick={connect}>
              Connect wallet
            </Button>
          )}
        </div>
      </div>
    </header>
  )
}

/** Phone and tablet navigation, pinned to the bottom of the screen below lg. */
export function TabBar({ route }: { route: Route }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-card/95 px-2 pt-1.5 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur lg:hidden"
    >
      {NAV.filter((item) => item.page !== "gnomes").map((item) => {
        const current = section(route) === item.page
        const Icon = item.icon
        return (
          <a
            key={item.page}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md text-[11px]",
              current ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
            {item.label === "How it works" ? "Learn" : item.label === "My orders" ? "Orders" : item.label === "Build with it" ? "Build" : item.label}
          </a>
        )
      })}
    </nav>
  )
}
