package realmtap

import (
	"strings"
	"testing"
)

func TestRender(t *testing.T) {
	page := Render("")
	for _, want := range []string{
		"# Realm Tap",
		`<gno-button href="/r/realmtap/btcrelay" label="Open the relay" variant="outline" />`,
		`<gno-button href="/r/realmtap/btcswap" label="Open the market" variant="outline" />`,
		`<gno-button href="/r/realmtap/btcwall" label="Write on the wall" variant="outline" />`,
		"**0** open orders and **0** settled",
		"(/r/realmtap/btcrelay/v2)",
		"<gno-columns>", "</gno-columns>",
	} {
		if !strings.Contains(page, want) {
			t.Fatalf("page lacks %q:\n%s", want, page)
		}
	}
	if commas(1234567) != "1,234,567" || commas(1000) != "1,000" || commas(999) != "999" || itoa(-1500) != "-1,500" {
		t.Fatal("number formatting")
	}
}
