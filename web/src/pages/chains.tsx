import type { ReactNode } from "react"
import { Ext } from "@/components/kit"
import { REPO } from "@/lib/config"
import { cn } from "@/lib/utils"

type Chain = { name: string; status: "Live" | "Next" | "Planned" | "Exploring"; text: string; action?: ReactNode }

/** What works, and what each other chain still needs. Say only what is true today. */
const CHAINS: Chain[] = [
  {
    name: "Bitcoin", status: "Live",
    text: "Buy GNOT, get a gnome or write on the wall. You pay in free test coins for now. Real bitcoin is the next step.",
    action: <a className="btn line sm" href="#/">Buy GNOT</a>,
  },
  {
    name: "Bitcoin Cash", status: "Next",
    text: "It makes blocks the way Bitcoin does. Our code already checks real Bitcoin Cash blocks and payments in tests. The relay that brings them to Gno.land is still to be built.",
    action: <Ext className="btn line sm" href={`${REPO}/tree/main/gno/p/bchspv`}>See the code</Ext>,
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

/** Bitcoin is the first chain, not the only one: what comes after it, and what has to happen first. */
export function ChainsPage() {
  return (
    <main>
      <div className="page-head"><div><h1>Bitcoin first, then more chains</h1><p className="quiet">Realm Tap lets Gno.land check a payment on another chain by itself, with no bridge and no middleman. Bitcoin is the only one that works today. These come after it.</p></div></div>
      <ol className="card chains" aria-label="Chains">
        {CHAINS.map((c) => (
          <li key={c.name}>
            <div className="chain-name"><h2>{c.name}</h2><span className={cn("badge", c.status === "Next" ? "warm" : c.status !== "Live" && "plain")}>{c.status === "Live" && <span className="dot" />}{c.status}</span></div>
            <p className="quiet">{c.text}</p>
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
