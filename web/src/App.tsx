import { Toaster } from "@/components/ui/sonner"
import { Chrome } from "@/components/chrome"
import { ConnectDialog } from "@/components/connect-dialog"
import { RealBitcoinGate } from "@/components/which-bitcoin"
import { ActivityProvider } from "@/hooks/use-activity"
import { ChainProvider } from "@/hooks/use-chain"
import { BitcoinProvider, RealmsProvider } from "@/hooks/use-realms"
import { PayingProvider, usePageLink } from "@/hooks/use-paying"
import { useRoute, type Route } from "@/hooks/use-route"
import { WalletProvider } from "@/hooks/use-wallet"
import { BuildPage } from "@/pages/build"
import { ChainsPage } from "@/pages/chains"
import { DeskPage } from "@/pages/desk"
import { GnomesPage } from "@/pages/gnomes"
import { LearnPage } from "@/pages/learn"
import { MarketPage } from "@/pages/market"
import { OrderPage } from "@/pages/order"
import { OrdersPage } from "@/pages/orders"
import { PayPage } from "@/pages/pay"
import { RelayPage } from "@/pages/relay"
import { ReplayPage } from "@/pages/replay"
import { SellPage } from "@/pages/sell"
import { SponsoredPage } from "@/pages/sponsored"
import { WallPage } from "@/pages/wall"
import { WallPostPage } from "@/pages/wall-post"

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case "market": return <MarketPage />
    case "sell": return <SellPage />
    case "order": return <OrderPage key={route.id} id={route.id} watch={route.watch} />
    case "orders": return <OrdersPage listed={route.listed} />
    case "desk": return <DeskPage />
    case "relay": return <RelayPage />
    case "chains": return <ChainsPage />
    case "wall": return <WallPage />
    case "gnomes": return <GnomesPage />
    case "sponsored": return <SponsoredPage key={route.id} id={route.id} />
    case "replay": return <ReplayPage />
    case "build": return <BuildPage section={route.section} />
    case "how": return <LearnPage section={route.section} />
    case "notfound": return <NotFound path={route.path} />
    default: return null
  }
}

function NotFound({ path }: { path: string }) {
  const link = usePageLink()
  return (
    <main>
      <div className="page-head"><div><h1>There is no page here</h1><p className="quiet">Nothing lives at <span className="mono" style={{ overflowWrap: "anywhere" }}>#/{path}</span>. Check the link you were given.</p></div></div>
      <div className="row"><a className="btn" href={link("#/")}>Go to the market</a><a className="btn line" href={link("#/gnomes")}>See the gnomes</a></div>
    </main>
  )
}

function Shell() {
  const route = useRoute()
  const real = "real" in route && !!route.real
  // Checkouts bring their own frame: which one depends on how far the payment is.
  const page = route.page === "pay" ? <PayPage key={route.id} id={route.id} />
    : route.page === "wallpost" ? <WallPostPage key={route.id} id={route.id} />
    // Somebody else's order was opened from the market.
    : <Chrome page={route.page} menu={route.page === "order" && route.watch ? "market" : route.page}><Page route={route} /></Chrome>
  return (
    <div className="app">
      <PayingProvider route={route}>
        {/* The key drops what was read from one set of realms before showing the other. */}
        <RealmsProvider key={real ? "real" : "test"} real={real}>
          {real ? <RealBitcoinGate page={route.page}>{page}</RealBitcoinGate> : page}
          <ConnectDialog />
        </RealmsProvider>
      </PayingProvider>
    </div>
  )
}

export default function App() {
  return (
    <ChainProvider>
      <BitcoinProvider>
        <WalletProvider>
          <ActivityProvider>
            <Shell />
            <Toaster position="top-center" offset={{ top: 68 }} mobileOffset={{ top: 64 }} />
          </ActivityProvider>
        </WalletProvider>
      </BitcoinProvider>
    </ChainProvider>
  )
}
