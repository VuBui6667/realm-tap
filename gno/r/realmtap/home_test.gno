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
		"No orders on this version of the swap yet",
		"No paid messages on this version yet.",
		"**0** of 0 invoices paid",
		`<gno-button href="/r/realmtap/btcgnomes" label="See the gnomes" variant="outline" />`,
		"[github.com/VuBui6667/realm-tap](https://github.com/VuBui6667/realm-tap)",
		"[Bitcoin mainnet](/r/realmtap/btcrelay/v2)",
		"(/r/realmtap/btcrelay/v2)",
		"<gno-columns>", "</gno-columns>",
		"## Everything, live on Onyx",
	} {
		if !strings.Contains(page, want) {
			t.Fatalf("page lacks %q:\n%s", want, page)
		}
	}
	if strings.Contains(page, "whose coins have no value") {
		t.Fatal("a relay on Bitcoin mainnet must not call its coins worthless")
	}
	if commas(1234567) != "1,234,567" || commas(1000) != "1,000" || commas(999) != "999" || itoa(-1500) != "-1,500" {
		t.Fatal("number formatting")
	}
}
