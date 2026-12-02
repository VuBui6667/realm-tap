package btcinvoice

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/orangetap/btcrelay"
)

func TestInvoicePaidByRealBitcoinTx(cur realm, t *testing.T) {
	testing.SetContext(testing.Context{Time: time.Unix(1795770000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977760, strings.Join(fixtureHeaders[:15], "")) // up to 977775

	pay := fixtureP2WPKH
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("merchant")))
	id := Open(cross(cur), pay.address, pay.sats, "concert | ticket")
	uassert.False(t, IsPaid(id))
	merchant, addr, sats, _ := Terms(id)
	uassert.Equal(t, testutils.TestAddress("merchant"), merchant)
	uassert.Equal(t, pay.address, addr)
	uassert.Equal(t, pay.sats, sats)
	uassert.AbortsContains(t, cur, "below the minimum", func() { Open(cross(cur), pay.address, 0, "free") })

	testing.SetContext(testing.Context{Time: time.Unix(1795780000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977775, strings.Join(fixtureHeaders[15:22], "")) // up to 977782: 3 confirmations
	Pay(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	uassert.True(t, IsPaid(id))
	uassert.AbortsContains(t, cur, "already paid", func() {
		Pay(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	})
	if !strings.Contains(Render(""), "concert / ticket") {
		t.Fatalf("memo not sanitized:\n%s", Render(""))
	}
}
