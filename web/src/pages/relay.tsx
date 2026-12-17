import { useEffect, useState } from "react"
import { CopyButton } from "@/components/copy-button"
import { Ext, Lines, Pager, Tabs, usePages } from "@/components/kit"
import { useChain } from "@/hooks/use-chain"
import { usePaying } from "@/hooks/use-paying"
import { useBitcoin } from "@/hooks/use-realms"
import { bitcoinTip, blocksUpTo, isMinDifficulty } from "@/lib/btc"
import { BITCOIN_REALMS, CONFIG, explorerFor } from "@/lib/config"
import { clock, num } from "@/lib/format"
import { qevalJSON, qevalUints } from "@/lib/gno"
import { relayFresh } from "@/lib/relay"
import type { BtcBlock, RelayStatus } from "@/lib/types"

export function RelayPage() {
  const { btc } = usePaying()
  const [network, setNetwork] = useState<"testnet4" | "mainnet">(btc ? "mainnet" : "testnet4")
  useEffect(() => setNetwork(btc ? "mainnet" : "testnet4"), [btc])
  const { state } = useBitcoin()
  // On Gno.land mainnet the relay for real bitcoin takes payments; on the testnet one only shows that it works.
  const paying = state === "open" && BITCOIN_REALMS ? BITCOIN_REALMS.relay : null
  const real = paying ?? CONFIG.mainnetRelay
  return (
    <main>
      {real && (
        <div className="tabs-line">
          <Tabs label="Which Bitcoin" value={network} onChange={setNetwork} options={[{ value: "testnet4", label: paying ? "Testnet bitcoin" : "Testnet4, used for payments" }, { value: "mainnet", label: paying ? "Bitcoin (BTC)" : "Bitcoin’s main network" }]} />
        </div>
      )}
      {network === "mainnet" && real ? <MainnetRelay pkg={real} paying={!!paying} /> : <PaymentRelay />}
    </main>
  )
}

function Verdict({ ok, badge, title, children, figures }: { ok: boolean; badge: string; title: string; children: string; figures: [string, string][] }) {
  return (
    <section className="card verdict" aria-label="Status">
      <div className="stack tight">
        <span><span className={ok ? "badge" : "badge warm"}><span className={ok ? "dot" : "dot warm"} />{badge}</span></span>
        <h1>{title}</h1>
        <p className="quiet" style={{ maxWidth: 600 }}>{children}</p>
      </div>
      <dl className="figures">{figures.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  )
}

/** The relay every payment here is proven against. */
function PaymentRelay() {
  const { relay, blocks, bitcoinTip: tip, config, error } = useChain()
  if (!relay) {
    return error ? <p className="note bad" role="alert">Gno.land isn’t answering, so the relay can’t be read. This page tries again every 30 seconds.</p>
      : <section className="card pad"><Lines widths={["30%", "60%", "80%"]} label="Reading the relay" /></section>
  }
  const need: [string, string] = ["Payouts need", `${config?.min_confirmations ?? 2} confirmations`]
  return (
    <>
      {relayFresh(relay.time) ? (
        <Verdict ok badge="In step with Bitcoin" title="Payments can be checked right now" figures={[["Newest block", num(relay.tip)], need]}>
          The relay keeps Bitcoin’s block headers on Gno.land. When it falls more than 3 hours behind, the market stops taking new orders.
        </Verdict>
      ) : (
        <Verdict ok={false} badge="More than 3 hours behind" title="Payments can’t be checked right now" figures={[["Newest block here", num(relay.tip)], tip ? ["Bitcoin is at", num(tip)] : need]}>
          New orders are paused until the relay catches up. If you already paid, your payment is safe: it’s checked as soon as the missing blocks arrive.
        </Verdict>
      )}
      <div className="two">
        <Blocks network={relay.network} blocks={blocks.filter((b) => b.height <= relay.tip)} loaded />
        <KeepGoing flag="testnet4" />
      </div>
    </>
  )
}

/** A second relay that follows real Bitcoin. Nothing is paid with it yet. */
function MainnetRelay({ pkg, paying }: { pkg: string; paying: boolean }) {
  const [view, setView] = useState<{ status: RelayStatus; blocks: BtcBlock[] | null; tip: number | null } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        // This relay predates Status(); Window() gives its lowest and newest heights.
        const status = await qevalJSON<RelayStatus>(pkg, "Status()").catch(async () => {
          const [lowest, tip] = await qevalUints(pkg, "Window()")
          if (!tip) throw new Error("no Status() or Window() answer")
          return { network: "bitcoin-mainnet", tip, lowest, hash: "", time: 0, checkpoint: 0 } satisfies RelayStatus
        })
        const [blocks, tip] = await Promise.all([
          blocksUpTo(status.network, status.tip).catch(() => [] as BtcBlock[]),
          bitcoinTip(status.network).catch(() => null),
        ])
        if (live) setView({ status, blocks, tip })
      } catch {
        if (live) setFailed(true)
      }
    })()
    return () => {
      live = false
    }
  }, [pkg])
  if (failed) return <p className="note bad" role="alert">Gno.land isn’t answering, so this relay can’t be read. Reload the page to try again.</p>
  if (!view) return <section className="card pad"><Lines widths={["30%", "60%", "80%"]} label="Reading the relay" /></section>
  const { status, blocks, tip } = view
  const behind = tip === null ? null : Math.max(0, tip - status.tip)
  const ok = behind !== null && behind <= 18 // about 3 hours
  return (
    <>
      <Verdict
        ok={ok}
        badge={behind === null ? "Can’t compare with Bitcoin" : ok ? "In step with Bitcoin" : `${num(behind)} blocks behind`}
        title={paying ? (ok ? "BTC payments can be checked right now" : "BTC payments can’t be checked right now") : "Bitcoin’s main network, checked the same way"}
        figures={[["Newest block here", num(status.tip)], ["Bitcoin is at", tip === null ? "Unknown" : num(tip)]]}
      >
        {paying ? "Everything paid for in BTC is proven against these blocks. When they fall more than 3 hours behind, new payments are paused."
          : "Nothing is paid with this one yet. It shows that the same checks work on Bitcoin’s main network. Payments here use testnet4."}
      </Verdict>
      <div className="two">
        <Blocks network={status.network} blocks={blocks ?? []} loaded={blocks !== null} />
        <KeepGoing flag="mainnet" />
      </div>
    </>
  )
}

/** What the newest blocks mean for someone waiting, from the blocks themselves. */
function easyBlocks(blocks: BtcBlock[]) {
  const easy = blocks.filter(isMinDifficulty).length
  const what = "easy blocks, which anyone can mine after 20 quiet minutes. They hardly count"
  if (easy === 0) return "All of these are hard blocks, so each counts in full."
  if (easy > blocks.length / 2) return `Most of these are ${what}, so confirmations are slow right now.`
  return `${easy === 1 ? "One of these is an easy block, which anyone can mine after 20 quiet minutes. It hardly counts" : `Some of these are ${what}`} toward a confirmation.`
}

function Blocks({ network, blocks, loaded }: { network: string; blocks: BtcBlock[]; loaded: boolean }) {
  const testnet = network !== "bitcoin-mainnet"
  const pages = usePages(blocks, 10)
  return (
    <section className="card" aria-labelledby="blocks">
      <div style={{ padding: "16px 16px 12px" }}>
        <h2 id="blocks">Latest blocks</h2>
        {blocks.length > 0 && <p className="quiet small">{testnet ? `${easyBlocks(blocks)} Miners set the time themselves, up to 2 hours ahead of the clock.` : "On Bitcoin’s main network every block is hard, so each counts in full."}</p>}
      </div>
      {blocks.length > 0 ? (
        <div className={pages.pages > 1 ? "rows-10" : undefined}>
          <table className="blocks">
            <thead><tr><th scope="col">Block</th><th scope="col">Kind</th><th scope="col" className="end">Block time</th></tr></thead>
            <tbody>
              {pages.rows.map((b) => {
                const easy = testnet && isMinDifficulty(b)
                return (
                  <tr key={b.id}>
                    <th scope="row"><Ext className="link" href={`${explorerFor(network)}/block/${b.id}`}>{num(b.height)}</Ext></th>
                    <td className={easy ? "quiet" : "good"}>{easy ? "Easy" : "Hard, counts in full"}</td>
                    <td className="end quiet nowrap">{clock(b.timestamp)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : loaded ? <p className="quiet" style={{ padding: "0 16px 20px" }}>mempool.space didn’t answer, so the blocks can’t be listed. The relay itself is fine.</p>
        : <div style={{ padding: "0 16px 20px" }}><Lines widths={["100%", "100%", "100%"]} label="Reading the blocks" /></div>}
      <Pager of={pages} unit="blocks" label="Pages of blocks" />
    </section>
  )
}

function KeepGoing({ flag }: { flag: string }) {
  const command = `python3 scripts/relay_bot.py \\\n  --network ${flag} \\\n  --key <your-gnokey>`
  return (
    <aside>
      <h2>What if our bot stops?</h2>
      <div className="answers">
        <div><h3>If you already paid</h3><p className="quiet">Your payment waits. It’s checked as soon as the bot is back and the missing blocks are in.</p></div>
        <div><h3>Who starts it again</h3><p className="quiet">A separate monitor looks every 10 minutes. If blocks are missing for too long, it starts the bot again.</p></div>
        <div><h3>Can someone cheat in the meantime?</h3><p className="quiet">No. Gno.land checks every block itself and refuses a wrong one, so nobody can fake a payment.</p></div>
        <details>
          <summary>For developers: run the bot yourself</summary>
          <div className="stack">
            <p className="quiet">Anyone can run it. You need Python 3, gnokey and a little GNOT for gas.</p>
            <pre>{command}</pre>
            <div className="row"><CopyButton text={command}>Copy command</CopyButton><a className="btn ghost" href="#/how/checks">What it checks</a></div>
          </div>
        </details>
      </div>
    </aside>
  )
}
