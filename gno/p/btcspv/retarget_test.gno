package btcspv

import "testing"

// Every difficulty retarget since genesis, recomputed from the real headers
// (fixtures_retarget_test.gno): RequiredBits at each boundary H must return
// exactly the nBits the real block H carries.
func checkAllRetargets(t *testing.T, p Params, rows [][4]uint32, minRetargets int) (changed, clamped, minDiffLast int) {
	t.Helper()
	if len(rows)-1 < minRetargets {
		t.Fatalf("%s: only %d retargets in the fixture", p.Name, len(rows)-1)
	}
	for k := 1; k < len(rows); k++ {
		height := uint64(k) * p.Interval
		first, boundary := rows[k-1], rows[k]
		periodStart, periodBits := first[0], first[1]
		parentTime, parentBits := boundary[2], boundary[3]
		want, newBits, newStart, err := RequiredBits(p, height, parentTime, parentBits, periodBits, periodStart, boundary[0])
		if err != nil {
			t.Fatalf("%s %d: %v", p.Name, height, err)
		}
		if want != boundary[1] {
			t.Fatalf("%s %d: computed %08x, real block has %08x", p.Name, height, want, boundary[1])
		}
		if newBits != want || newStart != boundary[0] {
			t.Fatalf("%s %d: new period state %08x/%d", p.Name, height, newBits, newStart)
		}
		if want != periodBits {
			changed++
		}
		span := int64(parentTime) - int64(periodStart)
		if span < int64(p.TargetTimespan/4) || span > int64(p.TargetTimespan)*4 {
			clamped++
		}
		if parentBits != periodBits {
			minDiffLast++
		}
	}
	return changed, clamped, minDiffLast
}

func TestEveryMainnetRetarget(t *testing.T) {
	p := Mainnet()
	changed, clamped, minDiffLast := checkAllRetargets(t, p, retargetMain, 485)
	// Mainnet has no min-difficulty blocks: the last block of a period
	// always carries the period's bits, and most retargets move them.
	if minDiffLast != 0 || changed < 400 || clamped < 1 {
		t.Fatalf("coverage: %d changed, %d clamped, %d min-difficulty last blocks", changed, clamped, minDiffLast)
	}
	t.Logf("%d mainnet retargets reproduced: %d changed the bits, %d clamped", len(retargetMain)-1, changed, clamped)
}

func TestEveryTestnet4Retarget(t *testing.T) {
	p := Testnet4()
	changed, clamped, minDiffLast := checkAllRetargets(t, p, retargetT4, 82)
	// BIP94 matters only when the period's last block is a min-difficulty
	// block; the real chain has many.
	if minDiffLast < 10 {
		t.Fatalf("coverage: only %d periods end on a min-difficulty block", minDiffLast)
	}
	t.Logf("%d testnet4 retargets reproduced: %d changed the bits, %d clamped, %d after a min-difficulty block", len(retargetT4)-1, changed, clamped, minDiffLast)
}

// Without BIP94 (retargeting from the last block's bits, as before
// testnet4), the real testnet4 chain must disagree somewhere: the fixture
// tells the two rules apart.
func TestTestnet4RetargetsNeedBIP94(t *testing.T) {
	p := Testnet4()
	p.BIP94 = false
	wrong := 0
	for k := 1; k < len(retargetT4); k++ {
		first, boundary := retargetT4[k-1], retargetT4[k]
		want, _, _, err := RequiredBits(p, uint64(k)*p.Interval, boundary[2], boundary[3], first[1], first[0], boundary[0])
		if err != nil || want != boundary[1] {
			wrong++
		}
	}
	if wrong < 10 {
		t.Fatalf("legacy rule matched all but %d testnet4 retargets", wrong)
	}
	t.Logf("without BIP94, %d of %d testnet4 retargets come out wrong", wrong, len(retargetT4)-1)
}
