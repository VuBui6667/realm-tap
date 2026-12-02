import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AppHeader, TabBar } from "@/components/app-header"
import { ChainProvider, useChain } from "@/hooks/use-chain"
import { useRoute, type Route } from "@/hooks/use-route"
import { WalletProvider } from "@/hooks/use-wallet"
import { CONFIG, gnowebUrl } from "@/lib/config"
import { HowPage } from "@/pages/how"
import { GnomesPage } from "@/pages/gnomes"
import { IntegratePage } from "@/pages/integrate"
import { MarketPage } from "@/pages/market"
import { OrderPage } from "@/pages/order"
import { OrdersPage } from "@/pages/orders"
import { RelayPage } from "@/pages/relay"
import { PayPage } from "@/pages/pay"
import { WallPage } from "@/pages/wall"

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case "order":
      return <OrderPage id={route.id} />
    case "orders":
      return <OrdersPage />
    case "relay":
      return <RelayPage />
    case "wall":
      return <WallPage />
    case "pay":
      return <PayPage id={route.id} />
    case "gnomes":
      return <GnomesPage />
    case "build":
      return <IntegratePage section={route.section} />
    case "how":
      return <HowPage section={route.section} />
    default:
      return <MarketPage sell={route.sell} />
  }
}

function ErrorBanner() {
  const { error, refresh } = useChain()
  if (!error) return null
  return (
    <div role="alert" className="border-b bg-destructive/10 text-destructive">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[13px] sm:px-6">
        <span className="flex-1">{error}</span>
        <button type="button" onClick={refresh} className="font-medium underline underline-offset-4">Try again</button>
      </div>
    </div>
  )
}

function Shell() {
  const route = useRoute()
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader route={route} />
      <ErrorBanner />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-8 pb-28 sm:px-6 lg:pb-14">
        <Page route={route} />
      </main>
      <footer className="hidden border-t lg:block">
        <div className="mx-auto flex max-w-[1280px] flex-wrap gap-x-6 gap-y-2 px-6 py-4 text-xs text-muted-foreground">
          <a href={gnowebUrl(CONFIG.swap)} target="_blank" rel="noopener noreferrer" className="font-mono hover:text-foreground">
            {CONFIG.swap.replace(/g1[a-z0-9]{38}/, (a) => `${a.slice(0, 4)}…${a.slice(-4)}`)}
          </a>
          <a href={gnowebUrl(CONFIG.home)} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
            Realm Tap on gnoweb
          </a>
          <span className="ml-auto">Hackathon build, unaudited. Test networks only.</span>
        </div>
      </footer>
      <TabBar route={route} />
    </div>
  )
}

export default function App() {
  return (
    <ChainProvider>
      <WalletProvider>
        <TooltipProvider>
          <Shell />
          <Toaster position="top-center" />
        </TooltipProvider>
      </WalletProvider>
    </ChainProvider>
  )
}
