import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react"
import { flushSync } from "react-dom"
import gnome7 from "./img/gnome-7.avif"
import gnome8 from "./img/gnome-8.avif"
import gnome9 from "./img/gnome-9.avif"
import gnome10 from "./img/gnome-10.avif"
import gnome11 from "./img/gnome-11.avif"
import { SECTIONS } from "./where"
import "./landing.css"

// The page at the bare address. Its pictures were rendered once from the same three.js gnomes the app draws, so it
// loads no 3D code; it reads nothing from the chain either, and what it says about order 7 and the gnomes is on chain.

/** Five gnomes minted on the testnet. Each sheet holds 24 views around one, six to a row. */
const GNOMES = [
  { id: 11, sheet: gnome11, look: "Green spotted hat, dark green coat, holding a pickaxe", tx: "15664ab5637d1181e940daef2ba95c16714ed84e84e8913f7508ef8128aac919" },
  { id: 10, sheet: gnome10, look: "Pink starred hat, dark green coat, holding a candle", tx: "eab642c35b085162503702f98eb83009750add1039d972ede8f76c18d735a1b3" },
  { id: 9, sheet: gnome9, look: "Orange spotted hat, blue coat, holding a coin", tx: "25d4db57e0b8bab76eef30a3a538c1da604b1025c0c05a3321c8e42f698a0d7e" },
  { id: 8, sheet: gnome8, look: "Blue banded hat, purple coat, holding a coin", tx: "d8c598f4022b7dc02ece53367461eb370c960df8440d372ffdac93faea409b48" },
  { id: 7, sheet: gnome7, look: "Purple banded hat, blue coat, holding a coin", tx: "4d95fd8d2decbe650118a1bbbe0076915bf4cd9a55be6a51161a0ceba2ec4365" },
]

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
/** Resolves once a picture can be shown without a blank frame, or can't be loaded at all. */
const loaded = (src: string) => {
  const img = new Image()
  img.src = src
  return img.decode().catch(() => undefined)
}
/** Where frame `i` sits in a sheet of `columns` by `rows`. */
const frameAt = (i: number, columns: number, rows: number) => `${((i % columns) / (columns - 1)) * 100}% ${(Math.floor(i / columns) / (rows - 1)) * 100}%`

/** Holds back the pictures of sections further down until the visitor gets near them. */
function useNearby() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue
        target.classList.remove("far")
        seen.unobserve(target)
      }
    }, { rootMargin: "1200px 0px" })
    root.current?.querySelectorAll(".far").forEach((section) => seen.observe(section))
    return () => seen.disconnect()
  }, [])
  return root
}

const FIREFLIES: CSSProperties[] = [
  { left: "4%", top: "66%" },
  { left: "9%", top: "74%", animationDelay: "-3s" },
  { left: "29%", top: "78%", animationDelay: "-5s", animationDuration: "11s" },
  { left: "35%", top: "69%", animationDelay: "-1.5s", animationDuration: "7s" },
  { left: "52%", top: "58%", animationDelay: "-6s" },
  { left: "75%", top: "62%", animationDelay: "-2s", animationDuration: "12s" },
  { left: "88%", top: "48%", animationDelay: "-4s" },
  { left: "94%", top: "70%", animationDelay: "-7s", animationDuration: "8s" },
  { left: "59%", top: "43%", animationDelay: "-8s", animationDuration: "10s" },
]
const TURN_FRAMES = 12

/** The tap. Its red handwheel really closes and opens it; the pictures for that load when someone reaches for it. */
function Stage() {
  const [tap, setTap] = useState<"open" | "closing" | "closed" | "opening">("open")
  const [frame, setFrame] = useState(0)
  const [reached, setReached] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const busy = useRef(false)
  useEffect(() => () => window.clearInterval(timer.current), [])

  const turn = async () => {
    if (busy.current) return
    busy.current = true
    flushSync(() => setReached(true)) // a click can come without the pointer arriving first
    const open = tap === "open"
    // Which pictures these are depends on the width, so the stylesheet picks them.
    const pictures = [...stage.current!.querySelectorAll(".turning, .closed")].flatMap((el) => getComputedStyle(el).backgroundImage.match(/url\("(.+)"\)/)?.[1] ?? [])
    await Promise.all(pictures.map(loaded))
    const finish = () => {
      setTap(open ? "closed" : "open")
      busy.current = false
    }
    if (calm()) return finish()
    let at = 0
    setFrame(0)
    setTap(open ? "closing" : "opening")
    timer.current = window.setInterval(() => {
      at += 1
      if (at < TURN_FRAMES) return setFrame(at)
      window.clearInterval(timer.current)
      finish()
    }, 62)
  }

  const flows = tap === "open" || tap === "opening"
  const sheet = { backgroundPosition: frameAt(frame, 4, 3) }
  return (
    <div className="stage" ref={stage}>
      <div className="open" role="img" aria-label="A giant brass tap in a mushroom forest at night pours glowing bitcoin into an oak tub while gnomes wave, drink and watch" />
      <div aria-hidden="true" className={tap === "open" ? undefined : "gone"}>
        <div className="idle soft g1" /><div className="idle soft g2" /><div className="idle soft g3" />
        <div className="stream soft" />
      </div>
      <div className="idle soft g4" aria-hidden="true" />
      {reached && (
        <div aria-hidden="true">
          <div className={`closed ${flows ? "gone" : ""}`} />
          <div className={`turning soft shut ${tap === "closing" ? "" : "gone"}`} style={sheet} />
          <div className={`turning soft reopen ${tap === "opening" ? "" : "gone"}`} style={sheet} />
        </div>
      )}
      {FIREFLIES.map((style, i) => <i key={i} className="firefly" style={style} />)}
      <div className="ground" aria-hidden="true" />
      <button className="valve" type="button" aria-label={flows ? "Close the tap" : "Open the tap"} onPointerEnter={() => setReached(true)} onFocus={() => setReached(true)} onClick={turn} />
    </div>
  )
}

const VIEWS = 24
const FRONT = 2

function GnomePicker() {
  const [gnome, setGnome] = useState(GNOMES[0])
  /** How far it is turned, in views. Not kept within one turn, so that dragging can go around. */
  const [angle, setAngle] = useState(FRONT)
  const drag = useRef<{ x: number; angle: number } | null>(null)
  const timer = useRef(0)
  const wanted = useRef(gnome.id)
  const stop = () => window.clearInterval(timer.current)
  useEffect(() => stop, [])

  const pick = async (next: (typeof GNOMES)[number]) => {
    wanted.current = next.id
    await loaded(next.sheet)
    if (wanted.current !== next.id) return
    stop()
    setGnome(next)
    if (calm()) return setAngle(FRONT)
    // One turn that slows down until it faces the visitor.
    let step = 0
    setAngle(FRONT - VIEWS)
    timer.current = window.setInterval(() => {
      step += 1
      setAngle(FRONT - VIEWS * Math.pow(1 - step / 34, 3))
      if (step >= 34) stop()
    }, 32)
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    stop()
    drag.current = { x: e.clientX, angle }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (drag.current) setAngle(drag.current.angle + (e.clientX - drag.current.x) / 15)
  }
  const up = () => {
    drag.current = null
  }

  const view = ((Math.round(angle) % VIEWS) + VIEWS) % VIEWS
  return (
    <section className="far sec gnomes wrap">
      <div className="say">
        <h2>Your payment draws the gnome</h2>
        <p className="lead">Hat, coat and what it carries all come from the Bitcoin transaction that paid for it. Nobody can pick, not even us.</p>
        <div className="faces">
          {GNOMES.map((g, i) => <button key={g.id} className="face" type="button" aria-label={`Show gnome ${g.id}`} aria-pressed={g === gnome} style={{ backgroundPositionX: `${i * 25}%` }} onClick={() => pick(g)} />)}
        </div>
        <p className="name">Sats Gnome {gnome.id}</p>
        <p className="muted">{gnome.look}</p>
        <p className="muted">Paid by <a className="tx" href={`https://mempool.space/testnet4/tx/${gnome.tx}`}>{gnome.tx.slice(0, 8)}…{gnome.tx.slice(-6)}</a> on testnet bitcoin</p>
        <a className="go" href="#/bitcoin/gnomes"><span>Get yours with BTC</span></a>
      </div>
      <div className="show">
        <div className="glow" aria-hidden="true" />
        <div className="spin" role="img" aria-label={`Sats Gnome ${gnome.id} standing on a tree stump. ${gnome.look}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div style={{ backgroundImage: `url(${gnome.sheet})`, backgroundPosition: frameAt(view, 6, 4) }} />
        </div>
        <label className="turn">Turn it<input type="range" min={0} max={VIEWS - 1} value={view} onChange={(e) => { stop(); setAngle(Number(e.target.value)) }} /></label>
      </div>
    </section>
  )
}

/** The same example as the Build page, as [colour, text]. */
const CODE: ["word" | "value" | "note" | "", string][] = [
  ["word", "func"], ["", " Buy(cur realm, item string) uint64 {\n\tid := btcpay.Open(cross(cur), "], ["value", '"tb1q…"'], ["", ",\n\t\t"],
  ["value", "5_000"], ["", ", "], ["value", '"item "'], ["", "+item, "], ["value", "1"], ["", ")\n\torders.Set(itoa(id), item)\n\t"], ["word", "return"], ["", " id\n}\n\n"],
  ["word", "func"], ["", " Deliver(cur realm, id uint64) {\n\t"], ["word", "if"], ["", " !btcpay.IsPaid(id) {\n\t\tpanic("], ["value", '"not paid yet"'], ["", ")\n\t}\n\t"],
  ["note", "// hand over orders[id]"], ["", "\n}"],
]

export default function Landing() {
  const root = useNearby()
  useEffect(() => {
    document.title = "Realm Tap: open the tap, let bitcoin in"
    // The sections didn't exist yet when the browser looked for the one in the address.
    const section = window.location.hash.length > 1 && document.getElementById(window.location.hash.slice(1))
    if (section) section.scrollIntoView()
  }, [])
  return (
    <div className="landing" ref={root}>
      <header className="hero">
        <Stage />
        <div className="over">
          <nav className="wrap" aria-label="Main">
            <a className="brand" href={`#${SECTIONS.top}`}>
              <svg width="44" height="44" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 4H15a2 2 0 0 1 2 2V12a3 3 0 0 0 3 3H26a2 2 0 0 1 2 2V25a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V11a7 7 0 0 1 7-7Z" fill="#fbfaf8" /><rect x="20" y="0" width="12" height="12" rx="3" fill="#ec8034" /></svg>
              Realm Tap
            </a>
            <div className="links"><a href={`#${SECTIONS.how}`}>How it works</a><a href={`#${SECTIONS.get}`}>What you can get</a><a href={`#${SECTIONS.proof}`}>The proof</a><a href={`#${SECTIONS.build}`}>Build</a></div>
            <a className="go small" href="#/"><span>Open the app</span></a>
          </nav>
          <div className="copy wrap">
            <h1>Open the tap.<br />Let bitcoin in.</h1>
            <p>Pay from your own Bitcoin wallet. Gno.land checks the payment itself, then hands over your GNOT, your gnome or your place on the wall.</p>
            <div className="actions">
              <a className="buy" href="#/bitcoin/">Buy GNOT with BTC</a>
              <a className="go play" href="#/try"><svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="21" fill="rgba(13,11,11,.45)" stroke="#fbfaf8" strokeWidth="1.5" /><path d="M18 14.5v15l12-7.5Z" fill="#fbfaf8" /></svg>Watch a payment</a>
            </div>
          </div>
        </div>
      </header>

      <main>
        <section id={SECTIONS.how} className="far sec pin">
          <div className="pinned">
            <div className="heads wrap">
              <h2>One pipe, from Bitcoin to Gno.land</h2>
              <p className="lead">No bridge and nobody in the middle. The only thing that travels is proof that you paid.</p>
            </div>
            <div className="pic pipe" role="img" aria-label="A coin drops into a funnel, light runs through a glass pipe into a glowing block, and a tap lets GNOT coins fall into a tub" />
            <div className="steps wrap">
              <div className="step"><div className="crop" role="img" aria-label="A coin drops into a funnel" style={{ backgroundPosition: "7% 45%" }} /><div><h3>You pay</h3><p>Send the exact sats from your own wallet. They go straight to the seller’s address.</p></div></div>
              <div className="step"><div className="crop" role="img" aria-label="A glowing block lights up" style={{ backgroundPosition: "51% 70%" }} /><div><h3>Miners confirm it</h3><p>Your payment lands in a Bitcoin block, and more blocks are mined on top of it.</p></div></div>
              <div className="step"><div className="crop" role="img" aria-label="GNOT coins fall from a tap into a tub" style={{ backgroundPosition: "94% 60%" }} /><div><h3>Gno.land releases it</h3><p>A contract there checks the block and the payment, then hands over what you bought. Nobody has to approve it.</p></div></div>
            </div>
          </div>
        </section>

        <section id={SECTIONS.get} className="far full trade">
          <div className="pic market fade" role="img" aria-label="Two gnomes trade a bitcoin for a GNOT coin over an open chest of GNOT" />
          <div className="side wrap">
            <h2>GNOT, straight from a seller</h2>
            <p className="lead">The seller locks it first. You pay, and the market lets it go.</p>
            <a className="go" href="#/bitcoin/"><span>See what’s for sale</span></a>
          </div>
        </section>

        <GnomePicker />

        <section className="far sec stones">
          <div className="heads wrap">
            <h2>Paid in sats, set in stone</h2>
            <div>
              <p className="lead">Leave a line from 1,000 sats. Nobody can edit it later. The ones here are from our testnet.</p>
              <a className="slab" href="#/bitcoin/wall">Write your line</a>
            </div>
          </div>
          <div className="wall-frame">
            <div className="pic wall fade" role="img" aria-label="A mossy stone wall lit by lanterns, with paid messages glowing in the stone. The largest says: Bought 11 GNOT, a gnome and this line with bitcoin today. No bridge, no custodian, just proof of work. 1,035 sats" />
            {/* The empty stone in the picture, "Your line goes here". The button above does the same for a keyboard. */}
            <a className="stone" href="#/bitcoin/wall" tabIndex={-1} aria-hidden="true" />
          </div>
        </section>

        <section id={SECTIONS.proof} className="far sec proof">
          <div className="heads wrap">
            <h2>Four checks before a single drop</h2>
            <p className="lead">Gno.land runs all four, every time. One wrong answer and nothing comes out.</p>
          </div>
          <div className="pic dials fade" role="img" aria-label="Four brass dials on a copper pipe, every needle in the green"><div className="shade" aria-hidden="true" /></div>
          <ol className="checks">
            {["Is the payment real?", "Right address, exact amount?", "Is it in a Bitcoin block?", "Enough mining work on top?"].map((check, i) => (
              <li key={check}><span className="dial" aria-hidden="true" style={{ backgroundPositionX: [-40, -204, -368, -531][i] }} />{check}</li>
            ))}
          </ol>
          <div className="deal wrap">
            <div className="say">
              <h2>This one passed all four</h2>
              <p className="lead">Someone from the Gno.land community paid for 11 GNOT in testnet bitcoin. We had sent 1.5 GNOT for the deposit and fees. The market checked the payment and let the GNOT go by itself.</p>
            </div>
            <div className="receipt">
              <p>Order 7, filled on 17 December 2026</p>
              <p className="amount">11 GNOT</p>
              <dl>
                <div><dt>Paid</dt><dd>1,101 sats</dd></div>
                <div><dt>In</dt><dd>Testnet bitcoin</dd></div>
                <div><dt>Bitcoin block</dt><dd>166,803</dd></div>
                <div><dt>Approved by</dt><dd>Nobody. It was proven.</dd></div>
              </dl>
              {/* Order numbers differ per network, so this one names it. */}
              <a className="slip" href="?network=mainnet#/order/7/watch"><span>Open this order</span></a>
            </div>
          </div>
        </section>

        <section className="far full desk">
          <div className="pic shop fade"><div className="robot soft" aria-hidden="true" /></div>
          <div className="side wrap">
            <p className="limit">50 GNOT</p>
            <h2>The most a robot shopkeeper of ours can lose</h2>
            <p className="lead">We run two, and they sell around the clock. Gno.land caps what each key can spend, so even a stolen key stops there.</p>
            <a className="go" href="#/desk"><span>Try to break it</span></a>
          </div>
        </section>

        <section id={SECTIONS.build} className="far sec build wrap">
          <div className="say">
            <h2>Put a tap in your own app</h2>
            <p className="lead">Any contract on Gno.land can take bitcoin through the same pipe. Ask for the sats, then check that they came.</p>
            <div className="code">
              <pre tabIndex={0} aria-label="Example contract code">{CODE.map(([kind, text], i) => (kind ? <span key={i} className={kind}>{text}</span> : text))}</pre>
              <a className="run" href="#/build">Start building</a>
            </div>
          </div>
          <div className="pic taps" role="img" aria-label="One pipe feeds three taps, each filling its own tub" />
        </section>

        <section className="far ending">
          <div className="pic last fade" role="img" aria-label="A gnome holds up a mug under a tap with one glowing drop about to fall" />
          <div className="closing">
            <h2>The next drop<br />is yours</h2>
            <div className="actions">
              <a className="buy" href="#/bitcoin/">Buy GNOT with BTC</a>
              <a className="go" href="?network=onyx#/gnomes"><span>Get a free testnet gnome</span></a>
            </div>
          </div>
        </section>
      </main>

      <footer className="wrap">
        <p>Live on Gno.land mainnet. Payments can’t be undone, so start small.</p>
        <div><a href="#/relay">Relay</a><a href="#/how">Learn</a><a href="https://github.com/VuBui6667/realm-tap/blob/main/SECURITY.md">Security</a><a href="https://github.com/VuBui6667/realm-tap">Source on GitHub</a></div>
      </footer>
    </div>
  )
}
