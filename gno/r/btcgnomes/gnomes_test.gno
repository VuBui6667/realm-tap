package btcgnomes

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/realmtap/btcpay"
	"gno.land/r/realmtap/btcrelay"
)

func TestGnomePaidInBitcoin(cur realm, t *testing.T) {
	testing.SetContext(testing.Context{Time: time.Unix(1795763900, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977760, strings.Join(fixtureHeaders[:15], "")) // up to 977775
	pay := fixtureP2WPKH
	payTo, price = pay.address, pay.sats // the test relay follows mainnet: use the real payment's terms

	alice := testutils.TestAddress("alice")
	testing.SetRealm(testing.NewUserRealm(alice))
	inv := Mint(cross(cur))
	uassert.Equal(t, "gno.land/r/realmtap/btcgnomes", btcpay.Get(inv).MerchantPkg)
	uassert.AbortsContains(t, cur, "already have a gnome waiting", func() { Mint(cross(cur)) })
	uassert.AbortsContains(t, cur, "not paid yet", func() { Claim(cross(cur), inv) })
	m, w := Minted()
	uassert.Equal(t, uint64(1), m) // gnome #1, carried over from the first version
	uassert.Equal(t, uint64(1), w)

	// The payment confirms; anyone submits it to btcpay, then anyone mints: the gnome is alice's.
	testing.SetContext(testing.Context{Time: time.Unix(1795769000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977775, strings.Join(fixtureHeaders[15:20], "")) // up to 977780
	btcpay.Pay(cross(cur), inv, pay.raw, pay.height, pay.proof, pay.pos)
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("bot")))
	uassert.Equal(t, 1, ClaimPaid(cross(cur)))
	uassert.Equal(t, 0, ClaimPaid(cross(cur)))
	uassert.Equal(t, "2", Claim(cross(cur), inv)) // already minted: returns it
	uassert.Equal(t, alice, OwnerOf("2"))
	uassert.Equal(t, int64(1), BalanceOf(alice))
	uassert.Equal(t, int64(2), TotalSupply())
	uassert.Equal(t, address("g1um5fs8rsj2lgrgjj66eg7fzhwm3pgszgqx60vv"), OwnerOf("1"))
	paidTx := btcpay.Get(inv).PaidTx
	uassert.Equal(t, 64, len(paidTx))
	uassert.Equal(t, paidTx, OrderOf(inv).PaidTx)

	// The art comes from the paying transaction, deterministically.
	art := GnomeSVG("2")
	uassert.True(t, strings.HasPrefix(art, "<svg") && strings.HasSuffix(art, "</svg>"))
	uassert.Equal(t, art, svg("2", paidTx))
	uassert.NotEqual(t, art, svg("3", paidTx))

	// GRC-721: alice transfers her gnome; bob can't take it back.
	bob := testutils.TestAddress("bob")
	testing.SetRealm(testing.NewUserRealm(alice))
	TransferFrom(cross(cur), alice, bob, "2")
	uassert.Equal(t, bob, OwnerOf("2"))
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("mallory")))
	uassert.AbortsContains(t, cur, "", func() { TransferFrom(cross(cur), bob, testutils.TestAddress("mallory"), "2") })
	uassert.Equal(t, bob, OwnerOf("2"))

	// Alice can mint again now that her first gnome is paid.
	testing.SetRealm(testing.NewUserRealm(alice))
	inv2 := Mint(cross(cur))
	uassert.NotEqual(t, inv, inv2)

	page := Render("")
	for _, want := range []string{"**2** of 210 minted", `<gno-form exec="Mint">`, "(" + renders() + "2-s.png)](:2)", "[pay](" + payPage(), commas(price) + " sats** each"} {
		if !strings.Contains(page, want) {
			t.Fatalf("page lacks %q:\n%s", want, page)
		}
	}
	one := Render("2")
	for _, want := range []string{paidTx, bob.String(), "- **Paid with:** ", "(" + renders() + "2.png)", "data:image/svg+xml;base64,", " sats in Bitcoin block ", "https://mempool.space/tx/" + paidTx, "SATGNOME #2"} {
		if !strings.Contains(one, want) {
			t.Fatalf("gnome page lacks %q:\n%s", want, one)
		}
	}
	if strings.Contains(one, "Carried over") || !strings.Contains(Render("1"), "> [!NOTE] Carried over") {
		t.Fatal("only carried gnomes explain where they came from")
	}
	uassert.True(t, strings.Contains(GnomesJSON(10), `"id":"1"`))
	uassert.True(t, strings.Contains(GnomesJSON(10), `"id":"2"`))
	uassert.True(t, strings.Contains(ConfigJSON(), `"minted":2,"waiting":1`))
}
