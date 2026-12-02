package btcnames

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/realmtap/btcpay"
	"gno.land/r/realmtap/btcrelay"
)

func TestNamePaidInBitcoin(cur realm, t *testing.T) {
	testing.SetContext(testing.Context{Time: time.Unix(1795770000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977760, strings.Join(fixtureHeaders[:15], "")) // up to 977775
	pay := fixtureP2WPKH
	payTo, price = pay.address, pay.sats // the test relay follows mainnet: use the real payment's terms

	alice := testutils.TestAddress("alice")
	testing.SetRealm(testing.NewUserRealm(alice))
	id := Register(cross(cur), "satoshi")
	inv := btcpay.Get(id)
	uassert.Equal(t, "gno.land/r/realmtap/btcnames", inv.MerchantPkg) // the realm, not alice, opened it
	uassert.Equal(t, "name satoshi", inv.Memo)
	_, ok := Owner("satoshi")
	uassert.False(t, ok)

	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("bob")))
	uassert.AbortsContains(t, cur, "someone is paying", func() { Register(cross(cur), "satoshi") })
	uassert.AbortsContains(t, cur, "3 to 20 characters", func() { Register(cross(cur), "Satoshi!") })
	uassert.AbortsContains(t, cur, "3 to 20 characters", func() { Register(cross(cur), "ab") })

	// The payment confirms; anyone submits it to btcpay; the name is alice's with no further call here.
	testing.SetContext(testing.Context{Time: time.Unix(1795780000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977775, strings.Join(fixtureHeaders[15:20], "")) // up to 977780
	btcpay.Pay(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	owner, ok := Owner("satoshi")
	uassert.True(t, ok)
	uassert.Equal(t, alice, owner)
	uassert.AbortsContains(t, cur, "taken", func() { Register(cross(cur), "satoshi") })

	page := Render("")
	for _, want := range []string{"| **satoshi** |", `<gno-form exec="Register">`, "[invoice #" + u64(id) + "]"} {
		if !strings.Contains(page, want) {
			t.Fatalf("page lacks %q:\n%s", want, page)
		}
	}
}
