package btcpay

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/realmtap/btcrelay"
)

func TestInvoicePaidByRealBitcoinTx(cur realm, t *testing.T) {
	testing.SetContext(testing.Context{Time: time.Unix(1795759400, 0)}) // just after block 977767
	pay, other := fixtureP2WPKH, fixtureP2TR

	// An invoice opened 13 blocks before its payment's block: the payment comes too late.
	btcrelay.SubmitHeaders(cross(cur), 977760, strings.Join(fixtureHeaders[:7], "")) // up to 977767
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/late"))
	late := Open(cross(cur), other.address, other.sats, "late", 1)
	uassert.Equal(t, uint64(PayWindow), BlocksLeft(late))
	testing.SetContext(testing.Context{Time: time.Unix(1795763900, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977767, strings.Join(fixtureHeaders[7:15], "")) // up to 977775
	uassert.Equal(t, uint64(PayWindow-8), BlocksLeft(late))

	// A realm opens an invoice: it is recorded as the merchant, with its package path.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/shop"))
	id := Open(cross(cur), pay.address, pay.sats, "  ticket | row A\n", 1)
	inv := Get(id)
	uassert.Equal(t, "gno.land/r/test/shop", inv.MerchantPkg)
	uassert.Equal(t, "ticket | row A", inv.Memo)
	uassert.Equal(t, pay.sats, inv.Sats)
	uassert.Equal(t, "open", Status(id))

	// Amounts are unique per merchant: a person opening an invoice to the same address for the same
	// amount gets that amount; her second one gets one sat more.
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("alice")))
	uassert.Equal(t, pay.sats, Get(Open(cross(cur), pay.address, pay.sats, "", 1)).Sats)
	id2 := Open(cross(cur), pay.address, pay.sats, "", 1)
	uassert.Equal(t, pay.sats+1, Get(id2).Sats)
	uassert.Equal(t, "", Get(id2).MerchantPkg)
	merchant, addr, sats, paid := Terms(id2)
	uassert.Equal(t, testutils.TestAddress("alice"), merchant)
	uassert.Equal(t, pay.address, addr)
	uassert.Equal(t, pay.sats+1, sats)
	uassert.Equal(t, "", paid)

	uassert.AbortsContains(t, cur, "at least 1,000", func() { Open(cross(cur), pay.address, 999, "", 1) })
	uassert.AbortsContains(t, cur, "at most 10,000 in real bitcoin", func() { Open(cross(cur), pay.address, MaxInvoiceSats+1, "", 1) })
	uassert.AbortsContains(t, cur, "between 1 and 6", func() { Open(cross(cur), pay.address, 5_000, "", 7) })
	uassert.AbortsContains(t, cur, "at most 140", func() { Open(cross(cur), pay.address, 5_000, strings.Repeat("m", 141), 1) })

	// Before the payment's block reaches the relay, it can't be verified.
	uassert.False(t, IsPaid(id))
	testing.SetContext(testing.Context{Time: time.Unix(1795769000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977775, strings.Join(fixtureHeaders[15:20], "")) // up to 977780: 1 confirmation

	uassert.AbortsContains(t, cur, "exact amount", func() { Pay(cross(cur), id, other.raw, other.height, other.proof, other.pos) })
	uassert.Equal(t, uint64(0), BlocksLeft(late))
	uassert.Equal(t, "open", Status(late)) // past its window, still in the claim grace
	uassert.AbortsContains(t, cur, "outside the invoice's window", func() {
		Pay(cross(cur), late, other.raw, other.height, other.proof, other.pos)
	})
	uassert.AbortsContains(t, cur, "exact amount", func() { Pay(cross(cur), id2, pay.raw, pay.height, pay.proof, pay.pos) })
	Pay(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	uassert.True(t, IsPaid(id))
	uassert.Equal(t, "paid", Status(id))
	uassert.Equal(t, uint64(977780), Get(id).PaidHeight)
	uassert.Equal(t, uint64(PayWindow-5), BlocksLeft(id2)) // opened at 977775, tip 977780
	uassert.AbortsContains(t, cur, "not waiting", func() { Pay(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos) })

	// The paid amount is free again for the shop; an old payment can't settle a newer invoice.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/shop"))
	id3 := Open(cross(cur), pay.address, pay.sats, "again", 1)
	uassert.Equal(t, pay.sats, Get(id3).Sats)
	uassert.AbortsContains(t, cur, "outside the invoice's window", func() {
		Pay(cross(cur), id3, pay.raw, pay.height, pay.proof, pay.pos)
	})

	uassert.True(t, strings.Contains(InvoiceJSON(id), `"status":"paid"`))
	uassert.True(t, strings.Contains(InvoiceJSON(id), `"merchant_pkg":"gno.land/r/test/shop"`))
	uassert.Equal(t, "null", InvoiceJSON(999))
	uassert.True(t, strings.Contains(InvoicesJSON("open", 10), `"id":3,`))
	uassert.True(t, strings.Contains(ConfigJSON(), `"invoices":5,"paid":1`))

	page := Render("")
	for _, want := range []string{"btcpay.Open(cross(cur)", "| [#2](:2) | [`/r/test/shop`](/r/test/shop) | ticket / row A |", "paid |"} {
		if !strings.Contains(page, want) {
			t.Fatalf("overview lacks %q:\n%s", want, page)
		}
	}
	if detail := Render("4"); !strings.Contains(detail, "Pay exactly **"+commas(pay.sats+1)+" sats**") {
		t.Fatalf("invoice page:\n%s", detail)
	}

	// Unpaid invoices expire after their window and grace, and free their amount.
	testing.SetContext(testing.Context{Time: time.Unix(1795808700, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977780, strings.Join(fixtureHeaders[20:80], "")) // up to 977840
	uassert.Equal(t, "expired", Status(id2))
	id4 := Open(cross(cur), pay.address, pay.sats+1, "", 1)
	uassert.Equal(t, pay.sats+1, Get(id4).Sats)
	o, p := Stats()
	uassert.Equal(t, uint64(6), o)
	uassert.Equal(t, uint64(1), p)
}

// Anyone can open invoices to any address. A stranger filling every amount slot of a merchant's
// address must not stop that merchant from opening its own invoices. (Runs after the test above,
// on its relay state.)
func TestStrangerCannotExhaustAMerchantsAmounts(cur realm, t *testing.T) {
	addr := fixtureP2TR.address
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("mallory")))
	for i := 0; i <= MaxBump; i++ {
		Open(cross(cur), addr, 9_000, "", 1)
	}
	uassert.AbortsContains(t, cur, "too many open invoices", func() { Open(cross(cur), addr, 9_000, "", 1) })

	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/shop2"))
	id := Open(cross(cur), addr, 9_000, "", 1)
	uassert.Equal(t, uint64(9_000), Get(id).Sats)
	uassert.Equal(t, uint64(9_001), Get(Open(cross(cur), addr, 9_000, "", 1)).Sats) // its own invoices stay unique
}

// If the block a window opened at leaves the best chain (here: a hash the relay never had), the
// window counts heights instead of work, so forcing such a reorg never lengthens it.
func TestLostWindowStartCountsHeights(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/shop3"))
	id := Open(cross(cur), fixtureP2TR.address, 7_000, "", 1)
	inv := mustGet(id)
	tip, _ := btcrelay.Tip()
	uassert.Equal(t, uint64(PayWindow), BlocksLeft(id))
	inv.afterHash = "0000000000000000000000000000000000000000000000000000000000000000"
	inv.After = tip - 5 // as if opened 5 blocks ago, at a block that is gone
	uassert.Equal(t, uint64(PayWindow-5), BlocksLeft(id))
	inv.After = tip - (PayWindow + ClaimGrace + 1)
	uassert.Equal(t, "expired", Status(id))
}

// An invoice opened while the relay is behind gets the blocks it is behind on top of its window, and
// none opens while the relay is far behind: a payment made at once could be mined too late.
func TestRelayLagLengthensTheWindow(cur realm, t *testing.T) {
	tipTime := int64(btcrelay.TipTime())
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/shop4"))
	for _, c := range []struct {
		lag    int64
		window uint64
	}{{-60, PayWindow}, {BlockSpacing - 1, PayWindow}, {BlockSpacing, PayWindow + 1}, {MaxRelayLag, PayWindow + 18}} {
		testing.SetContext(testing.Context{Time: time.Unix(tipTime+c.lag, 0)})
		testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/shop4"))
		id := Open(cross(cur), fixtureP2TR.address, 6_000, "", 1)
		uassert.Equal(t, c.window, Get(id).Window)
		uassert.Equal(t, c.window, BlocksLeft(id))
		uassert.True(t, strings.Contains(InvoiceJSON(id), `"window":`+u64(c.window)+`,`))
	}
	testing.SetContext(testing.Context{Time: time.Unix(tipTime+MaxRelayLag+1, 0)})
	uassert.AbortsContains(t, cur, "relay is behind", func() { Open(cross(cur), fixtureP2TR.address, 6_000, "", 1) })
}
