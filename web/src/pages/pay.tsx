import { useCallback, useEffect, useState } from "react"
import { CheckoutChrome, Chrome } from "@/components/chrome"
import { UnknownGnome } from "@/components/gnome-image"
import { GnomeDone, GnomeProgress } from "@/components/gnome-progress"
import { Action, Ext, Lines } from "@/components/kit"
import { CheckoutPay, NotSeen, useSent } from "@/components/pay-parts"
import { RealBadge } from "@/components/which-bitcoin"
import { gnomeBuyer, gnomeOf, readPayment, stageOf } from "@/hooks/use-activity"
import { useChain } from "@/hooks/use-chain"
import { usePending } from "@/hooks/use-pending"
import { useRealms, useRelay } from "@/hooks/use-realms"
import { useWallet } from "@/hooks/use-wallet"
import { claimProof } from "@/lib/btc"
import { CONFIG, explorerFor, gnowebUrl } from "@/lib/config"
import { num, short, shortAddress } from "@/lib/format"
import { qevalJSON } from "@/lib/gno"
import type { Invoice, Payment } from "@/lib/types"

/** "btcnames" for gno.land/r/g1.../testnet4/btcnames/v4. */
export const realmName = (pkg: string) => pkg.replace(/\/v\d+$/, "").split("/").pop() ?? pkg

/** The checkout of any btcpay invoice: apps link to #/pay/<id>. */
export function PayPage({ id }: { id: number }) {
  const { updatedAt } = useChain()
  const realms = useRealms()
  const { real, base, network } = realms
  const relay = useRelay()
  const { account, busy, call } = useWallet()
  const [invoice, setInvoice] = useState<Invoice | null | undefined>(undefined)
  const [payment, setPayment] = useState<Payment | null>(null)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const [gnome, setGnome] = useState("")
  const [buyer, setBuyer] = useState("")
  const [failed, setFailed] = useState(false)
  const [sent, setSent] = useSent(`${real ? "bitcoin-" : ""}invoice-${id}`)

  const load = useCallback(async () => {
    try {
      const inv = await qevalJSON<Invoice | null>(realms.btcpay, `InvoiceJSON(${id})`)
      if (inv?.merchant_pkg === realms.gnomes) {
        setBuyer(await gnomeBuyer(realms, id))
        if (inv.status === "paid") setGnome(await gnomeOf(realms, id))
      }
      setInvoice(inv)
      setFailed(false)
      if (inv?.status !== "open") return
      setPayment(await readPayment(realms, inv.address, inv))
      setCheckedAt(Date.now())
    } catch {
      setFailed(true) // keeps what was read before
    }
  }, [id, realms])
  useEffect(() => {
    load()
  }, [load, updatedAt])
  const [checkNow, checking] = usePending(load)

  const [finish, finishing] = usePending(async () => {
    const proof = await claimProof(network, payment!.txid)
    if ((await call({ name: `Finish invoice ${id}`, func: "Pay", args: [id, proof.raw, payment!.height!, proof.proof, proof.index], pkg: realms.btcpay })) === "done") await load()
  })

  if (invoice === null) {
    return <Chrome page="pay"><main><div className="page-head"><div><h1>There is no invoice {id}</h1><p className="quiet">Check the link you were given, and that you’re on the right network. This is {CONFIG.place}.</p></div></div></main></Chrome>
  }
  if (!invoice || (invoice.status === "open" && checkedAt === null && !failed)) {
    if (failed) return <Chrome page="pay"><main role="alert"><div className="page-head"><div><h1>This invoice can’t be read right now</h1><p className="quiet">Gno.land isn’t answering this page. Don’t pay until you see the amount and the address here. This page tries again every 30 seconds.</p></div></div></main></Chrome>
    return <CheckoutChrome page="pay" cancel="#/"><main><Lines widths={["30%", "50%", "100%", "100%", "80%"]} label={`Reading invoice ${id}`} /></main></CheckoutChrome>
  }

  const forGnome = invoice.merchant_pkg === realms.gnomes
  const name = forGnome ? "Sats Gnomes" : invoice.merchant_pkg ? realmName(invoice.merchant_pkg) : shortAddress(invoice.merchant)
  const stage = invoice.status === "paid" ? "done" : invoice.status === "expired" ? "late" : stageOf(payment, invoice.blocks_left, invoice.confirmations)
  const back = forGnome ? `#${base}/gnomes` : "#/"

  if (stage === "late") {
    return (
      <Chrome page="pay"><main>
        <div className="page-head"><div><h1>Time ran out. Don’t pay this now</h1><p className="quiet">No payment of {num(invoice.sats)} sats got into a block in time, so one sent now wouldn’t count. {forGnome ? "Mint again for a new amount." : `Ask ${name} for a new invoice.`}</p></div></div>
        <div className="row"><a className="btn" href={back}>{forGnome ? "Back to the gnomes" : "Go to the market"}</a><Ext className="btn line" href={`${explorerFor(network)}/address/${invoice.address}`}>See payments to that address</Ext></div>
      </main></Chrome>
    )
  }

  if (stage === "pay" && !sent) {
    return (
      <CheckoutChrome page="pay" cancel={back}>
        <div className="checkout">
          <div className="checkout-what">
            <div className="stack tight"><RealBadge /><p className="quiet">Pay {name}</p><h1 style={{ fontSize: 40 }}>{num(invoice.sats)} <span className="quiet" style={{ fontSize: 20, fontWeight: 500 }}>sats</span></h1></div>
            {forGnome && <UnknownGnome>It’s drawn from your transaction, so nobody knows what it looks like yet.</UnknownGnome>}
            <dl className="facts">
              <dt>For</dt><dd>{forGnome ? "A Sats Gnome" : invoice.memo || `Invoice ${invoice.id}`}</dd>
              {forGnome ? buyer && <><dt>Minted to</dt><dd className="mono" title={buyer}>{shortAddress(buyer)}</dd></>
                : <><dt>Asked by</dt><dd className="mono">{invoice.merchant_pkg ? <Ext href={gnowebUrl(invoice.merchant_pkg)}>{name}</Ext> : name}</dd></>}
              {invoice.sats > invoice.asked_sats && <><dt>Price</dt><dd>{num(invoice.asked_sats)} sats, and {invoice.sats - invoice.asked_sats} more so it can’t be mixed up</dd></>}
            </dl>
          </div>
          <CheckoutPay address={invoice.address} sats={invoice.sats} blocksLeft={invoice.blocks_left} sent={() => setSent(true)} sentLabel="I’ve sent it" note="This page notices your payment by itself." />
        </div>
      </CheckoutChrome>
    )
  }
  if (stage === "pay") {
    return (
      <Chrome page="pay"><main>
        <div className="page-head"><div><h1>Looking for your {num(invoice.sats)} sats</h1><p className="quiet">You can close this page and come back to this link.</p></div></div>
        <NotSeen address={invoice.address} sats={invoice.sats} network={network} checkedAt={checkedAt ?? Date.now()} checking={checking} onCheck={checkNow} onBack={() => setSent(false)} goesTo="can’t be taken back" />
      </main></Chrome>
    )
  }

  const self = stage === "ready" && (
    <div className="between" style={{ flexWrap: "wrap" }}><p className="quiet" style={{ maxWidth: 560 }}>Confirmed. Our bot finishes it within about {real ? "half an hour" : "10 minutes"}. Don’t want to wait? Any Adena account can, for a little gas.</p><Action className="line" busy={finishing} disabled={!!busy} onClick={finish}>Finish it now</Action></div>
  )
  if (forGnome) {
    const txid = invoice.paid_tx || payment?.txid || null
    const height = invoice.paid_height || payment?.height || null
    return (
      <Chrome page="pay">
        {gnome && txid ? (
          <GnomeDone gnome={gnome} txid={txid} sats={invoice.sats} owner={buyer} title={buyer === account ? `Gnome ${gnome} is yours` : `Gnome ${gnome} is minted`} text={buyer === account ? "It’s in your Adena account. Nobody could know its look before you paid, not even us." : `It’s in the account of ${shortAddress(buyer)}. Nobody could know its look before it was paid for.`} />
        ) : (
          <GnomeProgress sats={invoice.sats} by="you" txid={txid} height={height} relayed={!!height && (relay?.tip ?? 0) >= height} paid={stage === "done"}>{self}</GnomeProgress>
        )}
      </Chrome>
    )
  }
  const txid = invoice.paid_tx || payment!.txid
  return (
    <Chrome page="pay"><main>
      <div className="page-head"><div><h1>{stage === "done" ? `${num(invoice.sats)} sats paid to ${name}` : "Your payment was found. Don’t send it again"}</h1><p className="quiet">{stage === "done" ? "Gno.land checked the bitcoin payment by itself. You can go back to the app that asked for it." : stage === "seen" ? "It isn’t in a Bitcoin block yet." : `It needs ${invoice.confirmations} ${invoice.confirmations === 1 ? "confirmation" : "confirmations"}. ${real ? "Bitcoin makes a block about every 10 minutes." : "On testnet4 that can be slow."}`}</p></div></div>
      <section className="card pad stack" style={{ maxWidth: 620 }}>
        <dl className="facts"><dt>For</dt><dd>{invoice.memo || `Invoice ${invoice.id}`}</dd><dt>Amount</dt><dd><b>{num(invoice.sats)} sats</b></dd><dt>Bitcoin block</dt><dd>{invoice.paid_height || payment?.height ? num(invoice.paid_height || payment!.height!) : "Not in one yet"}</dd><dt>Transaction</dt><dd><Ext className="mono" href={`${explorerFor(network)}/tx/${txid}`}>{short(txid, 8)}</Ext></dd></dl>
        {self}
      </section>
    </main></Chrome>
  )
}
