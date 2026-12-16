package btcwall

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	"gno.land/r/realmtap/btcrelay"
)

func TestWallPaidByRealBitcoinTx(cur realm, t *testing.T) {
	testing.SetContext(testing.Context{Time: time.Unix(1795763900, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977760, strings.Join(fixtureHeaders[:15], "")) // up to 977775

	// The deploy-time PayTo is a testnet4 address; the test relay follows mainnet, so the wall starts closed.
	uassert.True(t, strings.Contains(ConfigJSON(), `"open":false`))
	uassert.AbortsContains(t, cur, "no valid Bitcoin address", func() { Post(cross(cur), "hi", 5_000) })

	pay, other := fixtureP2WPKH, fixtureP2TR
	if err := setPayTo(pay.address); err != nil {
		t.Fatalf("setPayTo: %v", err)
	}
	uassert.True(t, strings.Contains(ConfigJSON(), `"open":true`))

	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("alice")))
	id := Post(cross(cur), "  gm from *bitcoin*\n[link](x)  ", pay.sats)
	uassert.AbortsContains(t, cur, "exact amount; pick another", func() { Post(cross(cur), "copycat", pay.sats) })
	uassert.AbortsContains(t, cur, "1 to 280", func() { Post(cross(cur), " \n ", 5_000) })
	uassert.AbortsContains(t, cur, "1 to 280", func() { Post(cross(cur), strings.Repeat("a", 281), 5_000) })
	uassert.AbortsContains(t, cur, "at least 1,000", func() { Post(cross(cur), "cheap", 999) })
	uassert.AbortsContains(t, cur, "at most 10,000 in real bitcoin", func() { Post(cross(cur), "dear", MaxPostSats+1) })
	uassert.True(t, strings.Contains(ConfigJSON(), `"max_sats":10000`))
	uassert.True(t, strings.Contains(PostsJSON("pending", 10), `"message":"gm from *bitcoin* [link](x)"`))

	testing.SetContext(testing.Context{Time: time.Unix(1795769000, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977775, strings.Join(fixtureHeaders[15:20], "")) // up to 977780: 1 confirmation

	uassert.AbortsContains(t, cur, "exact amount to the wall", func() {
		Confirm(cross(cur), id, other.raw, other.height, other.proof, other.pos)
	})
	Confirm(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	uassert.AbortsContains(t, cur, "not waiting for payment", func() {
		Confirm(cross(cur), id, pay.raw, pay.height, pay.proof, pay.pos)
	})

	// Published: the amount is free again, and an old payment can't publish a newer post.
	id2 := Post(cross(cur), "second", pay.sats)
	uassert.AbortsContains(t, cur, "outside the post's window", func() {
		Confirm(cross(cur), id2, pay.raw, pay.height, pay.proof, pay.pos)
	})

	page := Render("")
	if !strings.Contains(page, `gm from \*bitcoin\* \[link\]\(x\)`) || strings.Contains(page, "> second") {
		t.Fatalf("unexpected wall:\n%s", page)
	}
	for _, want := range []string{`<gno-form exec="Post">`, "| #2 | **" + commas(pay.sats) + " sats** |", "/r/realmtap/btcrelay", "### 1\npaid messages"} {
		if !strings.Contains(page, want) {
			t.Fatalf("wall page lacks %q:\n%s", want, page)
		}
	}
	recent := Recent(5)
	uassert.Equal(t, 1, len(recent))
	uassert.Equal(t, id, recent[0].ID)
	n, paid := Stats()
	uassert.Equal(t, uint64(2), n)
	uassert.Equal(t, uint64(1), paid)
	uassert.Equal(t, "1,234,567", commas(1234567))
	uassert.Equal(t, "999", commas(999))
	uassert.True(t, strings.Contains(PostsJSON("paid", 10), `"id":1,`))
	uassert.True(t, strings.Contains(PostsJSON("paid", 10), `"height":977780`))
	uassert.True(t, strings.Contains(PostsJSON("pending", 10), `"id":2,`))
	uassert.True(t, strings.Contains(ConfigJSON(), `"posts":2,"paid":1`))

	// A post nobody pays expires after its window and grace, and frees its amount.
	id3 := Post(cross(cur), "never paid", 5_000)
	testing.SetContext(testing.Context{Time: time.Unix(1795808700, 0)})
	btcrelay.SubmitHeaders(cross(cur), 977780, strings.Join(fixtureHeaders[20:80], "")) // up to 977840
	uassert.True(t, strings.Contains(PostsJSON("expired", 10), `"id":`+u64(id3)+`,`))
	Post(cross(cur), "reuses the amount", 5_000)

	// Posts made while the relay is behind get longer; far behind, none is taken.
	tipTime := int64(btcrelay.TipTime())
	testing.SetContext(testing.Context{Time: time.Unix(tipTime+2*BlockSpacing, 0)})
	late := Post(cross(cur), "the relay is two blocks behind", 6_000)
	uassert.Equal(t, uint64(PayWindow+2), BlocksLeft(late))
	testing.SetContext(testing.Context{Time: time.Unix(tipTime+MaxRelayLag+1, 0)})
	uassert.AbortsContains(t, cur, "relay is behind", func() { Post(cross(cur), "too late", 7_000) })
}
