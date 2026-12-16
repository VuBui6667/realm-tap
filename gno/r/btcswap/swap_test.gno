package btcswap

import (
	"chain"
	"chain/banker"
	"encoding/binary"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/realmtap/btcrelay"
)

const checkpoint = 977760

var (
	pkgAddr = chain.PackageAddress("gno.land/r/realmtap/btcswap")
	seller  = testutils.TestAddress("seller")
	buyer   = testutils.TestAddress("buyer")
	relayed = uint64(checkpoint) // highest header given to the relay in these tests
)

func setClock() {
	clockAt(int64(headerTime(relayed)) + 60)
}

func clockAt(unix int64) {
	testing.SetContext(testing.Context{Time: time.Unix(unix, 0)})
}

// headerTime reads the timestamp of fixture header at height (the checkpoint's is fixed).
func headerTime(height uint64) uint32 {
	if height == checkpoint {
		return 1795756640 // block 977760
	}
	raw, _ := hex.DecodeString(fixtureHeaders[height-checkpoint-1])
	return binary.LittleEndian.Uint32(raw[68:72])
}

// headerHash is the hash of the block at height, read from the header after it.
func headerHash(height uint64) string {
	raw, _ := hex.DecodeString(fixtureHeaders[height-checkpoint][8:72])
	for i, j := 0, len(raw)-1; i < j; i, j = i+1, j-1 {
		raw[i], raw[j] = raw[j], raw[i]
	}
	return hex.EncodeToString(raw)
}

// relayTo submits fixture headers up to height, with the chain clock just
// after the last header (as if the relay bot ran on time).
func relayTo(cur realm, height uint64) {
	if height <= relayed {
		return
	}
	clockAt(int64(headerTime(height)) + 60)
	from := relayed + 1
	hex := strings.Join(fixtureHeaders[from-checkpoint-1:height-checkpoint], "")
	btcrelay.SubmitHeaders(cross(cur), relayed, hex)
	relayed = height
}

// withUgnot sets the ugnot attached to the next call and credits the realm with
// it, as the chain would. (testing.SetRealm must be called in the test body
// itself: it only applies to the frame that calls it.)
func withUgnot(ugnot int64) {
	if ugnot > 0 {
		coins := chain.Coins{{Denom: "ugnot", Amount: ugnot}}
		testing.SetOriginSend(coins)
		testing.IssueCoins(pkgAddr, coins)
	} else {
		testing.SetOriginSend(nil)
	}
}

func balance(addr address) int64 {
	return banker.NewReadonlyBanker().GetCoins(addr).AmountOf("ugnot")
}

func TestFullSwapWithRealBitcoinPayment(cur realm, t *testing.T) {
	setClock()
	relayTo(cur, 977775) // the payment (block 977780) is not mined yet

	pay := fixtureP2WPKH
	// The seller asks one sat less than the real payment: the first
	// reservation adds 1 sat, so the real transaction is the exact amount.
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(10_000_000)
	id := CreateOrder(cross(cur), pay.sats-1, pay.address)
	uassert.Equal(t, uint64(1), id)

	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(5_000_000)
	uassert.AbortsContains(t, cur, "already used", func() {
		CreateOrder(cross(cur), 5_000, pay.address)
	})

	uassert.Equal(t, int64(1_000_000), DepositFor(id))
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(999_999)
	uassert.AbortsContains(t, cur, "exactly the required ugnot", func() { Reserve(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(1_000_000)
	uassert.AbortsContains(t, cur, "cannot reserve their own order", func() { Reserve(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	sats := Reserve(cross(cur), id)
	uassert.Equal(t, pay.sats, sats)
	o := GetOrder(id)
	uassert.Equal(t, "reserved", o.Status)
	uassert.Equal(t, uint64(977775), o.Res.After)
	uassert.Equal(t, uint64(PayWindow), o.Res.Window) // payment mined by 977799
	if !strings.Contains(Render("order/1"), "exactly 5265 sats") {
		t.Fatalf("order page misses payment instructions:\n%s", Render("order/1"))
	}

	// The same Bitcoin transaction also pays a taproot output: a second order
	// on that address can be settled by the same transaction.
	const otherAddr = "bc1pa8xrr790r30fuw6dhnmf736vpcvk5qedz4y9e65f4fazglaucvrsaffwkl"
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	id2 := CreateOrder(cross(cur), 8_060-1, otherAddr)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	uassert.Equal(t, uint64(8_060), Reserve(cross(cur), id2))

	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "not open", func() { CancelOrder(cross(cur), id) })

	// Mined but only 1 confirmation.
	relayTo(cur, 977780)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "not confirmed", func() {
		Claim(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	})
	// A real transaction in the right block that pays someone else.
	other := fixtureP2TR
	uassert.AbortsContains(t, cur, "exact amount", func() {
		Claim(cross(cur), id, other.raw, other.height, other.proof, other.pos)
	})
	// Right transaction, wrong Merkle position.
	relayTo(cur, 977781)
	uassert.AbortsContains(t, cur, "not confirmed", func() {
		Claim(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos+1)
	})

	// Anyone may submit the proof; the GNOT goes to the reserving buyer.
	before := balance(buyer)
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("helper")))
	withUgnot(0)
	Claim(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	uassert.Equal(t, before+11_000_000, balance(buyer))
	o = GetOrder(id)
	uassert.Equal(t, "filled", o.Status)
	if !strings.Contains(Render(""), "filled") || !strings.Contains(Render("order/1"), o.FilledTx) {
		t.Fatal("render misses the filled order")
	}
	uassert.AbortsContains(t, cur, "no active reservation", func() {
		Claim(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	})

	// Same transaction, second order: allowed (one payment per order address).
	before = balance(buyer)
	Claim(cross(cur), id2, pay.raw, pay.height, pay.proof, pay.pos)
	uassert.Equal(t, before+3_000_000, balance(buyer))
	uassert.Equal(t, "filled", GetOrder(id2).Status)
}

func TestReservationExpiresAndOrderCancels(cur realm, t *testing.T) {
	setClock()
	relayTo(cur, 977800)
	pay := fixtureP2TR
	lockedBefore := locked

	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	id := CreateOrder(cross(cur), 4_000, pay.address)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	Reserve(cross(cur), id) // after 977800, deadline 977824
	withUgnot(0)

	// A payment mined before the reservation can never settle it.
	uassert.AbortsContains(t, cur, "outside the reservation window", func() {
		Claim(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	})
	uassert.AbortsContains(t, cur, "can still be claimed", func() { Expire(cross(cur), id) })

	uassert.True(t, strings.Contains(OrderJSON(id), `"window":24,"used":0,"blocks_left":24,"expirable":false`))
	relayTo(cur, 977849) // one block short of window 24 + 2 confirmations + 24 grace after 977800
	uassert.True(t, strings.Contains(OrderJSON(id), `"used":49,"blocks_left":0,"expirable":false`))
	uassert.True(t, strings.Contains(OrderJSON(id), `"deadline":977824,`)) // a later payment must not look in time
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("anyone")))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "can still be claimed", func() { Expire(cross(cur), id) })
	relayTo(cur, 977850)
	uassert.True(t, strings.Contains(OrderJSON(id), `"used":50,"blocks_left":0,"expirable":true`))
	sellerBefore := balance(seller)
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("anyone")))
	withUgnot(0)
	Expire(cross(cur), id)
	uassert.Equal(t, sellerBefore+1_000_000, balance(seller))
	uassert.Equal(t, "open", GetOrder(id).Status)
	uassert.Equal(t, lockedBefore+2_000_000, locked) // the seller's GNOT is still in the order
	uassert.False(t, reservedIDs.Has(idKey(id)))

	// The second reservation must pay a different amount than the first.
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	uassert.Equal(t, uint64(4_002), Reserve(cross(cur), id))
	relayTo(cur, 977860)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "can still be claimed", func() { Expire(cross(cur), id) })
}

func TestCancelOpenOrder(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(3_000_000)
	id := CreateOrder(cross(cur), 10_000, "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3")
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "only the seller", func() { CancelOrder(cross(cur), id) })
	before, lockedBefore := balance(seller), locked
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(0)
	CancelOrder(cross(cur), id)
	uassert.Equal(t, lockedBefore-3_000_000, locked)
	uassert.Equal(t, before+3_000_000, balance(seller))
	uassert.Equal(t, "cancelled", GetOrder(id).Status)
}

func TestCreateOrderRejects(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(999_999)
	uassert.AbortsContains(t, cur, "below the minimum size", func() {
		CreateOrder(cross(cur), 10_000, "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq")
	})
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(1_000_000)
	uassert.AbortsContains(t, cur, "price below", func() {
		CreateOrder(cross(cur), 999, "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq")
	})
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(1_000_000)
	uassert.AbortsContains(t, cur, "another network", func() {
		CreateOrder(cross(cur), 10_000, "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx")
	})
}

func TestReserveRefusedWhileRelayStale(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	id := CreateOrder(cross(cur), 9_000, "bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l")
	clockAt(int64(headerTime(relayed)) + MaxRelayLag + 1)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	uassert.AbortsContains(t, cur, "relay is behind", func() { Reserve(cross(cur), id) })
	clockAt(int64(headerTime(relayed)) + MaxRelayLag - 1)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	Reserve(cross(cur), id)
	// The window is extended by the relay's lag in blocks (MaxRelayLag-1 s = 17 blocks).
	uassert.Equal(t, uint64(PayWindow+17), GetOrder(id).Res.Window)

	// Coins attached to calls that never pay them out are refused.
	withUgnot(5)
	uassert.AbortsContains(t, cur, "takes no coins", func() { Expire(cross(cur), id) })
	withUgnot(0)
}

func TestPriceTooLarge(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	uassert.AbortsContains(t, cur, "price above the maximum", func() {
		CreateOrder(cross(cur), MaxPriceSats+1, "bc1qnv5luf8mav8263sxfa4fdr3m6kws74n0yfzzrx")
	})
}

func TestOrderTooLarge(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(MaxOrderUgnot + 1)
	uassert.AbortsContains(t, cur, "above the maximum", func() {
		CreateOrder(cross(cur), 9_000, "bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h")
	})
}

// What a bug here could lose is bounded by the GNOT in all orders together.
func TestLockedCap(cur realm, t *testing.T) {
	setClock()
	// Filled and cancelled orders no longer count: what is left are the open and the reserved ones.
	var want int64
	for id := uint64(1); id <= nextID; id++ {
		if o := GetOrder(id); o.Status == "open" || o.Status == "reserved" {
			want += o.Amount
		}
	}
	uassert.Equal(t, want, locked)

	saved := locked
	locked = MaxLockedUgnot - 1_999_999
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	uassert.AbortsContains(t, cur, "holds as much GNOT as it may", func() {
		CreateOrder(cross(cur), 9_000, "bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h")
	})
	locked = saved
}

// A payment mined in the last block of the window settles; one mined a block later never does.
func TestPaymentAtTheEdgeOfTheWindow(cur realm, t *testing.T) {
	setClock()
	pay := fixtureP2WPKH
	const window = 12 // the fixtures start 20 blocks before the payment
	for _, c := range []struct {
		after    uint64
		ok, late bool
	}{{pay.height - window, true, false}, {pay.height - window - 1, false, true}} {
		hash := headerHash(c.after)
		ok, late := checkPaid("fa6d7823774a112b85c3b90602d8e764862fb9cf57dcad6b027e654d32d96ab5", pay.height, pay.proof, pay.pos, c.after, hash, window, MinConfirmations)
		uassert.Equal(t, c.ok, ok)
		uassert.Equal(t, c.late, late)
	}
}

// Whoever looks for a payment compares addresses as text, and explorers show them in lower case.
func TestAddressIsKeptInLowerCase(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(1_000_000)
	id := CreateOrder(cross(cur), 1_000, "BC1P5CYXNUXMEUWUVKWFEM96LQZSZD02N6XDCJRS20CAC6YQJJWUDPXQKEDRCR")
	uassert.Equal(t, "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr", GetOrder(id).BTCAddress)
	withUgnot(1_000_000)
	uassert.AbortsContains(t, cur, "already used", func() {
		CreateOrder(cross(cur), 1_000, "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr")
	})
}

// Valid addresses that wallets refuse, or whose coins anyone could take.
func TestOddWitnessVersionsRefused(cur realm, t *testing.T) {
	for _, a := range []string{
		"bc1pfeessrawgf",                       // pay-to-anchor: version 1 with 2 bytes
		"BC1SW50QGDZ25J",                       // version 16
		"bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs", // version 2
	} {
		testing.SetRealm(testing.NewUserRealm(seller))
		withUgnot(1_000_000)
		uassert.AbortsContains(t, cur, "that any wallet can pay", func() { CreateOrder(cross(cur), 1_000, a) })
	}
}

// A reserved order stays in reach of the bot however many came after it, page by page.
func TestPages(t *testing.T) {
	ids := func(s string) (out []string) {
		for _, p := range strings.Split(s, `{"id":`)[1:] {
			out = append(out, p[:strings.Index(p, ",")])
		}
		return
	}
	for _, status := range []string{"", "open", "reserved", "filled"} {
		all := ids(OrdersJSON(status, 100))
		var paged []string
		for before := uint64(0); ; {
			page := ids(OrdersBeforeJSON(status, before, 2))
			if len(page) == 0 || len(paged) > len(all) { // the second: a page that repeats itself would never end
				break
			}
			paged = append(paged, page...)
			n, _ := strconv.Atoi(page[len(page)-1])
			before = uint64(n)
		}
		uassert.Equal(t, strings.Join(all, ","), strings.Join(paged, ","))
	}
	n := 0
	for id := uint64(1); id <= nextID; id++ {
		if GetOrder(id).Status == "reserved" {
			n++
		}
	}
	uassert.Equal(t, n, reservedIDs.Size())
	uassert.Equal(t, n, len(ids(OrdersJSON("reserved", 100))))
}

// Which rules apply hangs on the relay's network alone, and only testnet4 gets the loose ones.
func TestRulesPerNetwork(t *testing.T) {
	test, real := rulesFor("bitcoin-testnet4"), rulesFor("bitcoin-mainnet")
	uassert.Equal(t, uint64(TestnetPayWindow), test.payWindow)
	uassert.Equal(t, uint64(TestnetClaimGrace), test.grace)
	uassert.Equal(t, uint64(TestnetMaxPriceSats), test.maxPriceSats)
	uassert.Equal(t, int64(TestnetMaxOrderUgnot), test.maxOrder)
	uassert.Equal(t, uint64(MaxPriceSats), real.maxPriceSats)
	uassert.Equal(t, int64(MaxOrderUgnot), real.maxOrder)
	uassert.Equal(t, int64(MaxLockedUgnot), real.maxLocked)
	uassert.Equal(t, uint64(MaxPriceSats), rulesFor("").maxPriceSats)

	// A reservation must end before the relay (72 blocks in networks/mainnet-gnoland) drops its blocks.
	uassert.True(t, real.payWindow+MaxRelayLag/BlockSpacing+real.minConf+real.grace < 72)
}

func TestJSON(cur realm, t *testing.T) {
	setClock()
	j := OrderJSON(1)
	for _, want := range []string{`"id":1`, `"status":"filled"`, `"filled_tx":"fa6d7823`, `"reservation":null`} {
		if !strings.Contains(j, want) {
			t.Fatalf("OrderJSON(1) misses %s: %s", want, j)
		}
	}
	if OrderJSON(999) != "null" {
		t.Fatal("missing order should be null")
	}
	all := OrdersJSON("", 100)
	if !strings.HasPrefix(all, "[{") || !strings.Contains(all, `"status":"reserved"`) {
		t.Fatalf("OrdersJSON: %s", all)
	}
	if strings.Contains(OrdersJSON("filled", 100), `"status":"open"`) {
		t.Fatal("status filter ignored")
	}
	c := ConfigJSON()
	// Reserved now: order 3 (expiry test, re-reserved) and order 5 (stale-relay test), 2 GNOT each.
	if !strings.Contains(c, `"reserved_ugnot":4000000`) {
		t.Fatalf("reserved total: %s", c)
	}
	if !strings.Contains(c, `"network":"bitcoin-mainnet"`) || !strings.Contains(c, `"min_confirmations":2,"pay_window":24,"claim_grace":24`) ||
		!strings.Contains(c, `"max_price_sats":10000`) || !strings.Contains(c, `"max_locked_ugnot":5000000000`) {
		t.Fatalf("ConfigJSON: %s", c)
	}
}
