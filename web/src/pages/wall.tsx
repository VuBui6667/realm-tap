import { useCallback, useEffect, useState } from "react"
import { Action, Ext, Lines, Pager, usePages } from "@/components/kit"
import { WhichBitcoin } from "@/components/which-bitcoin"
import { useActivity, type Item } from "@/hooks/use-activity"
import { useChain } from "@/hooks/use-chain"
import { usePending } from "@/hooks/use-pending"
import { go } from "@/hooks/use-route"
import { useRealms, useRelay } from "@/hooks/use-realms"
import { useWallet } from "@/hooks/use-wallet"
import { CONFIG, explorerFor } from "@/lib/config"
import { digitsOnly, num, shortAddress } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import { relayFresh } from "@/lib/relay"
import type { WallConfig, WallPost } from "@/lib/types"

const readPosts = (wall: string, status = "") => qevalJSON<WallPost[]>(wall, `PostsJSON("${status}", 100)`)

/** The wall, read again with the rest of the app's data. */
export function useWall() {
  const { updatedAt } = useChain()
  const { wall } = useRealms()
  const [config, setConfig] = useState<WallConfig | null>(null)
  const [posts, setPosts] = useState<WallPost[]>([])
  const [failed, setFailed] = useState(false)
  const reload = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([qevalJSON<WallConfig>(wall, "ConfigJSON()"), readPosts(wall)])
      setConfig(c)
      setPosts(p)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [wall])
  useEffect(() => {
    reload()
  }, [reload, updatedAt])
  return { config, posts, failed, reload }
}

/** An amount no other waiting post has, so a payment can only match one of them. */
function freeAmount(taken: Set<number>, min: number) {
  for (let i = 0; i < 50; i++) {
    const sats = min + Math.floor(Math.random() * 1000)
    if (!taken.has(sats)) return sats
  }
  return min + 1000 + taken.size
}

export function WallPage() {
  const { config, posts, failed } = useWall()
  const { items } = useActivity()
  const { real } = useRealms()
  const paid = posts.filter((p) => p.status === "paid").sort((a, b) => b.id - a.id)
  const mine = (items ?? []).filter((i) => i.kind === "post" && i.realms.real === real && i.stage !== "done" && i.stage !== "late")
  const pages = usePages(paid, 8)
  return (
    <main>
      <WhichBitcoin page="wall" />
      <div className="page-head"><div><h1>Bitcoin wall</h1><p className="quiet">Say something, pay from {num(config?.min_sats ?? 1000)} sats{real && " of real bitcoin"}, and it stays on Gno.land.</p></div></div>
      {config && <Composer config={config} taken={new Set(posts.filter((p) => p.status === "pending").map((p) => p.sats))} />}
      {mine.map((p) => <Pending key={p.key} post={p} need={config?.confirmations ?? 1} />)}
      <h2 style={{ marginBottom: -10 }}>Newest posts</h2>
      {paid.length > 0 ? (
        <ol className="wall">
          {pages.rows.map((p) => <li key={p.id}><p style={{ overflowWrap: "anywhere" }}>{p.message}</p><div className="between small"><Ext className="link" href={`${explorerFor(config?.network)}/tx/${p.paid_tx}`}><b>{num(p.sats)} sats</b></Ext><span className="quiet mono" title={p.author}>{shortAddress(p.author)}</span></div></li>)}
        </ol>
      ) : config ? <p className="quiet">{real ? "Nothing here yet. Yours would be the first post paid for in real bitcoin." : `Nothing yet on ${CONFIG.place}. Yours would be the first.`}</p>
        : failed ? <p className="quiet" role="alert">Gno.land isn’t answering this page. It tries again every 30 seconds.</p>
        : <Lines widths={["100%", "80%", "100%", "60%"]} label="Reading the wall" />}
      <Pager of={pages} unit="posts" label="Pages of posts" bare />
    </main>
  )
}

function Pending({ post, need }: { post: Item; need: number }) {
  const { stage } = post
  const confirmations = `${need} ${need === 1 ? "confirmation" : "confirmations"}`
  return (
    <section className="pending" aria-label="Your post, not up yet">
      <p style={{ overflowWrap: "anywhere" }}>{post.text}</p>
      <div className="between small" style={{ flexWrap: "wrap" }}>
        <span className="warn"><span className="dot warm" style={{ display: "inline-block", marginRight: 8 }} />{stage === "pay" ? `Not up yet. It goes up once your ${num(post.sats)} sats have ${confirmations}.` : stage === "ready" ? "Confirmed. Our bot puts it up within about 10 minutes." : `Payment found. It goes up after ${confirmations}.`}</span>
        <a className="link" href={`#${post.realms.base}/wall/${post.id}`}>{stage === "pay" ? "Haven’t paid? Open the payment" : stage === "ready" ? "Put it up now" : "See the payment"}</a>
      </div>
    </section>
  )
}

function Composer({ config, taken }: { config: WallConfig; taken: Set<number> }) {
  const { real, base, wall } = useRealms()
  const relay = useRelay()
  const { account, restoring, connecting, busy, connect, call } = useWallet()
  const [message, setMessage] = useState("")
  const [auto] = useState(() => freeAmount(taken, config.min_sats))
  const [typed, setTyped] = useState<string | null>(null)
  const [closed, setClosed] = useState(false)
  const text = message.trim()
  const length = [...text].length
  const sats = typed === null ? auto : Number(typed)
  const off = !account && !restoring
  const why = !config.open ? "The wall isn’t taking posts right now."
    : real && !relayFresh(relay?.time) ? "Posts are paused, because the relay is more than 3 hours behind Bitcoin."
    : !length ? "Write something to continue."
    : length > config.max_message ? `That’s ${length - config.max_message} characters too long.`
    : sats < config.min_sats ? `Enter ${num(config.min_sats)} sats or more to continue.`
    : sats > config.max_sats ? `Enter ${num(config.max_sats)} sats or less to continue.`
    : taken.has(sats) ? "Another post is waiting for this exact amount. Change it a little." : null

  const [post, posting] = usePending(async () => {
    setClosed(false)
    const result = await call({ name: "Post to the wall", func: "Post", args: [text, sats], pkg: wall })
    if (result === "closed") setClosed(true)
    if (result !== "done") return
    const mine = (await readPosts(wall, "pending")).find((p) => p.sats === sats && p.message === text)
    if (mine) go(`${base}/wall/${mine.id}`)
    setMessage("")
  })
  return (
    <form className="card composer" aria-label="Write on the wall" onSubmit={(e) => { e.preventDefault(); if (off) connect(); else if (!why) post() }}>
      <div>
        <label className="sr" htmlFor="wall-message">Your message</label>
        <textarea id="wall-message" rows={4} placeholder="Write your message" value={message} onChange={(e) => setMessage(e.target.value)} />
        <div className="between quiet small" style={{ marginTop: 8 }}><span>Shown as plain text. It can’t be edited later.</span><span className="nowrap">{Math.max(0, config.max_message - length)} left</span></div>
      </div>
      <div>
        {typed === null ? (
          <div className="between"><div><p className="quiet small">You pay</p><p className="big">{num(sats)} <small>sats</small></p></div><button type="button" className="btn ghost sm" onClick={() => setTyped(String(auto))}>Change</button></div>
        ) : (
          <div className="field"><label htmlFor="wall-sats">{real ? `You pay, ${num(config.min_sats)} to ${num(config.max_sats)}` : `You pay, ${num(config.min_sats)} or more`}</label><div className="input"><input id="wall-sats" inputMode="numeric" autoComplete="off" autoFocus maxLength={9} value={typed} onChange={(e) => setTyped(digitsOnly(e.target.value))} /><span>sats</span></div></div>
        )}
        <div className="stack tight">
          <Action type="submit" className="full" busy={posting || (off && connecting)} disabled={!off && (!!why || !!busy)}>{posting ? "Waiting for Adena" : off ? "Connect wallet to post" : "Post and pay"}</Action>
          <p className={`small ${!off && why && length ? "warn" : "quiet"}`} role="status">{closed ? "You closed Adena, so nothing was posted." : !off && why ? why : `It goes up after ${config.confirmations} ${config.confirmations === 1 ? "confirmation" : "confirmations"}. ${real ? "That often takes 10 to 30 minutes, sometimes an hour." : "Testnet4 can be slow."}`}</p>
        </div>
      </div>
    </form>
  )
}
