package btcspv

import "testing"

// Walk a full real testnet4 period, its BIP94 retarget and 100 more blocks:
// RequiredBits must predict every block's nBits from its parent alone.
func TestTestnet4RequiredBitsMatchesRealChain(t *testing.T) {
	p := Testnet4()
	periodBits, periodStart := t4Blocks[0][1], t4Blocks[0][0]
	minDiff, retargets := 0, 0
	for i := 1; i < len(t4Blocks); i++ {
		height := uint64(t4Start + i)
		parent, cur := t4Blocks[i-1], t4Blocks[i]
		want, pb, ps, err := RequiredBits(p, height, parent[0], parent[1], periodBits, periodStart, cur[0])
		if err != nil {
			t.Fatalf("%d: %v", height, err)
		}
		if want != cur[1] {
			t.Fatalf("%d: required %08x, real block has %08x", height, want, cur[1])
		}
		if want == p.PowLimitBits {
			minDiff++
		}
		if height%p.Interval == 0 {
			retargets++
		}
		periodBits, periodStart = pb, ps
	}
	if minDiff < 1000 || retargets != 1 {
		t.Fatalf("coverage: %d min-difficulty blocks, %d retargets", minDiff, retargets)
	}
}

func TestTestnet4RetargetIgnoresLastBlockBits(t *testing.T) {
	// Without BIP94 the retarget would start from the last block, here a
	// min-difficulty block, and produce a different (wrong) target.
	p := Testnet4()
	first, last := t4Blocks[0], t4Blocks[2015]
	if last[1] != p.PowLimitBits {
		t.Skip("fixture's last block is not min-difficulty")
	}
	noBIP94 := p
	noBIP94.BIP94 = false
	wrong, _, _, _ := RequiredBits(noBIP94, t4Start+2016, last[0], last[1], first[1], first[0], t4Blocks[2016][0])
	right, _, _, _ := RequiredBits(p, t4Start+2016, last[0], last[1], first[1], first[0], t4Blocks[2016][0])
	if right != t4Blocks[2016][1] || wrong == right {
		t.Fatalf("BIP94 %08x, without %08x, real %08x", right, wrong, t4Blocks[2016][1])
	}
}

func TestTestnet4Timewarp(t *testing.T) {
	p := Testnet4()
	_, _, _, err := RequiredBits(p, t4Start+2016, 1_800_000_000, 0x1902a986, 0x1902a986, 1_798_000_000, 1_800_000_000-601)
	if err != ErrTimewarp {
		t.Fatalf("want ErrTimewarp, got %v", err)
	}
	_, _, _, err = RequiredBits(p, t4Start+2016, 1_800_000_000, 0x1902a986, 0x1902a986, 1_798_000_000, 1_800_000_000-600)
	if err != nil {
		t.Fatalf("600 s earlier is allowed: %v", err)
	}
}

func TestTestnet4RawHeadersPoW(t *testing.T) {
	p := Testnet4()
	for height, raw := range t4Raw {
		h, err := ParseHeader(mustRaw(t, raw))
		if err != nil {
			t.Fatal(err)
		}
		if err := CheckProofOfWork(h, p); err != nil {
			t.Fatalf("%d: %v", height, err)
		}
		if h.Bits != t4Blocks[height-t4Start][1] || h.Time != t4Blocks[height-t4Start][0] {
			t.Fatalf("%d: raw header disagrees with fixture table", height)
		}
	}
}

func TestMainnetRequiredBitsUnchanged(t *testing.T) {
	// On mainnet a block dated long after its parent still carries the period's bits.
	p := Mainnet()
	want, _, _, err := RequiredBits(p, 977761, 1_796_000_000, 0x1701f0a3, 0x1701f0a3, 1_795_900_000, 1_796_000_000+7200)
	if err != nil || want != 0x1701f0a3 {
		t.Fatalf("mainnet: %08x %v", want, err)
	}
}

func TestTestnet4Address(t *testing.T) {
	// BIP-173 testnet vector.
	s, err := AddressScript("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", Testnet4())
	if err != nil || len(s) != 22 || s[0] != 0x00 || s[1] != 0x14 {
		t.Fatalf("testnet address: %x %v", s, err)
	}
	if _, err := AddressScript("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", Testnet4()); err != ErrAddressNetwork {
		t.Fatalf("mainnet address on testnet4: %v", err)
	}
}
