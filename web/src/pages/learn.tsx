import { useEffect } from "react"
import { Ext } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { useBitcoin } from "@/hooks/use-realms"
import { ADENA, CONFIG, GNOT_FAUCET, REPO, SATS_FAUCET } from "@/lib/config"
import { blocksToTime, gnot } from "@/lib/format"

const SECTIONS = [
  ["before", "Before you pay"],
  ...(CONFIG.reservationBlocks ? [["early", "If confirmations are slow"] as const] : []),
  ["checks", "What Gno.land checks"],
  ["work", "Why some blocks don’t count"],
  ["trust", "What you’re trusting"],
] as const

/** Names these sections had before, so older links still land on them. */
const OLD: Record<string, string> = { swap: "before", relay: "checks", next: "trust" }

const show = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start" })

export function LearnPage({ section }: { section?: string }) {
  const { config } = useChain()
  const { state: bitcoin, market } = useBitcoin()
  const at = SECTIONS.find(([id]) => id === (OLD[section ?? ""] ?? section))?.[0]
  useEffect(() => {
    if (at) show(at)
  }, [at])
  const need = config?.min_confirmations ?? 2
  const cap = gnot(config?.max_order_ugnot ?? 1_000_000_000)
  return (
    <main>
      <div className="doc">
        <nav className="toc" aria-label="On this page">
          {SECTIONS.map(([id, label]) => <a key={id} href={`#/how/${id}`} aria-current={id === (at ?? "before") ? "true" : undefined} onClick={() => show(id)}>{label}</a>)}
        </nav>
        <div className="stack" style={{ gap: 48, maxWidth: 840 }}>
          <section className="stack" id="before" style={{ gap: 28 }}>
            <h1>Before you pay</h1>
            <div className="faq">
              <div><h3>How long does it take?</h3><p>Your payment has to be in a Bitcoin block within about {blocksToTime(config?.pay_window ?? 12).replace(" h", " hours")}, so send it right away. The GNOT is released after {need} confirmations. On testnet4 that can take a few hours, because easy test blocks hardly count. Our last test took almost 4.{market?.config && ` With BTC you have about ${blocksToTime(market.config.pay_window).replace(" h", " hours")} to pay, and the GNOT usually arrives about half an hour after you pay, sometimes over an hour later.`}</p></div>
              <div><h3>What do I need?</h3><p>A Bitcoin wallet that supports testnet4, such as Sparrow or Electrum, and <Ext href={ADENA}>Adena</Ext> on a computer, with a little over 1 GNOT for the deposit and gas.</p></div>
              <div><h3>Where do I get testnet bitcoin?</h3><p>Free, from the <Ext href={SATS_FAUCET}>bitcoin faucet</Ext>{GNOT_FAUCET ? <> and the <Ext href={GNOT_FAUCET}>GNOT faucet</Ext>. </> : ". The GNOT here is real, and no faucet gives it away. "}{market ? <>To pay with <a href="#/bitcoin/">bitcoin (BTC)</a> you need none of it, only sats of your own.</> : bitcoin === "open" ? <>The market takes only this. BTC works for <a href="#/bitcoin/gnomes">gnomes</a> and <a href="#/bitcoin/wall">the wall</a>.</> : "You can’t pay with BTC here."}</p></div>
              <div><h3>What if I send the wrong amount?</h3><p>It reaches the seller but can’t release your GNOT, and nobody can return it for you. Scan the code rather than typing the amount.</p></div>
              <div><h3>What if I don’t pay in time?</h3><p>The seller gets your deposit, 1 GNOT for most orders, and the order goes back on sale later. Don’t pay after that.</p></div>
              <div><h3>Can someone take my coins?</h3><p>Nobody at Realm Tap ever holds them. Your sats go to the seller, and the GNOT is locked in public code until your payment is proven.</p></div>
            </div>
          </section>
          {CONFIG.reservationBlocks && (
            <section className="article" id="early">
              <h2>If confirmations are slow</h2>
              <p>On mainnet a reservation can be ended about {CONFIG.reservationBlocks} Bitcoin blocks after it starts, even if you have paid. That is usually 4 to 6 hours, and sometimes less. If your payment doesn’t have its {need} confirmations by then, anyone can put the order back on sale, and the seller keeps the sats and your deposit.</p>
              <p>Storing a Bitcoin block on Gno.land mainnet locks real GNOT, so the relay here keeps only the latest {CONFIG.reservationBlocks} to 32. The market gives up on a reservation once the block it started at is gone. Our agent desk looks for your payment first and never ends a reservation that was paid in time. Other sellers could.</p>
              <p>To lower the risk, pay right after you reserve. The testnet keeps blocks for at least a day, so it doesn’t happen there.</p>
            </section>
          )}
          <section className="article" id="checks">
            <h2>What Gno.land checks</h2>
            <p>Anyone can submit Bitcoin’s block headers. The relay keeps one only if it passes the checks Bitcoin itself runs.</p>
            <ul className="bullets">
              <li>It follows the block before it.</li>
              <li>It has exactly the difficulty Bitcoin requires at that height.</li>
              <li>Its hash meets that difficulty.</li>
              <li>Its time is later than the middle of the last eleven blocks.</li>
            </ul>
            <p>The market then proves that your payment is inside one of those blocks. <a href="#/try">Watch it happen, step by step.</a></p>
          </section>
          <section className="article" id="work">
            <h2>Why some blocks don’t count</h2>
            <p>Bitcoin’s test network allows a very easy block when the last one is twenty minutes old. A laptop can make one. So the relay counts the work on top of a payment, and those easy blocks add almost nothing. <a href="#/relay">See the latest blocks.</a></p>
          </section>
          <section className="article" id="trust">
            <h2>What you’re trusting</h2>
            <p>Bitcoin’s proof-of-work, <Ext href={REPO}>code anyone can read</Ext>, and a starting block you can compare with any explorer. The bot that brings the headers can delay a payout, never fake one.</p>
            <p>The code has had two internal security reviews, and an outside audit is planned for 2027. Until then, each order is capped at {cap} GNOT{market?.config && `, and at ${gnot(market.config.max_order_ugnot)} GNOT and ${(market.config.max_price_sats ?? 0).toLocaleString("en-US")} sats when it’s paid in BTC`}.</p>
          </section>
        </div>
      </div>
    </main>
  )
}
