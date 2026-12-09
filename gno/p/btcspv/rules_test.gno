package btcspv

import (
	"encoding/hex"
	"testing"

	u256 "gno.land/p/onbloc/uint256/v0"
)

// Boundary tests for each safety check, written so that flipping a
// comparison, removing a check or moving a bound by one fails a test
// (scripts/mutants.sh checks that they do).

func TestCompactBoundaries(t *testing.T) {
	// Bitcoin Core's SetCompact: sizes below 3 shift the mantissa right.
	for bits, want := range map[uint32]uint64{
		0x01123456: 0x12,
		0x02123456: 0x1234,
		0x03123456: 0x123456,
		0x04123456: 0x12345600,
	} {
		got, err := CompactToTarget(bits)
		if err != nil || got.Uint64() != want || !got.IsUint64() {
			t.Fatalf("%08x: %v %v, want %x", bits, got, err, want)
		}
	}
	// The largest representable encodings of 2^248 are accepted, one byte more overflows.
	for _, ok := range []uint32{0x22000001, 0x21000100, 0x20010000} {
		if _, err := CompactToTarget(ok); err != nil {
			t.Fatalf("%08x rejected: %v", ok, err)
		}
	}
	for _, over := range []uint32{0x23000001, 0x22000100, 0x21010000} {
		if _, err := CompactToTarget(over); err != ErrBadBits {
			t.Fatalf("%08x overflows but was accepted", over)
		}
	}
	// A zero mantissa is zero, whatever the sign bit and size say.
	if z, err := CompactToTarget(0x23800000); err != nil || !z.IsZero() {
		t.Fatalf("zero mantissa: %v %v", z, err)
	}
}

func TestNextBitsClampsAndLimit(t *testing.T) {
	p := Mainnet()
	day := uint32(24 * 60 * 60)
	cases := []struct {
		span uint32
		want uint32
	}{
		{p.TargetTimespan, 0x1b0404cb},      // on schedule: unchanged
		{10 * p.TargetTimespan, 0x1b10132c}, // too slow: at most 4x easier
		{1, 0x1b010132},                     // too fast: at most 4x harder
		{3 * day, 0x1b010132},               // under 3.5 days still clamps
	}
	for _, c := range cases {
		got, err := NextBits(0x1b0404cb, 1_000_000, 1_000_000+c.span, p)
		if err != nil || got != c.want {
			t.Fatalf("span %d: %08x %v, want %08x", c.span, got, err, c.want)
		}
	}
	// Never easier than the proof-of-work limit.
	if got, _ := NextBits(p.PowLimitBits, 0, 2*p.TargetTimespan, p); got != p.PowLimitBits {
		t.Fatalf("above limit: %08x", got)
	}
	if _, err := NextBits(0x04923456, 0, p.TargetTimespan, p); err != ErrBadBits {
		t.Fatalf("negative bits: %v", err)
	}
}

func TestMinDifficultyTwentyMinuteRule(t *testing.T) {
	p := Testnet4()
	parent := uint32(1_800_000_000)
	// Exactly 20 minutes after the parent: still the period's difficulty.
	want, _, _, _ := RequiredBits(p, 161281, parent, 0x1902a986, 0x1902a986, parent-600, parent+1200)
	if want != 0x1902a986 {
		t.Fatalf("at 1200 s: %08x", want)
	}
	// One second later: the minimum difficulty, and the period state is kept.
	want, pb, ps, _ := RequiredBits(p, 161281, parent, 0x1902a986, 0x1902a986, parent-600, parent+1201)
	if want != p.PowLimitBits || pb != 0x1902a986 || ps != parent-600 {
		t.Fatalf("at 1201 s: %08x %08x %d", want, pb, ps)
	}
	// After a min-difficulty parent, a normal block returns to the period's bits.
	want, _, _, _ = RequiredBits(p, 161282, parent, p.PowLimitBits, 0x1902a986, parent-600, parent+300)
	if want != 0x1902a986 {
		t.Fatalf("after a min-difficulty block: %08x", want)
	}
}

func TestMainnetHasNoTimewarpRule(t *testing.T) {
	// BIP94's 600 s limit is a testnet4 rule; mainnet accepts the block.
	_, _, _, err := RequiredBits(Mainnet(), 977760, 1_800_000_000, 0x1701f0a3, 0x1701f0a3, 1_798_800_000, 1_800_000_000-7000)
	if err != nil {
		t.Fatalf("mainnet: %v", err)
	}
}

func TestProofOfWorkLimits(t *testing.T) {
	raw := mustRaw(t, fixtureHeaders[0].raw)
	// A target above the network's limit is refused even though the hash meets it.
	easy := append([]byte{}, raw...)
	easy[72], easy[73], easy[74], easy[75] = 0xff, 0xff, 0x7f, 0x20 // 0x207fffff
	h, _ := ParseHeader(easy)
	if err := CheckProofOfWork(h, Mainnet()); err != ErrAboveLimit {
		t.Fatalf("regtest target: %v", err)
	}
	// A zero target is refused as invalid, not merely unmet.
	zero := append([]byte{}, raw...)
	zero[72], zero[73], zero[74], zero[75] = 0, 0, 0, 0x1d
	h, _ = ParseHeader(zero)
	if err := CheckProofOfWork(h, Mainnet()); err != ErrAboveLimit {
		t.Fatalf("zero target: %v", err)
	}
	if _, err := ParseHeader(append(raw, 0)); err != ErrHeaderSize {
		t.Fatalf("81-byte header: %v", err)
	}
}

func TestWorkForSmallTargets(t *testing.T) {
	// Work is 2^256 / (target+1): target 1 means 2^255 hashes, target 3 means 2^254.
	for target, shift := range map[uint64]uint{1: 255, 3: 254, 0xff: 248} {
		w := WorkForTarget(u256.NewUint(target))
		want := new(u256.Uint).Lsh(u256.One(), shift)
		if !w.Eq(want) {
			t.Fatalf("work for target %d: %s, want 2^%d", target, w.Dec(), shift)
		}
	}
}

func TestHashFromHexLength(t *testing.T) {
	if _, err := HashFromHex(fixtureHeaders[0].hash[:62]); err == nil {
		t.Fatal("31-byte hash accepted")
	}
	if _, err := HashFromHex(fixtureHeaders[0].hash + "00"); err == nil {
		t.Fatal("33-byte hash accepted")
	}
	h, err := HashFromHex(fixtureHeaders[0].hash)
	if err != nil || h.Hex() != fixtureHeaders[0].hash {
		t.Fatalf("round trip: %s %v", h.Hex(), err)
	}
}

func merkleParent(l, r Hash) Hash {
	return DoubleSHA256(append(append([]byte{}, l[:]...), r[:]...))
}

func TestMerkleDepthAndIndex(t *testing.T) {
	leaf := DoubleSHA256([]byte("leaf"))
	// A proof of 33 levels: the hashing is right, but no block has 2^33 transactions.
	sibs := make([]Hash, 33)
	root := leaf
	for i := range sibs {
		sibs[i] = DoubleSHA256([]byte{byte(i)})
		root = merkleParent(root, sibs[i])
	}
	if VerifyMerkle(leaf, root, sibs, 0) {
		t.Fatal("33-level proof accepted")
	}
	// 32 levels is the maximum and is accepted.
	root = leaf
	for i := 0; i < 32; i++ {
		root = merkleParent(root, sibs[i])
	}
	if !VerifyMerkle(leaf, root, sibs[:32], 0) {
		t.Fatal("32-level proof rejected")
	}
	// An index with bits above the proof's depth names another leaf.
	real := fixtureMerkle
	txid, _ := HashFromHex(real.txid)
	block, _ := ParseHeader(mustRaw(t, fixture(t, real.height).raw))
	var proof []Hash
	for _, m := range real.merkle {
		h, _ := HashFromHex(m)
		proof = append(proof, h)
	}
	if VerifyMerkle(txid, block.MerkleRoot, proof, real.pos|1<<uint(len(proof))) {
		t.Fatal("index beyond the tree accepted")
	}
	if VerifyMerkle(txid, block.MerkleRoot, proof, real.pos|1<<uint(len(proof)+1)) {
		t.Fatal("index two levels beyond the tree accepted")
	}
}

func TestMerkleDuplicateRightNode(t *testing.T) {
	// CVE-2012-2459: in a level with an odd count the last node is paired
	// with itself; a proof must not present that copy as a second leaf.
	x := DoubleSHA256([]byte("tx"))
	root := merkleParent(x, x)
	if !VerifyMerkle(x, root, []Hash{x}, 0) {
		t.Fatal("left node rejected")
	}
	if VerifyMerkle(x, root, []Hash{x}, 1) {
		t.Fatal("duplicate right node accepted")
	}
}

// tinyTx builds a non-segwit transaction with the given inputs (prevout,
// empty scriptSig) and output scripts (value 1000 each).
func tinyTx(prevouts [][]byte, scripts [][]byte) []byte {
	b := []byte{1, 0, 0, 0, byte(len(prevouts))}
	for _, p := range prevouts {
		b = append(b, p...)
		b = append(b, 0x00, 0xff, 0xff, 0xff, 0xff)
	}
	b = append(b, byte(len(scripts)))
	for _, s := range scripts {
		b = append(b, 0xe8, 0x03, 0, 0, 0, 0, 0, 0, byte(len(s)))
		b = append(b, s...)
	}
	return append(b, 0, 0, 0, 0)
}

func outpoint(fill byte, index uint32) []byte {
	p := make([]byte, 36)
	for i := 0; i < 32; i++ {
		p[i] = fill
	}
	p[32], p[33], p[34], p[35] = byte(index), byte(index>>8), byte(index>>16), byte(index>>24)
	return p
}

func TestCoinbaseRule(t *testing.T) {
	script := []byte{0x6a, 0x04, 1, 2, 3, 4}
	null := outpoint(0, 0xffffffff)
	tx, err := ParseTx(tinyTx([][]byte{null}, [][]byte{script}))
	if err != nil || !tx.Coinbase {
		t.Fatalf("one null input: coinbase=%v %v", tx.Coinbase, err)
	}
	// Bitcoin Core: a coinbase has exactly one input.
	tx, err = ParseTx(tinyTx([][]byte{null, outpoint(7, 0)}, [][]byte{script}))
	if err != nil || tx.Coinbase {
		t.Fatalf("two inputs: coinbase=%v %v", tx.Coinbase, err)
	}
	// The null outpoint is zero hash and index 0xffffffff, both.
	for _, p := range [][]byte{outpoint(0, 0xfffffffe), outpoint(0, 0x7fffffff), outpoint(0, 0xffff00ff), outpoint(0, 0xff00ffff), outpoint(1, 0xffffffff)} {
		tx, err = ParseTx(tinyTx([][]byte{p}, [][]byte{script}))
		if err != nil || tx.Coinbase {
			t.Fatalf("outpoint %x: coinbase=%v %v", p, tx.Coinbase, err)
		}
	}
	last := outpoint(0, 0xffffffff)
	last[31] = 1
	if tx, _ = ParseTx(tinyTx([][]byte{last}, [][]byte{script})); tx.Coinbase {
		t.Fatal("non-zero last hash byte taken for coinbase")
	}
}

func TestParseTxEmptyAndSize(t *testing.T) {
	script := []byte{0x51}
	// Two outputs, so the zero input count is not read as a segwit marker.
	if _, err := ParseTx(tinyTx(nil, [][]byte{script, script})); err != ErrTxEmpty {
		t.Fatalf("no inputs: %v", err)
	}
	if _, err := ParseTx(tinyTx([][]byte{outpoint(7, 0)}, nil)); err != ErrTxEmpty {
		t.Fatalf("no outputs: %v", err)
	}
	// The size limit: 400,000 bytes parse, one more is refused before parsing.
	big := make([]byte, 0, maxTxSize+1)
	big = append(big, 1, 0, 0, 0, 1)
	big = append(big, outpoint(7, 0)...)
	big = append(big, 0x00, 0xff, 0xff, 0xff, 0xff, 1, 0, 0, 0, 0, 0, 0, 0, 0)
	scriptLen := maxTxSize - len(big) - 5 - 4
	big = append(big, 0xfe, byte(scriptLen), byte(scriptLen>>8), byte(scriptLen>>16), 0)
	big = append(big, make([]byte, scriptLen)...)
	big = append(big, 0, 0, 0, 0)
	if len(big) != maxTxSize {
		t.Fatalf("vector is %d bytes", len(big))
	}
	if _, err := ParseTx(big); err != nil {
		t.Fatalf("400,000-byte tx: %v", err)
	}
	if _, err := ParseTx(append(big, 0)); err != ErrTxTooLarge {
		t.Fatalf("400,001-byte tx: %v", err)
	}
}

func TestParseTxHugeCounts(t *testing.T) {
	raw := mustRaw(t, fixtureTxs[1].raw)
	// Output counts and script lengths larger than the bytes left are refused as too large.
	for _, v := range [][]byte{{0xfd, 0xff, 0xff}, {0xfe, 0xff, 0xff, 0xff, 0x7f}, {0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f}, {0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff}} {
		bad := append([]byte{}, raw[:4]...)
		bad = append(bad, 0x01)
		bad = append(bad, outpoint(7, 0)...)
		bad = append(bad, 0x00, 0xff, 0xff, 0xff, 0xff)
		bad = append(bad, v...)
		bad = append(bad, make([]byte, 64)...)
		if _, err := ParseTx(bad); err != ErrTxTooLarge {
			t.Fatalf("count %x: %v", v, err)
		}
	}
}

func TestPaidToSumsOutputs(t *testing.T) {
	a, b := []byte{0x51}, []byte{0x52}
	tx, err := ParseTx(tinyTx([][]byte{outpoint(7, 0)}, [][]byte{a, b, a}))
	if err != nil {
		t.Fatal(err)
	}
	if tx.PaidTo(a) != 2000 || tx.PaidTo(b) != 1000 || tx.PaidTo([]byte{0x53}) != 0 {
		t.Fatalf("PaidTo: %d %d", tx.PaidTo(a), tx.PaidTo(b))
	}
	if hex.EncodeToString(tx.Outputs[2].Script) != "51" {
		t.Fatalf("outputs: %x", tx.Outputs[2].Script)
	}
}
