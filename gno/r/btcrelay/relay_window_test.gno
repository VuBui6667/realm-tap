package btcrelay

import (
	"encoding/binary"
	"encoding/hex"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/uassert/v0"
	u256 "gno.land/p/onbloc/uint256/v0"
	btcspv "gno.land/p/realmtap/btcspv"
)

// Tests of each rule SubmitHeaders and VerifyTx enforce, on the real headers
// in fixtures_long_test.gno. Realm state is shared between tests, and this
// file runs after relay_test.gno, so every test starts from whatever tip the
// previous ones left and extends it as needed.

// longHeader returns the real header at height (checkpointHeight < height).
func longHeader(height uint64) string {
	return fixtureLong[height-checkpointHeight-1]
}

func longParsed(t *testing.T, height uint64) btcspv.Header {
	raw, _ := hex.DecodeString(longHeader(height))
	h, err := btcspv.ParseHeader(raw)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

// extendTo submits real headers in batches until the tip reaches height.
func extendTo(t *testing.T, submit func(uint64, string) int, height uint64) {
	t.Helper()
	for tipHeight < height {
		from, to := tipHeight, height
		if to-from > maxBatch {
			to = from + maxBatch
		}
		hexs := strings.Join(fixtureLong[from-checkpointHeight:to-checkpointHeight], "")
		if n := submit(from, hexs); n != int(to-from) {
			t.Fatalf("extending %d..%d stored %d", from+1, to, n)
		}
	}
}

func TestRejectBatchTooLarge(cur realm, t *testing.T) {
	setClock()
	uassert.AbortsContains(t, cur, "too many headers", func() {
		SubmitHeaders(cross(cur), tipHeight, strings.Repeat("00", btcspv.HeaderSize*(maxBatch+1)))
	})
}

func TestRejectParentOutsideWindow(cur realm, t *testing.T) {
	setClock()
	next := longHeader(tipHeight + 1)
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), tipHeight+1, next)
	})
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), lowest-1, next)
	})
}

func TestRejectWrongBits(cur realm, t *testing.T) {
	setClock()
	// Links to the tip and is dated sensibly, but claims a far easier target
	// than the period's (no mining needed: the bits check comes first).
	raw, _ := hex.DecodeString(longHeader(tipHeight + 1))
	copy(raw[4:36], tip.Hash)
	binary.LittleEndian.PutUint32(raw[72:76], 0x207fffff)
	uassert.AbortsContains(t, cur, "wrong difficulty", func() {
		SubmitHeaders(cross(cur), tipHeight, hex.EncodeToString(raw))
	})
}

func TestRejectFutureHeader(cur realm, t *testing.T) {
	next := longParsed(t, tipHeight+1)
	// Two hours ahead of the Gno clock is the limit; one second more is refused.
	testing.SetContext(testing.Context{Time: time.Unix(int64(next.Time)-maxFutureDrift-1, 0)})
	uassert.AbortsContains(t, cur, "too far in the future", func() {
		SubmitHeaders(cross(cur), tipHeight, longHeader(tipHeight+1))
	})
	testing.SetContext(testing.Context{Time: time.Unix(int64(next.Time)-maxFutureDrift, 0)})
	if n := SubmitHeaders(cross(cur), tipHeight, longHeader(tipHeight+1)); n != 1 {
		t.Fatalf("header exactly 2 h ahead stored %d", n)
	}
	setClock()
}

func TestMedianTimePast(t *testing.T) {
	if m := median([]uint32{9, 3, 11, 1, 7, 5, 10, 2, 8, 4, 6}); m != 6 {
		t.Fatalf("median %d, want 6", m)
	}
	if m := median([]uint32{1, 1, 1, 1, 1, 9, 9, 9, 9, 9, 5}); m != 5 {
		t.Fatalf("median %d, want 5", m)
	}
	// accept() refuses a header dated at or before the median of the last 11.
	h := longParsed(t, tipHeight+1)
	raw := string(mustHex(longHeader(tipHeight + 1)))
	now := int64(h.Time)
	at := make([]uint32, medianSpan)
	before := make([]uint32, medianSpan)
	for i := range at {
		at[i], before[i] = h.Time, h.Time-1
	}
	if _, err := accept(h, raw, tip, tipHeight+1, at, now); err != ErrTimeTooOld {
		t.Fatalf("time equal to the median: %v", err)
	}
	if _, err := accept(h, raw, tip, tipHeight+1, before, now); err != nil {
		t.Fatalf("time one second after the median: %v", err)
	}
}

func mustHex(s string) []byte {
	b, err := hex.DecodeString(s)
	if err != nil {
		panic(err)
	}
	return b
}

func TestHeavierThan(t *testing.T) {
	max := ^uint64(0)
	cases := []struct {
		a, b entry
		want bool
	}{
		{entry{W3: 1}, entry{W2: max, W1: max, W0: max}, true},
		{entry{W2: 1}, entry{W1: max, W0: max}, true},
		{entry{W1: 1}, entry{W0: max}, true},
		{entry{W0: 2}, entry{W0: 1}, true},
		{entry{W3: 1, W0: 1}, entry{W3: 1, W0: 1}, false}, // equal work is not heavier
		{entry{W3: 1}, entry{W3: 2}, false},
		{entry{W2: 1}, entry{W2: 2}, false},
		{entry{W1: 1}, entry{W1: 2}, false},
	}
	for i, c := range cases {
		if got := c.a.heavierThan(&c.b); got != c.want {
			t.Fatalf("case %d: %v", i, got)
		}
	}
}

func TestRejectBranchWithLessWork(cur realm, t *testing.T) {
	setClock()
	extendTo(t, func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }, checkpointHeight+45)
	// Pretend the current tip carries far more work: a branch built on the
	// tip's parent that re-adds the tip and one more block must then be refused.
	real := tip
	fake := *tip
	fake.W3 = 1 << 40
	tip = &fake
	uassert.AbortsContains(t, cur, "does not add work", func() {
		SubmitHeaders(cross(cur), tipHeight-1, longHeader(tipHeight)+longHeader(tipHeight+1))
	})
	tip = real
}

func TestWorkAccumulates(t *testing.T) {
	// Each block's stored work is its parent's plus its own, carries included.
	for h := lowest + 1; h <= tipHeight; h++ {
		e, parent := get(h), get(h-1)
		own, err := btcspv.WorkForBits(e.bits())
		if err != nil {
			t.Fatal(err)
		}
		want := new(u256.Uint).Add(limbs(parent), own)
		if limbs(e).Cmp(want) != 0 {
			t.Fatalf("%d: work %s, want %s", h, limbs(e).Dec(), want.Dec())
		}
	}
	if tipHeight-lowest < 40 {
		t.Fatalf("only %d blocks checked", tipHeight-lowest)
	}
}

func TestVerifyTxRealProof(cur realm, t *testing.T) {
	setClock()
	extendTo(t, func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }, checkpointHeight+45)
	hash := longParsed(t, fixtureTxHeight).Hash.Hex()
	conf := tipHeight - fixtureTxHeight + 1
	if c := Confirmations(fixtureTxHeight, hash); c != conf {
		t.Fatalf("confirmations %d, want %d", c, conf)
	}
	if !VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof, fixtureTxPos, conf) {
		t.Fatal("real proof rejected at exactly its confirmations")
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof, fixtureTxPos, conf+1) {
		t.Fatal("accepted with too few confirmations")
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof, fixtureTxPos, 0) {
		t.Fatal("minConf 0 accepted")
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof, fixtureTxPos+1, 1) {
		t.Fatal("wrong index accepted")
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight+1, fixtureTxProof, fixtureTxPos, 1) {
		t.Fatal("wrong block accepted")
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof+"ab", fixtureTxPos, 1) {
		t.Fatal("ragged proof accepted")
	}
	if VerifyTx(fixtureTxID, tipHeight+1, fixtureTxProof, fixtureTxPos, 1) {
		t.Fatal("height above the tip accepted")
	}
	if got := VerifyRawTx(fixtureTxRaw, fixtureTxHeight, fixtureTxProof, fixtureTxPos, conf); got != fixtureTxID {
		t.Fatalf("VerifyRawTx %q", got)
	}
	if got := VerifyRawTx(fixtureTxRaw, fixtureTxHeight, fixtureTxProof, fixtureTxPos, conf+1); got != "" {
		t.Fatalf("VerifyRawTx with too few confirmations: %q", got)
	}
	if got := VerifyRawTx(fixtureTxRaw[2:], fixtureTxHeight, fixtureTxProof, fixtureTxPos, 1); got != "" {
		t.Fatalf("VerifyRawTx on a broken tx: %q", got)
	}
	if c := Confirmations(tipHeight+1, hash); c != 0 {
		t.Fatalf("confirmations above the tip: %d", c)
	}
	if c := Confirmations(tipHeight, longParsed(t, tipHeight-1).Hash.Hex()); c != 0 {
		t.Fatalf("wrong hash at the tip confirmed: %d", c)
	}
}

func TestPruneWindow(cur realm, t *testing.T) {
	setClock()
	submit := func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }
	// A full batch of maxBatch headers is accepted.
	if tipHeight+maxBatch < checkpointHeight+keepWindow+pruneSlack {
		from := tipHeight
		if n := submit(from, strings.Join(fixtureLong[from-checkpointHeight:from-checkpointHeight+maxBatch], "")); n != maxBatch {
			t.Fatalf("full batch stored %d", n)
		}
	}
	// Nothing is pruned until keepWindow+pruneSlack blocks sit above the lowest.
	extendTo(t, submit, checkpointHeight+keepWindow+pruneSlack-1)
	if lo, hi := Window(); lo != checkpointHeight || hi != checkpointHeight+keepWindow+pruneSlack-1 {
		t.Fatalf("window %d..%d before pruning", lo, hi)
	}
	// One more block prunes down to exactly keepWindow blocks.
	extendTo(t, submit, checkpointHeight+keepWindow+pruneSlack)
	lo, hi := Window()
	if hi-lo+1 != keepWindow || lo != checkpointHeight+pruneSlack+1 {
		t.Fatalf("window %d..%d after pruning", lo, hi)
	}
	for _, h := range []uint64{checkpointHeight, lo - 1} {
		if blocks.Has(heightKey(h)) {
			t.Fatalf("block %d still stored", h)
		}
	}
	// Pruned blocks no longer confirm anything.
	if c := Confirmations(lo-1, longParsed(t, lo-1).Hash.Hex()); c != 0 {
		t.Fatalf("pruned block has %d confirmations", c)
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof, fixtureTxPos, 1) {
		t.Fatal("proof against a pruned block accepted")
	}
	// A parent within 10 blocks of the bottom would leave the median-time-past
	// rule fewer than 11 timestamps; the 11th block up is the lowest usable.
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), lo+medianSpan-2, longHeader(lo+medianSpan-1))
	})
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), lo-1, longHeader(lo))
	})
	if n := submit(lo+medianSpan-1, longHeader(lo+medianSpan)); n != 0 {
		t.Fatalf("known block from the lowest usable parent stored %d", n)
	}
	// The chain keeps extending after pruning, through the tree path too.
	if n := submit(tipHeight-3, strings.Join(fixtureLong[tipHeight-3-checkpointHeight:tipHeight+2-checkpointHeight], "")); n != 2 {
		t.Fatalf("extension after pruning stored %d", n)
	}
	assertCacheMatchesTree(t)
}
