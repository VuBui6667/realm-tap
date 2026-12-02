package btcspv

import (
	"encoding/hex"
	"testing"
)

// Deterministic fuzzing of the parsers that take attacker-supplied bytes: a payment's raw
// transaction, headers and addresses. They must return an error, never panic (an index out of
// range would abort a realm call with a confusing message, or worse, accept a malformed input).

// lcg is a small deterministic generator, so a failure reproduces.
type lcg struct{ s uint64 }

func (r *lcg) next() uint64 {
	r.s = r.s*6364136223846793005 + 1442695040888963407
	return r.s >> 17
}

func noPanic(t *testing.T, what string, input []byte, f func()) {
	t.Helper()
	defer func() {
		if r := recover(); r != nil {
			t.Fatalf("%s panicked on %x: %v", what, input, r)
		}
	}()
	f()
}

func TestParseTxNeverPanics(t *testing.T) {
	rng := &lcg{s: 42}
	for _, fx := range fixtureTxs {
		raw, err := hex.DecodeString(fx.raw)
		if err != nil {
			t.Fatal(err)
		}
		// Every truncation.
		for n := 0; n < len(raw); n += 1 + n/64 {
			in := raw[:n]
			noPanic(t, "ParseTx(truncated)", in, func() {
				if _, err := ParseTx(in); err == nil {
					t.Fatalf("ParseTx accepted %s truncated to %d of %d bytes", fx.name, n, len(raw))
				}
			})
		}
		// Random byte flips, including in counts and lengths.
		for i := 0; i < 200; i++ {
			in := append([]byte(nil), raw...)
			for k := 0; k < 1+int(rng.next()%4); k++ {
				in[rng.next()%uint64(len(in))] ^= byte(1 + rng.next()%255)
			}
			noPanic(t, "ParseTx(flipped)", in, func() { ParseTx(in) })
		}
		// Huge varints where counts and script lengths sit.
		for _, v := range [][]byte{{0xfd, 0xff, 0xff}, {0xfe, 0xff, 0xff, 0xff, 0xff}, {0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff}} {
			for pos := 4; pos < len(raw) && pos < 64; pos++ {
				in := append(append(append([]byte(nil), raw[:pos]...), v...), raw[pos:]...)
				noPanic(t, "ParseTx(varint)", in, func() { ParseTx(in) })
			}
		}
	}
	// Short random inputs.
	for i := 0; i < 300; i++ {
		in := make([]byte, rng.next()%120)
		for j := range in {
			in[j] = byte(rng.next())
		}
		noPanic(t, "ParseTx(random)", in, func() { ParseTx(in) })
	}
}

func TestParseHeaderNeverPanics(t *testing.T) {
	rng := &lcg{s: 7}
	for i := 0; i < 200; i++ {
		in := make([]byte, rng.next()%100)
		for j := range in {
			in[j] = byte(rng.next())
		}
		noPanic(t, "ParseHeader", in, func() {
			if h, err := ParseHeader(in); err == nil {
				if len(in) != 80 {
					t.Fatalf("ParseHeader accepted %d bytes", len(in))
				}
				noPanic(t, "CheckProofOfWork", in, func() { CheckProofOfWork(h, Mainnet()) })
			}
		})
	}
	for _, bits := range []uint32{0, 1, 0x00ffffff, 0x01800000, 0x1d00ffff, 0x207fffff, 0x21000001, 0xff7fffff, 0xffffffff} {
		noPanic(t, "WorkForBits", nil, func() { WorkForBits(bits) })
		noPanic(t, "CompactToTarget", nil, func() { CompactToTarget(bits) })
	}
}

func TestAddressScriptNeverPanics(t *testing.T) {
	valid := []string{
		"bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
		"bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0",
		"tb1qmzn5kq06s7d0kzjsecnctwfarnh343ptqy99mg",
	}
	charset := "qpzry9x8gf2tvdw0s3jn54khce6mua7l1bcBC"
	rng := &lcg{s: 3}
	for _, addr := range valid {
		for i := 0; i < 150; i++ {
			b := []byte(addr)
			switch rng.next() % 4 {
			case 0:
				b[rng.next()%uint64(len(b))] = charset[rng.next()%uint64(len(charset))]
			case 1:
				b = b[:rng.next()%uint64(len(b))]
			case 2:
				b = append(b, charset[rng.next()%uint64(len(charset))])
			default:
				b[rng.next()%uint64(len(b))] = byte(rng.next())
			}
			in := string(b)
			for _, p := range []Params{Mainnet(), Testnet4()} {
				noPanic(t, "AddressScript", b, func() { AddressScript(in, p) })
			}
		}
	}
	for _, in := range []string{"", "bc1", "1", "bc1qqqqqqqq", "tb1p", "BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4"} {
		noPanic(t, "AddressScript", []byte(in), func() { AddressScript(in, Mainnet()) })
	}
}
