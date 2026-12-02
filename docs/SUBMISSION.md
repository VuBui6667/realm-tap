# DoraHacks submission (Gnome Tavern) — copy-paste draft

**Project name:** Realm Tap
(No "Gno" prefix, per the hackathon rules.)

**One-liner:** Trade GNOT for bitcoin with no custodian, bridge or oracle — a Bitcoin light
client written in Gno verifies Bitcoin's proof-of-work inside a realm.

**Type:** dApp + realm + package (DeFi / infrastructure)

**Links**
- GitHub: https://github.com/VuBui6667/realm-tap
- Start here (front page on gnoweb, live numbers): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/realmtap/v3
- Web app: https://vubui6667.github.io/realm-tap/
- Demo video: <video URL>
- Live swap (Bitcoin testnet4): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcswap/v5
- Live relay (Bitcoin mainnet, real headers): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/btcrelay/v2
- btcpay, take bitcoin in any realm: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcpay/v3 (integration guide: https://github.com/VuBui6667/realm-tap/blob/main/docs/INTEGRATING.md)
- Example integration, names paid in bitcoin: https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcnames/v3
- Live Bitcoin wall (testnet4, post straight from gnoweb): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcwall/v3
- Live relay (Bitcoin testnet4): https://onyx.testnets.gno.land/r/g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma/testnet4/btcrelay/v2

**Description**

Gno.land has no trustless way to touch Bitcoin. Realm Tap adds one, in Gno, and uses it for
a peer-to-peer GNOT ↔ BTC market.

1. `btcspv` (package) implements what a Bitcoin light client needs: header parsing,
   proof-of-work, Bitcoin Core's difficulty rules for mainnet and testnet4 (BIP94), chain work,
   Merkle proofs, raw transaction parsing and segwit/taproot addresses.
2. `btcrelay` (realm) keeps the best Bitcoin header chain. Anyone may submit headers; the realm
   checks each one and follows the heaviest chain, including reorgs. It is live on Onyx for
   Bitcoin mainnet and testnet4, kept at the tip by an open-source bot.
3. `btcswap` (realm) is the market. A seller locks GNOT and names a Bitcoin address; a buyer
   reserves and pays an exact, reservation-unique amount from any wallet; after 6 confirmations
   (2 on testnet4, counted by work) anyone submits the transaction and its Merkle proof, the realm verifies it against the relay
   and releases the GNOT to the buyer. Deadlines are Bitcoin block heights.
4. `btcinvoice` shows that any realm can accept bitcoin in a few lines, and `btcwall` does it live:
   post a message, pay a few sats from any Bitcoin wallet, and the realm publishes it once the relay
   has the payment confirmed (https://vubui6667.github.io/realm-tap/#/wall).
5. `btcpay` turns that into a service other builders can use: a realm opens an invoice, sends the
   payer to a shared checkout page, and checks `btcpay.IsPaid`. `btcnames` (names paid in
   bitcoin) is a 60-line integration that never touches a Bitcoin transaction itself.

**What makes it Gno-native**
- Readable Go-like consensus code anyone can audit on chain (gnoweb Source tab).
- Cross-realm calls: the swap and the invoice example call the relay directly; the relay's code
  runs under its own authority.
- gnoweb pages rendered by the realms themselves; JSON getters for the web app.
- Storage-deposit aware design: pruning old headers refunds their deposit, so a relay at steady
  state costs only gas. We profiled gas per operation and cut the per-header cost from
  25 M to 16.5 M gas and storage from 7.5 KB to 3.1 KB per header.

**Tested against real Bitcoin data**: mainnet headers across a retarget, 2,117 testnet4 blocks,
real coinbase/legacy/segwit/taproot transactions, and a full swap settled by a real mainnet
payment. 31 Gno tests (incl. a testnet4-config relay test) + 8 bot tests; an independent security review (1 critical, 8 lesser findings, all fixed).

**Security**: see SECURITY.md (SPV assumptions, order cap, stale-relay guard, known limits).

**Team**: <names / handles>
