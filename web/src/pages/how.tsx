import { TriangleAlertIcon } from "lucide-react"
import { useEffect } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ButtonLink } from "@/components/ui/button-link"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { CONFIG, gnowebUrl } from "@/lib/config"
import { cn } from "@/lib/utils"

const SECTIONS = [
  ["swap", "The swap, end to end"],
  ["relay", "What the relay checks"],
  ["work", "Confirmations by work"],
  ["trust", "What you are trusting"],
  ["next", "Beyond Bitcoin"],
] as const

const FLOW = [
  ["Buyer’s wallet", "any Bitcoin wallet", "pays N sats"],
  ["Bitcoin", "testnet4 or mainnet", "headers"],
  ["btcrelay", "realm on Gno.land", "VerifyTx"],
  ["btcswap", "realm on Gno.land", ""],
]

const H2 = "scroll-mt-20 pt-6 text-[22px] font-semibold tracking-tight"

export function HowPage({ section }: { section?: string }) {
  // #/how/work deep-links to a section without clashing with the hash router.
  useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView({ block: "start" })
  }, [section])

  return (
    <div className="mx-auto flex max-w-[1120px] flex-wrap items-start gap-12 pt-6 pb-10">
      <nav aria-labelledby="toc-h" className="sticky top-20 hidden max-w-[220px] flex-[1_1_200px] flex-col gap-1 lg:flex">
        <h2 id="toc-h" className="mb-1.5 ml-3 text-[13px] font-medium text-muted-foreground">On this page</h2>
        {SECTIONS.map(([id, label]) => (
          <ButtonLink key={id} href={`#/how/${id}`} variant="ghost" size="sm"
            className={cn("justify-start", section === id ? "bg-secondary" : "text-muted-foreground")}>
            {label}
          </ButtonLink>
        ))}
        <Separator className="my-3" />
        <ButtonLink href="#/market" variant="outline" size="sm" className="justify-start">Open the market</ButtonLink>
      </nav>

      <article className="flex max-w-[680px] min-w-0 flex-[999_1_560px] flex-col gap-5 text-base leading-[1.65]">
        <h1 className="text-[40px] leading-[1.1] font-semibold tracking-tight text-balance">How a Bitcoin payment settles on Gno.land</h1>
        <p className="text-lg text-muted-foreground">
          Bridges ask you to trust whoever holds the keys. Realm Tap moves that trust into code you can read: a Bitcoin light client, written in Gno, running inside a realm.
        </p>

        <figure className="my-4 flex flex-col gap-4 border-y py-6">
          <div className="flex flex-wrap items-stretch text-[13px] leading-snug">
            {FLOW.map(([name, where, edge]) => (
              <div key={name} className="flex flex-[1_1_140px] items-stretch">
                <Card className="flex-1 gap-0.5 px-3 py-3 shadow-none">
                  <span className="font-medium">{name}</span>
                  <span className="text-xs text-muted-foreground">{where}</span>
                </Card>
                {edge && (
                  <span className="flex min-w-[72px] flex-col items-center justify-center px-2 text-muted-foreground">
                    <span className="text-[11px] whitespace-nowrap">{edge}</span>
                    <span aria-hidden="true">→</span>
                  </span>
                )}
              </div>
            ))}
          </div>
          <figcaption className="text-[13px] text-muted-foreground">The buyer pays on Bitcoin. Headers flow into the relay realm. The swap realm asks the relay, then pays out.</figcaption>
        </figure>

        <h2 id="swap" className={H2}>The swap, end to end</h2>
        <p>
          A seller locks GNOT in the swap realm, with a price in sats and a fresh Bitcoin address. A buyer reserves the order with a small deposit and is given an exact amount: the price plus a few sats that belong to this reservation alone. The buyer pays that amount from any wallet. Once the payment is buried under enough proof-of-work, anyone can submit it, and the realm sends the GNOT to the buyer who reserved.
        </p>

        <h2 id="relay" className={H2}>What the relay checks on every header</h2>
        <p>Anyone may submit Bitcoin block headers. The relay keeps one only if it would pass the same checks Bitcoin Core runs:</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>it links to the block before it;</li>
          <li>it carries exactly the difficulty Bitcoin requires at that height;</li>
          <li>its hash meets that difficulty;</li>
          <li>its timestamp is later than the median of the previous eleven.</li>
        </ul>
        <p>When two branches compete, the one with more total work wins, as it does in Bitcoin.</p>

        <h2 id="work" className={H2}>Why confirmations are counted by work</h2>
        <p>
          Bitcoin’s test network lets a block be mined at minimum difficulty when the previous one is twenty minutes old. A laptop can make one in minutes, so counting blocks would let anyone fake confirmations. The relay counts the proof-of-work on top of a payment instead, so those free blocks add almost nothing.
        </p>

        <h2 id="trust" className={H2}>What you are trusting</h2>
        <p>
          Bitcoin’s proof-of-work, the realm’s code (public, and fixed once deployed), and a starting checkpoint you can compare with any block explorer. You are not trusting a custodian, a multisig, an oracle, or the bot that relays headers: it can delay a payout, never forge one.
        </p>
        <Alert className="border-transparent bg-muted">
          <TriangleAlertIcon />
          <AlertTitle>Capped while unaudited</AlertTitle>
          <AlertDescription>
            A miner with enough hash power could still build a few fake blocks, so each order is capped at 1,000 GNOT. This is hackathon software, unaudited, and its payments use Bitcoin testnet4, whose coins have no value.
          </AlertDescription>
        </Alert>

        <h2 id="next" className={H2}>Beyond Bitcoin</h2>
        <p>
          Bitcoin is the first tap. Any realm can accept bitcoin with the same package today. Next come Bitcoin Cash, Cosmos chains through IBC, and Ethereum once Gno has the cryptography it needs.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <ButtonLink href="#/market">Open the market</ButtonLink>
          <ButtonLink href={gnowebUrl(CONFIG.swap)} target="_blank" rel="noopener noreferrer" variant="outline">Read the realm on gnoweb</ButtonLink>
        </div>
      </article>
    </div>
  )
}
