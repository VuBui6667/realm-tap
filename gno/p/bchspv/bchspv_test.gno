package bchspv

import (
	"encoding/hex"
	"testing"

	btcspv "gno.land/p/realmtap/btcspv"
)

func header(t *testing.T, s string) btcspv.Header {
	raw, err := hex.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	h, err := btcspv.ParseHeader(raw)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func hash(t *testing.T, s string) btcspv.Hash {
	h, err := btcspv.HashFromHex(s)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

// Every difficulty must come out as the chain has it, from the rule's first block to this month's.
func TestRealDifficulties(t *testing.T) {
	for _, f := range fixtureBits {
		got, err := RequiredBits(f.height, f.parentTime)
		if err != nil || got != f.bits {
			t.Fatalf("block %d: bits %x, want %x (%v)", f.height, got, f.bits, err)
		}
	}
}

// Consecutive real headers pass every check a relay would run, starting from the second.
func TestRealHeaderChain(t *testing.T) {
	parent := header(t, fixtureChain[0])
	for i, raw := range fixtureChain[1:] {
		h := header(t, raw)
		if h.PrevHash != parent.Hash {
			t.Fatalf("header %d does not link to the one before", i+1)
		}
		if err := CheckHeader(h, chainStart+uint64(i)+1, parent.Time); err != nil {
			t.Fatalf("header %d: %v", i+1, err)
		}
		parent = h
	}
}

// A real Bitcoin Cash payment, proven with the same code that proves bitcoin payments.
func TestRealPayment(t *testing.T) {
	h := header(t, txHeader)
	if err := btcspv.CheckProofOfWork(h, Params()); err != nil {
		t.Fatal(err)
	}
	raw, _ := hex.DecodeString(txRaw)
	tx, err := btcspv.ParseTx(raw)
	if err != nil {
		t.Fatal(err)
	}
	if tx.TxID != hash(t, txID) {
		t.Fatalf("txid %s, want %s", tx.TxID.Hex(), txID)
	}
	script, _ := hex.DecodeString(txScript)
	if got := tx.PaidTo(script); got != txSats {
		t.Fatalf("paid %d, want %d", got, txSats)
	}
	var proof []btcspv.Hash
	for _, p := range txProof {
		proof = append(proof, hash(t, p))
	}
	if !btcspv.VerifyMerkle(tx.TxID, h.MerkleRoot, proof, txIndex) {
		t.Fatal("the real proof was refused")
	}
	proof[0][0] ^= 1
	if btcspv.VerifyMerkle(tx.TxID, h.MerkleRoot, proof, txIndex) {
		t.Fatal("a changed proof was accepted")
	}
}

func TestRefusesWrongDifficulty(t *testing.T) {
	parent, h := header(t, fixtureChain[0]), header(t, fixtureChain[1])
	if err := CheckHeader(h, chainStart+1, parent.Time+600); err != ErrWrongBits {
		t.Fatalf("another parent time: %v", err)
	}
	if err := CheckHeader(h, chainStart+2, parent.Time); err != ErrWrongBits {
		t.Fatalf("another height: %v", err)
	}
	h.Hash[31] = 0xff // as if the hash did not meet the target
	if err := CheckHeader(h, chainStart+1, parent.Time); err != btcspv.ErrInsufficient {
		t.Fatalf("no proof-of-work: %v", err)
	}
	if _, err := RequiredBits(AnchorHeight, anchorParentTime); err != ErrBeforeAnchor {
		t.Fatalf("at the anchor: %v", err)
	}
}

// Two days late doubles the target, two days early halves it, and very late stops at the limit.
func TestHalfLife(t *testing.T) {
	onTime := uint32(anchorParentTime + targetSpacing)
	for _, c := range []struct {
		time uint32
		bits uint32
	}{
		{onTime, 0x1804dafe},
		{onTime + halfLife, 0x1809b5fc},
		{onTime - halfLife, 0x18026d7f},
		{onTime + 100*halfLife, 0x1d00ffff},
	} {
		if got, err := RequiredBits(AnchorHeight+1, c.time); err != nil || got != c.bits {
			t.Fatalf("time %d: bits %x, want %x (%v)", c.time, got, c.bits, err)
		}
	}
}
