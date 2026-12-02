package btcswap

import (
	"chain"
	"chain/banker"
	"encoding/binary"
	"encoding/hex"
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
	uassert.Equal(t, uint64(PayWindow), o.Res.Window) // payment mined by 977787
	if !strings.Contains(Render("order/1"), "exactly 176301027 sats") {
		t.Fatalf("order page misses payment instructions:\n%s", Render("order/1"))
	}

	// The same Bitcoin transaction also pays a taproot output: a second order
	// on that address can be settled by the same transaction.
	const otherAddr = "bc1pz6hzecrfkxysfaskcez7mp70v7wsfld5qa0elkqjduvj6evte06sr7fx7g"
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	id2 := CreateOrder(cross(cur), 151_000_000-1, otherAddr)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	uassert.Equal(t, uint64(151_000_000), Reserve(cross(cur), id2))

	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "not open", func() { CancelOrder(cross(cur), id) })

	// Mined but only 3 confirmations.
	relayTo(cur, 977782)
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
	relayTo(cur, 977800)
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

	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(2_000_000)
	id := CreateOrder(cross(cur), 50_000, pay.address)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	Reserve(cross(cur), id) // after 977800, deadline 977812
	withUgnot(0)

	// A payment mined before the reservation can never settle it.
	uassert.AbortsContains(t, cur, "outside the reservation window", func() {
		Claim(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	})
	uassert.AbortsContains(t, cur, "can still be claimed", func() { Expire(cross(cur), id) })

	uassert.True(t, strings.Contains(OrderJSON(id), `"window":12,"used":0,"blocks_left":12,"expirable":false`))
	relayTo(cur, 977830) // window 12 + 6 confirmations + 12 grace after 977800
	uassert.True(t, strings.Contains(OrderJSON(id), `"used":30,"blocks_left":0,"expirable":true`))
	sellerBefore := balance(seller)
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("anyone")))
	withUgnot(0)
	Expire(cross(cur), id)
	uassert.Equal(t, sellerBefore+1_000_000, balance(seller))
	uassert.Equal(t, "open", GetOrder(id).Status)

	// The second reservation must pay a different amount than the first.
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(1_000_000)
	uassert.Equal(t, uint64(50_002), Reserve(cross(cur), id))
	relayTo(cur, 977840)
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "can still be claimed", func() { Expire(cross(cur), id) })
}

func TestCancelOpenOrder(cur realm, t *testing.T) {
	setClock()
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(3_000_000)
	id := CreateOrder(cross(cur), 10_000, "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")
	testing.SetRealm(testing.NewUserRealm(buyer))
	withUgnot(0)
	uassert.AbortsContains(t, cur, "only the seller", func() { CancelOrder(cross(cur), id) })
	before := balance(seller)
	testing.SetRealm(testing.NewUserRealm(seller))
	withUgnot(0)
	CancelOrder(cross(cur), id)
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
	id := CreateOrder(cross(cur), 20_000, "bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l")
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
		CreateOrder(cross(cur), 20_000, "bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h")
	})
}

func TestJSON(cur realm, t *testing.T) {
	setClock()
	j := OrderJSON(1)
	for _, want := range []string{`"id":1`, `"status":"filled"`, `"filled_tx":"786b63ff`, `"reservation":null`} {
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
	if !strings.Contains(c, `"network":"bitcoin-mainnet"`) || !strings.Contains(c, `"min_confirmations":6`) {
		t.Fatalf("ConfigJSON: %s", c)
	}
}
