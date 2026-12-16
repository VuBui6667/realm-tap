import { useEffect, useState, type ReactNode } from "react"
import { Ext } from "@/components/kit"
import { usePageLink } from "@/hooks/use-paying"
import { useBitcoinOnMainnet } from "@/hooks/use-realms"
import { BCH_RELAY, REPO } from "@/lib/config"
import { ago, num } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import type { RelayStatus } from "@/lib/types"
import { cn } from "@/lib/utils"

type Chain = { name: string; status: "Live" | "On testnet" | "Planned" | "Exploring"; text: string; extra?: ReactNode; action?: ReactNode }

/** What works, and what each other chain still needs. Say only what is true today. */
const CHAINS: Chain[] = [
  {
    name: "Bitcoin", status: "Live",
    text: "Buy GNOT, get a gnome or write on the wall.",
    extra: <WhereRealBitcoin />,
    action: <BuyGnot />,
  },
  {
    name: "Bitcoin Cash", status: "On testnet",
    text: "Gno.land’s testnet follows the real Bitcoin Cash chain and checks every block itself. You can’t pay with it yet. That’s the next step.",
    extra: <NewestBchBlock />,
    action: <Ext className="btn line sm" href={BCH_RELAY.page}>See its blocks</Ext>,
  },
  {
    name: "Cosmos chains", status: "Planned",
    text: "Cosmos Hub, Osmosis and others already talk to each other through IBC. We can add them once IBC runs on Gno.land.",
  },
  {
    name: "Ethereum, with USDC and USDT", status: "Planned",
    text: "Ethereum signs its blocks in a way Gno.land can’t check yet, called BLS12-381. Once it can, paying in ETH or a stablecoin can be proven too.",
  },
  {
    name: "Solana and BNB Chain", status: "Exploring",
    text: "Validators vote on each block there. We’re looking for a way to check those votes on Gno.land that doesn’t cost too much. No promise yet.",
  },
]

function BuyGnot() {
  return <a className="btn line sm" href={usePageLink()("#/")}>Buy GNOT</a>
}

/** Asked of mainnet, as the market for real bitcoin opens after the rest. */
function WhereRealBitcoin() {
  const { swap } = useBitcoinOnMainnet()
  return <p className="quiet">{swap === "open" ? "On mainnet, all three take BTC as well as free testnet bitcoin." : "The market takes free testnet bitcoin for now. On mainnet, gnomes and the wall take BTC too."}</p>
}

/** Read from the relay itself, so the page never claims more than what is on chain. */
function NewestBchBlock() {
  const [relay, setRelay] = useState<RelayStatus | "failed" | null>(null)
  useEffect(() => {
    let live = true
    const read = () => qevalJSON<RelayStatus>(BCH_RELAY.path, "Status()", BCH_RELAY.rpc)
      .then((r) => live && setRelay(r), () => live && setRelay((old) => old ?? "failed"))
    read()
    const timer = setInterval(read, 60_000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [])
  if (relay === "failed") return <p className="quiet small">The testnet isn’t answering, so its newest block can’t be shown.</p>
  return <p className="small" aria-live="polite">{relay ? <>Newest block checked: <strong>{num(relay.tip)}</strong>, mined {ago(relay.time)}</> : <span className="quiet">Reading the newest block…</span>}</p>
}

/** Bitcoin is the first chain, not the only one: what comes after it, and what has to happen first. */
export function ChainsPage() {
  return (
    <main>
      <div className="page-head"><div><h1>Bitcoin first, then more chains</h1><p className="quiet">Realm Tap lets Gno.land check a payment on another chain by itself, with no bridge and no middleman. Bitcoin is the only one you can pay with today. These come after it.</p></div></div>
      <ol className="card chains" aria-label="Chains">
        {CHAINS.map((c) => (
          <li key={c.name}>
            <div className="chain-name"><h2>{c.name}</h2><span className={cn("badge", c.status === "On testnet" ? "warm" : c.status !== "Live" && "plain")}>{c.status === "Live" && <span className="dot" />}{c.status}</span></div>
            <div className="stack" style={{ gap: 8 }}><p className="quiet">{c.text}</p>{c.extra}</div>
            <div className="chain-action">{c.action}</div>
          </li>
        ))}
      </ol>
      <section className="stack" style={{ gap: 20 }}>
        <h2>What stays the same on every chain</h2>
        <div className="faq same">
          <div><h3>No middleman</h3><p className="quiet">Gno.land checks the other chain’s own proof. If that can’t be done, we don’t add the chain.</p></div>
          <div><h3>You pay from your own wallet</h3><p className="quiet">The coins go straight to the seller. Nobody at Realm Tap holds them.</p></div>
          <div><h3>One question for apps</h3><p className="quiet">An app asks whether an invoice is paid. We plan to keep that question the same, whichever chain paid it. <a href="#/build">See how it works with bitcoin.</a></p></div>
        </div>
      </section>
      <div className="row"><Ext className="btn line" href={`${REPO}/issues`}>Ask for a chain on GitHub</Ext></div>
    </main>
  )
}
