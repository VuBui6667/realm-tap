import { useCallback, useEffect, useState } from "react"
import { CheckoutChrome, Chrome } from "@/components/chrome"
import { Action, Ext, Lines } from "@/components/kit"
import { CheckoutPay } from "@/components/pay-parts"
import { RealBadge } from "@/components/which-bitcoin"
import { readPayment, stageOf } from "@/hooks/use-activity"
import { usePending } from "@/hooks/use-pending"
import { go } from "@/hooks/use-route"
import { useRealms } from "@/hooks/use-realms"
import { useWallet } from "@/hooks/use-wallet"
import { claimProof } from "@/lib/btc"
import { explorerFor } from "@/lib/config"
import { num, short, shortAddress } from "@/lib/format"
import type { Payment } from "@/lib/types"
import { useWall } from "@/pages/wall"

/** Pays for a post, then follows it until it is up. */
export function WallPostPage({ id }: { id: number }) {
  const { config, posts, failed, reload } = useWall()
  const realms = useRealms()
  const { real, base } = realms
  const { busy, call } = useWallet()
  const [payment, setPayment] = useState<Payment | null | undefined>(undefined)
  const post = posts.find((p) => p.id === id)

  const check = useCallback(async () => {
    if (!config || post?.status !== "pending") return
    setPayment(await readPayment(realms, config.address, post).catch(() => payment ?? null))
  }, [config, post]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    check()
  }, [check])
  const [publish, publishing] = usePending(async () => {
    const proof = await claimProof(config!.network, payment!.txid)
    if ((await call({ name: `Put up post ${id}`, func: "Confirm", args: [id, proof.raw, payment!.height!, proof.proof, proof.index], pkg: realms.wall })) === "done") await reload()
  })

  if (!config || (post?.status === "pending" && payment === undefined)) {
    if (failed) return <Chrome page="wallpost"><main role="alert"><div className="page-head"><div><h1>This post can’t be read right now</h1><p className="quiet">Gno.land isn’t answering this page. It tries again every 30 seconds.</p></div></div></main></Chrome>
    return <CheckoutChrome page="wallpost" cancel={`#${base}/wall`}><main><Lines widths={["30%", "50%", "100%", "80%"]} label="Reading your post" /></main></CheckoutChrome>
  }
  if (!post) {
    return <Chrome page="wallpost"><main><div className="page-head"><div><h1>There is no post {id} here</h1><p className="quiet">Check the link you were given.</p></div></div><div className="row"><a className="btn" href={`#${base}/wall`}>See the wall</a></div></main></Chrome>
  }
  const stage = post.status === "paid" ? "done" : post.status === "expired" ? "late" : stageOf(payment ?? null, post.blocks_left, config.confirmations)
  const message = <p style={{ fontSize: 20, lineHeight: 1.45, letterSpacing: "-.01em", overflowWrap: "anywhere" }}>{post.message}</p>

  if (stage === "pay") {
    return (
      <CheckoutChrome page="wallpost" cancel={`#${base}/wall`}>
        <div className="checkout">
          <div className="checkout-what">
            <div className="stack tight"><RealBadge /><p className="quiet">Pay to post</p><h1 style={{ fontSize: 40 }}>{num(post.sats)} <span className="quiet" style={{ fontSize: 20, fontWeight: 500 }}>sats</span></h1></div>
            <div className="card pad" style={{ background: "var(--background)" }}>{message}</div>
            <dl className="facts"><dt>Goes on</dt><dd>The bitcoin wall</dd><dt>Signed by</dt><dd className="mono" title={post.author}>{shortAddress(post.author)}</dd></dl>
          </div>
          <CheckoutPay address={config.address} sats={post.sats} blocksLeft={post.blocks_left} sent={() => go(`${base}/wall`)} sentLabel="I’ve sent it, back to the wall" note={`Your message goes up after ${config.confirmations} ${config.confirmations === 1 ? "confirmation" : "confirmations"}.`} />
        </div>
      </CheckoutChrome>
    )
  }
  const txid = post.paid_tx || payment?.txid
  const [title, text] = {
    seen: ["Your payment was found. Don’t send it again", "It isn’t in a Bitcoin block yet. Your message goes up after that."],
    confirming: ["Your payment was found. Don’t send it again", real ? "It’s in a Bitcoin block. That block reaches Gno.land within about half an hour." : "It’s in a block and needs a little more work on top. On testnet4 that can be slow."],
    ready: ["Your payment is confirmed", `Our bot puts your message up within about ${real ? "half an hour" : "10 minutes"}.`],
    late: ["Time ran out. Don’t pay for this post now", "No payment got into a block in time, so it wasn’t posted. Write it again for a new amount."],
    done: [`Post ${post.id} is on the wall`, "Gno.land checked the bitcoin payment by itself, and it stays up."],
  }[stage]
  return (
    <Chrome page="wallpost"><main>
      <div className="page-head"><div><h1>{title}</h1><p className="quiet">{text}</p></div></div>
      <div className={stage === "done" ? "card pad" : "pending"} style={{ maxWidth: 620 }}>{message}<p className="quiet small" style={{ marginTop: 12 }}>{num(post.sats)} sats{txid && <>, <Ext className="mono" href={`${explorerFor(config.network)}/tx/${txid}`}>{short(txid, 8)}</Ext></>}</p></div>
      <div className="row"><a className={stage === "ready" ? "btn line" : "btn"} href={`#${base}/wall`}>See the wall</a>{stage === "ready" && <Action busy={publishing} disabled={!!busy} onClick={publish}>Put it up now</Action>}</div>
    </main></Chrome>
  )
}
