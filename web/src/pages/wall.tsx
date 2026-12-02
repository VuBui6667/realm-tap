import { ExternalLinkIcon, InfoIcon } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { copy, CopyIconButton } from "@/components/copy-button"
import { PaymentHint } from "@/components/payment-hint"
import { Dot } from "@/components/status-badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonLink } from "@/components/ui/button-link"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useChain } from "@/hooks/use-chain"
import { usePending } from "@/hooks/use-pending"
import { useWallet } from "@/hooks/use-wallet"
import { claimProof, findPaidTx } from "@/lib/btc"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { blocksToTime, btc, digitsOnly, num, short, shortAddress } from "@/lib/format"
import { qevalJSON, qevalUint } from "@/lib/gno"
import type { Payment, WallConfig, WallPost } from "@/lib/types"
import { cn } from "@/lib/utils"

function useWall() {
  const { updatedAt } = useChain()
  const [config, setConfig] = useState<WallConfig | null>(null)
  const [posts, setPosts] = useState<WallPost[]>([])
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([
        qevalJSON<WallConfig>(CONFIG.wall, "ConfigJSON()"),
        qevalJSON<WallPost[]>(CONFIG.wall, 'PostsJSON("", 100)'),
      ])
      setConfig(c)
      setPosts(p)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  // Reload with the rest of the app's data (every 30 seconds and after each transaction).
  useEffect(() => {
    load()
  }, [load, updatedAt])
  return { config, posts, error, reload: load }
}

/** A free amount between 1,000 and 1,999 sats, so two waiting posts never share one. */
function freeAmount(taken: Set<number>, min = 1000) {
  for (let i = 0; i < 50; i++) {
    const sats = min + Math.floor(Math.random() * 1000)
    if (!taken.has(sats)) return sats
  }
  return min + 1000 + taken.size
}

export function WallPage() {
  const { config, posts, error, reload } = useWall()
  const { account } = useWallet()
  const paid = posts.filter((p) => p.status === "paid")
  const pending = posts.filter((p) => p.status === "pending")
  const mine = account ? pending.filter((p) => p.author === account) : []

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-[720px] flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Bitcoin wall</h1>
            {config ? <Badge variant="outline" className="tabular-nums">{num(config.paid)} paid</Badge> : !error && <Skeleton className="h-[22px] w-14 rounded-full" />}
          </div>
          <p className="text-muted-foreground">
            Pay a few sats from any Bitcoin wallet and your message goes up on Gno.land. A second realm reusing the same Bitcoin light client:
            it checks the payment itself, against headers the relay verified. No bridge, no wrapped bitcoin.
          </p>
        </div>
        <ButtonLink href={gnowebUrl(CONFIG.wall)} target="_blank" rel="noopener noreferrer" variant="outline">
          The realm on gnoweb <ExternalLinkIcon />
        </ButtonLink>
      </div>

      {error && !config && (
        <Alert variant="destructive"><InfoIcon /><AlertDescription>Can’t read the wall realm: {error}</AlertDescription></Alert>
      )}

      <div className="flex flex-wrap items-start gap-6">
        <section aria-labelledby="feed-h" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
          <h2 id="feed-h" className="text-[15px] font-semibold">Paid messages</h2>
          {!config ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)
          ) : paid.length === 0 ? (
            <Card className="items-center gap-2 py-12 text-center">
              <span className="font-semibold">No paid messages yet</span>
              <span className="max-w-[44ch] px-6 text-muted-foreground">Be the first: write something, pay at least {num(config.min_sats)} sats, and it shows up here once Bitcoin confirms it.</span>
            </Card>
          ) : (
            <ol className="flex flex-col gap-3">
              {paid.map((p) => <PaidPost key={p.id} post={p} network={config.network} />)}
            </ol>
          )}
        </section>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 md:max-w-[400px]">
          {config && mine.map((p) => <PayPost key={p.id} post={p} config={config} onDone={reload} />)}
          {config ? (
            <Composer config={config} taken={new Set(pending.map((p) => p.sats))} onPosted={reload} />
          ) : !error ? (
            <Skeleton className="h-[372px] rounded-xl" aria-label="Loading the wall form" />
          ) : null}
          {config && (
            <p className="px-1 text-xs text-muted-foreground">
              <span className="whitespace-nowrap">{pending.length} waiting for payment</span> · <span className="whitespace-nowrap">payments go to <span className="font-mono">{shortAddress(config.address)}</span></span> · <span className="whitespace-nowrap">{config.confirmations} {config.confirmations === 1 ? "confirmation" : "confirmations"}, counted by work</span>
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}

function PaidPost({ post, network }: { post: WallPost; network: string }) {
  return (
    <li>
      <Card className="gap-3 px-5 py-4">
        <p className="text-[17px] leading-snug break-words">{post.message}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">{num(post.sats)} sats</span>
          <span>block {num(post.height)}</span>
          <a href={`${explorerFor(network)}/tx/${post.paid_tx}`} target="_blank" rel="noopener noreferrer" className="font-mono underline-offset-4 hover:text-foreground hover:underline">
            {short(post.paid_tx, 6)}
          </a>
          <span className="font-mono" title={post.author}>by {shortAddress(post.author)}</span>
          <span className="ml-auto font-mono">#{post.id}</span>
        </div>
      </Card>
    </li>
  )
}

function Composer({ config, taken, onPosted }: { config: WallConfig; taken: Set<number>; onPosted: () => void }) {
  const { busy, call } = useWallet()
  const [message, setMessage] = useState("")
  const initial = useMemo(() => freeAmount(taken, config.min_sats), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [sats, setSats] = useState(String(initial))
  const [touched, setTouched] = useState(false)
  const amount = Math.round(Number(sats))
  const length = [...message.trim()].length
  const errors = {
    message: length === 0 ? "Write a message." : length > config.max_message ? `At most ${config.max_message} characters.` : null,
    sats: !(amount >= config.min_sats) ? `At least ${num(config.min_sats)} sats.` : taken.has(amount) ? "Another post is waiting for that exact amount; change it a little." : null,
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (errors.message || errors.sats || !config.open) return
    const ok = await call("Post to the wall", "Post", [message.trim(), amount], 0, CONFIG.wall)
    if (ok) {
      setMessage("")
      setTouched(false)
      setSats(String(freeAmount(new Set([...taken, amount]), config.min_sats)))
      onPosted()
    }
  }

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="text-base">Write on the wall</CardTitle>
        <CardDescription>Post your message, then pay the exact amount within {config.pay_window} blocks ({blocksToTime(config.pay_window)}).</CardDescription>
      </CardHeader>
      <form onSubmit={submit} noValidate className="contents">
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="wall-msg">Message</Label>
            <Textarea id="wall-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={3}
              aria-invalid={touched && !!errors.message} aria-describedby="wall-msg-help" placeholder="Write your message…" />
            <span id="wall-msg-help" className={cn("text-xs tabular-nums", touched && errors.message ? "text-destructive" : "text-muted-foreground")}>
              {touched && errors.message ? errors.message : `${length} / ${config.max_message} characters, shown as plain text`}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="wall-sats">Amount</Label>
            <div className="relative">
              <Input id="wall-sats" inputMode="numeric" autoComplete="off" maxLength={15} value={sats} onChange={(e) => setSats(digitsOnly(e.target.value))}
                aria-invalid={touched && !!errors.sats} aria-describedby="wall-sats-help" className="h-10 pr-14 tabular-nums" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-muted-foreground">sats</span>
            </div>
            <span id="wall-sats-help" className={cn("text-xs", touched && errors.sats ? "text-destructive" : "text-muted-foreground")}>
              {touched && errors.sats ? errors.sats : `A free amount, picked for you; change it if you like (from ${num(config.min_sats)} sats). Each waiting post needs its own amount, so your payment can only match yours.`}
            </span>
          </div>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2">
          <Button type="submit" disabled={!!busy || !config.open} loading={busy === "Post to the wall"}>
            {busy === "Post to the wall" ? "Waiting for Adena…" : "Post and get payment details"}
          </Button>
          {!config.open && <span className="text-center text-xs text-destructive">The wall has no valid Bitcoin address for this network.</span>}
        </CardFooter>
      </form>
    </Card>
  )
}

function PayPost({ post, config, onDone }: { post: WallPost; config: WallConfig; onDone: () => void }) {
  const { busy, call } = useWallet()
  const [payment, setPayment] = useState<Payment | null>(null)
  const [checked, setChecked] = useState(false)
  const uri = `bitcoin:${config.address}?amount=${btc(post.sats)}`

  const check = useCallback(async () => {
    try {
      const found = await findPaidTx(config.network, config.address, post.sats, post.after, post.deadline)
      if (found?.height && found.hash) {
        found.confirmations = await qevalUint(CONFIG.relay, `Confirmations(${found.height},"${found.hash}")`).catch(() => 0)
      }
      setPayment(found)
    } finally {
      setChecked(true)
    }
  }, [config, post])
  useEffect(() => {
    check()
    const timer = window.setInterval(check, CONFIG.refreshMs)
    return () => window.clearInterval(timer)
  }, [check])

  const ready = !!payment?.height && (payment.confirmations ?? 0) >= config.confirmations
  const [publish, publishing] = usePending(async () => {
    if (!payment?.height) return
    const proof = await claimProof(config.network, payment.txid)
    const ok = await call(`Publish post ${post.id}`, "Confirm", [post.id, proof.raw, payment.height, proof.proof, proof.index], 0, CONFIG.wall)
    if (ok) onDone()
  })
  const status = !checked
    ? "Looking for your payment…"
    : !payment
      ? `Waiting for ${num(post.sats)} sats.`
      : !payment.height
        ? "Seen in the mempool, not mined yet."
        : ready
          ? "Confirmed. Publish it now, or the relay bot will within about 10 minutes."
          : `Mined in block ${num(payment.height)}; waiting for ${config.confirmations} confirmation of work.`

  return (
    <Card className="gap-4 border-brand ring-[3px] ring-brand-wash">
      <CardHeader>
        <CardDescription>Your post · <span className="font-mono">#{post.id}</span></CardDescription>
        <CardTitle className="line-clamp-2 text-base leading-snug break-words">“{post.message}”</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <figure className="shrink-0 rounded-lg border bg-white p-2"><QRCodeSVG value={uri} size={104} title="QR code for the payment" /></figure>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] text-muted-foreground">Send exactly</span>
            <span className="flex items-center gap-1 text-2xl font-semibold tracking-tight tabular-nums">
              {num(post.sats)} <span className="text-sm font-medium text-muted-foreground">sats</span>
              <CopyIconButton text={String(post.sats)} what="Amount" />
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          <Input readOnly value={config.address} aria-label="Wall’s Bitcoin address" className="min-w-0 flex-1 bg-muted font-mono text-xs" />
          <Button variant="outline" onClick={() => copy(config.address, "Address")}>Copy</Button>
        </div>
        <div className="flex items-start gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-[13px]" aria-live="polite">
          <Dot className={cn("mt-1.5", ready ? "bg-good" : "bg-brand")} />
          <span>{status}</span>
        </div>
        {checked && !payment && <PaymentHint network={config.network} blocksLeft={post.blocks_left} />}
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-2">
        {ready ? (
          <Button disabled={!!busy} loading={publishing} onClick={publish}>Publish my message</Button>
        ) : (
          <ButtonLink href={uri}>Open in wallet</ButtonLink>
        )}
      </CardFooter>
    </Card>
  )
}
