package bchrelay

import (
	"encoding/binary"
	"encoding/hex"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/uassert/v0"
	u256 "gno.land/p/onbloc/uint256/v0"
	bchspv "gno.land/p/realmtap/bchspv"
	btcspv "gno.land/p/realmtap/btcspv"
)

// Every rule SubmitHeaders and VerifyTx enforce, on the 50 real Bitcoin Cash headers after the
// checkpoint. Realm state is shared between tests, so each starts from whatever tip the ones before
// it left and extends it as needed.

// setClock puts the Gno clock just after the last real header.
func setClock() {
	last := btcHeader(fixtureHeaders[len(fixtureHeaders)-1])
	testing.SetContext(testing.Context{Time: time.Unix(int64(last.Time)+600, 0)})
}

func btcHeader(hexs string) btcspv.Header {
	h, err := btcspv.ParseHeader(mustHex(hexs))
	if err != nil {
		panic(err)
	}
	return h
}

// header returns the real header at height (checkpointHeight < height).
func header(height uint64) string {
	return fixtureHeaders[height-checkpointHeight-1]
}

func parsed(_ *testing.T, height uint64) btcspv.Header {
	return btcHeader(header(height))
}

func mustHex(s string) []byte {
	b, err := hex.DecodeString(s)
	if err != nil {
		panic(err)
	}
	return b
}

func limbs(e *entry) *u256.Uint {
	r := u256.NewUint(e.W3)
	for _, w := range []uint64{e.W2, e.W1, e.W0} {
		r.Lsh(r, 64)
		r.Or(r, u256.NewUint(w))
	}
	return r
}

func extendTo(t *testing.T, submit func(uint64, string) int, height uint64) {
	t.Helper()
	for tipHeight < height {
		from, to := tipHeight, height
		if to-from > maxBatch {
			to = from + maxBatch
		}
		hexs := strings.Join(fixtureHeaders[from-checkpointHeight:to-checkpointHeight], "")
		if n := submit(from, hexs); n != int(to-from) {
			t.Fatalf("extending %d..%d stored %d", from+1, to, n)
		}
	}
}

func TestSubmitRealHeaders(cur realm, t *testing.T) {
	setClock()
	if Network() != "bitcoin-cash" {
		t.Fatal(Network())
	}
	// Batch 1 extends the tip (cached path).
	if n := SubmitHeaders(cross(cur), checkpointHeight, strings.Join(fixtureHeaders[:12], "")); n != 12 {
		t.Fatalf("first batch stored %d, want 12", n)
	}
	assertCacheMatchesTree(t)
	// Batch 2 starts below the tip (tree path), skipping 4 known blocks.
	if n := SubmitHeaders(cross(cur), checkpointHeight+8, strings.Join(fixtureHeaders[8:17], "")); n != 5 {
		t.Fatalf("second batch stored %d, want 5", n)
	}
	assertCacheMatchesTree(t)
	// Batch 3 extends the tip again, from the cache the tree path left behind.
	if n := SubmitHeaders(cross(cur), checkpointHeight+17, strings.Join(fixtureHeaders[17:20], "")); n != 3 {
		t.Fatalf("third batch stored %d, want 3", n)
	}
	assertCacheMatchesTree(t)
	want := parsed(t, checkpointHeight+20).Hash.Hex()
	if height, hash := Tip(); height != checkpointHeight+20 || hash != want {
		t.Fatalf("tip %d %s", height, hash)
	}
	if c := Confirmations(checkpointHeight+20, want); c != 1 {
		t.Fatalf("tip confirmations %d", c)
	}
	if page := Render(""); !strings.Contains(page, want[48:]) || !strings.Contains(page, "Bitcoin Cash") {
		t.Fatal("render misses the tip or the chain's name")
	}
	if s := Status(); !strings.Contains(s, `"network":"bitcoin-cash"`) || !strings.Contains(s, want) {
		t.Fatal(s)
	}
	// Resubmitting known blocks writes nothing.
	if n := SubmitHeaders(cross(cur), checkpointHeight, strings.Join(fixtureHeaders[:10], "")); n != 0 {
		t.Fatalf("known blocks rewritten: %d", n)
	}
}

func TestRejectMalformed(cur realm, t *testing.T) {
	setClock()
	next := header(tipHeight + 1)
	uassert.AbortsContains(t, cur, "80-byte headers", func() {
		SubmitHeaders(cross(cur), tipHeight, "abcd")
	})
	uassert.AbortsContains(t, cur, "too many headers", func() {
		SubmitHeaders(cross(cur), tipHeight, strings.Repeat("00", btcspv.HeaderSize*(maxBatch+1)))
	})
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), tipHeight+1, next)
	})
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), lowest-1, next)
	})
	// Skips a block.
	uassert.AbortsContains(t, cur, "does not link to the block at parentHeight", func() {
		SubmitHeaders(cross(cur), tipHeight, header(tipHeight+2))
	})
	uassert.AbortsContains(t, cur, "header 1 (", func() {
		SubmitHeaders(cross(cur), tipHeight, next+header(tipHeight+3))
	})
}

func TestRejectUnminedHeader(cur realm, t *testing.T) {
	setClock()
	// Another nonce: everything else is right, but nobody did the work.
	raw := mustHex(header(tipHeight + 1))
	raw[76] ^= 1
	uassert.AbortsContains(t, cur, "hash does not meet target", func() {
		SubmitHeaders(cross(cur), tipHeight, hex.EncodeToString(raw))
	})
}

func TestRejectWrongDifficulty(cur realm, t *testing.T) {
	setClock()
	raw := mustHex(header(tipHeight + 1))
	// The target of the block before (right for a chain that only retargets every 2016 blocks), a
	// very easy one, and one a single step easier than required.
	for _, bits := range []uint32{tip.bits(), 0x207fffff, parsed(t, tipHeight+1).Bits + 1} {
		binary.LittleEndian.PutUint32(raw[72:76], bits)
		uassert.AbortsContains(t, cur, bchspv.ErrWrongBits.Error(), func() {
			SubmitHeaders(cross(cur), tipHeight, hex.EncodeToString(raw))
		})
	}
}

func TestRejectFutureHeader(cur realm, t *testing.T) {
	next := parsed(t, tipHeight+1)
	// Two hours ahead of the Gno clock is the limit; one second more is refused.
	testing.SetContext(testing.Context{Time: time.Unix(int64(next.Time)-maxFutureDrift-1, 0)})
	uassert.AbortsContains(t, cur, "too far in the future", func() {
		SubmitHeaders(cross(cur), tipHeight, header(tipHeight+1))
	})
	testing.SetContext(testing.Context{Time: time.Unix(int64(next.Time)-maxFutureDrift, 0)})
	if n := SubmitHeaders(cross(cur), tipHeight, header(tipHeight+1)); n != 1 {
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
	h := parsed(t, tipHeight+1)
	raw := string(mustHex(header(tipHeight + 1)))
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
	extendTo(t, func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }, checkpointHeight+24)
	// Pretend the current tip carries far more work: a branch built on its parent is then refused.
	real := tip
	fake := *tip
	fake.W3 = 1 << 40
	tip = &fake
	uassert.AbortsContains(t, cur, "does not add work", func() {
		SubmitHeaders(cross(cur), tipHeight-1, header(tipHeight)+header(tipHeight+1))
	})
	tip = real
}

func TestHeavierBranchReplacesBlocks(cur realm, t *testing.T) {
	setClock()
	submit := func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }
	extendTo(t, submit, checkpointHeight+28)
	// Put two blocks of another branch, lighter than the real ones, in place of the last three.
	fork := tipHeight - 3
	base := *get(fork)
	for i := uint64(1); i <= 2; i++ {
		e := base
		e.Hash = strings.Repeat(string([]byte{byte(i)}), 32)
		e.W0 = base.W0 + i
		blocks.Set(heightKey(fork+i), &e)
		tip = &e
	}
	blocks.Remove(heightKey(fork + 3))
	tipHeight = fork + 2
	if n := submit(fork, header(fork+1)+header(fork+2)+header(fork+3)); n != 3 {
		t.Fatalf("reorg stored %d", n)
	}
	for h := fork + 1; h <= fork+3; h++ {
		if Confirmations(h, parsed(t, h).Hash.Hex()) != fork+3-h+1 {
			t.Fatalf("block %d is not back on the best chain", h)
		}
	}
	assertCacheMatchesTree(t)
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
	if tipHeight-lowest < 20 {
		t.Fatalf("only %d blocks checked", tipHeight-lowest)
	}
}

func TestVerifyTxRealProof(cur realm, t *testing.T) {
	setClock()
	extendTo(t, func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }, checkpointHeight+28)
	hash := parsed(t, fixtureTxHeight).Hash.Hex()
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
	if c := Confirmations(tipHeight, parsed(t, tipHeight-1).Hash.Hex()); c != 0 {
		t.Fatalf("wrong hash at the tip confirmed: %d", c)
	}
}

func TestPruneWindow(cur realm, t *testing.T) {
	setClock()
	submit := func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }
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
	if c := Confirmations(lo-1, parsed(t, lo-1).Hash.Hex()); c != 0 {
		t.Fatalf("pruned block has %d confirmations", c)
	}
	if VerifyTx(fixtureTxID, fixtureTxHeight, fixtureTxProof, fixtureTxPos, 1) {
		t.Fatal("proof against a pruned block accepted")
	}
	// A parent within 10 blocks of the bottom would leave the median-time-past
	// rule fewer than 11 timestamps; the 11th block up is the lowest usable.
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), lo+medianSpan-2, header(lo+medianSpan-1))
	})
	uassert.AbortsContains(t, cur, "older than the stored window", func() {
		SubmitHeaders(cross(cur), lo-1, header(lo))
	})
	if n := submit(lo+medianSpan-1, header(lo+medianSpan)); n != 0 {
		t.Fatalf("known block from the lowest usable parent stored %d", n)
	}
	// The chain keeps extending after pruning, through the tree path too.
	if n := submit(tipHeight-3, strings.Join(fixtureHeaders[tipHeight-3-checkpointHeight:tipHeight+2-checkpointHeight], "")); n != 2 {
		t.Fatalf("extension after pruning stored %d", n)
	}
	assertCacheMatchesTree(t)
}

func TestEveryRealHeaderIsAccepted(cur realm, t *testing.T) {
	setClock()
	extendTo(t, func(p uint64, h string) int { return SubmitHeaders(cross(cur), p, h) }, checkpointHeight+uint64(len(fixtureHeaders)))
	if _, hash := Tip(); hash != fixtureLastHash {
		t.Fatalf("tip %s", hash)
	}
	if TipTime() != parsed(t, tipHeight).Time {
		t.Fatal("TipTime")
	}
}

// assertCacheMatchesTree checks that the cached tip and timestamps equal
// what the tree holds, so the fast path never sees stale data.
func assertCacheMatchesTree(t *testing.T) {
	t.Helper()
	if tip != get(tipHeight) {
		t.Fatalf("cached tip is not the tree's entry at %d", tipHeight)
	}
	want := recentTimes(tipHeight)
	if len(recent) != len(want) {
		t.Fatalf("recent has %d times, tree gives %d", len(recent), len(want))
	}
	for i := range want {
		if recent[i] != want[i] {
			t.Fatalf("recent[%d] = %d, tree gives %d", i, recent[i], want[i])
		}
	}
}
