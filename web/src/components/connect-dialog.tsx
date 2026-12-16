import { Dialog } from "radix-ui"
import { CopyButton } from "@/components/copy-button"
import { Ext } from "@/components/kit"
import { useRealms } from "@/hooks/use-realms"
import { useWallet } from "@/hooks/use-wallet"
import { ADENA, GNOT_FAUCET } from "@/lib/config"

/** Opens when someone asks for a wallet and this browser has no Adena: how to get it, or what still works. */
export function ConnectDialog() {
  const { missing, closeMissing, connect } = useWallet()
  const { real } = useRealms()
  // An extension installed a moment ago reaches this page only after a reload.
  const retry = () => (window.adena ? connect() : window.location.reload())
  return (
    <Dialog.Root open={missing} onOpenChange={(open) => !open && closeMissing()}>
      {missing && (
        <Dialog.Overlay className="overlay">
          <Dialog.Content className="dialog" aria-describedby={undefined}>
            <div className="desktop-only">
              <div className="stack" style={{ gap: 18 }}>
                <div className="stack tight">
                  <Dialog.Title style={{ fontSize: 22 }}>Connect Adena to continue</Dialog.Title>
                  <p className="quiet">Adena is a free wallet for Gno.land, as a browser extension. It holds your GNOT and gnomes. {real ? "You pay the bitcoin from your own Bitcoin wallet." : "The bitcoin side needs a wallet that supports testnet4, such as Sparrow."}</p>
                </div>
                <ol className="numbered">
                  <li><span><b>Install Adena</b><br /><span className="quiet">From adena.app, then create an account there.</span></span></li>
                  <li><span><b>Get a little GNOT</b><br /><span className="quiet">Buying needs a 1 GNOT deposit, and everything needs a little for gas. {GNOT_FAUCET ? <><Ext href={GNOT_FAUCET} className="link">Get it free</Ext> on the test network.</> : "On the test network it’s free."}</span></span></li>
                  <li><span><b>Come back and reload</b><br /><span className="quiet">You’ll be back where you were.</span></span></li>
                </ol>
                <div className="stack tight">
                  <Ext href={ADENA} className="btn xl full">Get Adena</Ext>
                  <button type="button" className="btn line xl full" onClick={retry}>I have it, connect</button>
                </div>
                <p className="quiet small">Only looking? <a href="#/try" onClick={closeMissing}>Try it with no wallet</a> or <button type="button" className="plain-link" onClick={closeMissing}>go back</button>.</p>
              </div>
            </div>
            <div className="phone-only">
              <div className="stack" style={{ gap: 18 }}>
                <div className="stack tight">
                  <h1 style={{ fontSize: 22 }}>This needs a computer</h1>
                  <p className="quiet">Buying, selling, minting and posting are signed with Adena, a wallet that only runs in desktop browsers. It has no phone app yet.</p>
                </div>
                <div className="stack tight">
                  <CopyButton text={window.location.href} className="xl full">Copy the link for later</CopyButton>
                  <button type="button" className="btn line xl full" onClick={closeMissing}>Keep looking around</button>
                </div>
                <div className="stack tighter" style={{ borderTop: "1px solid var(--border)", paddingTop: 16 }}>
                  <h2>What works on this phone</h2>
                  <p><a href="#/gnomes" onClick={closeMissing}>Get a gnome, we pay for it</a></p>
                  <p><a href="#/try" onClick={closeMissing}>Watch a payment get proven</a></p>
                </div>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      )}
    </Dialog.Root>
  )
}
