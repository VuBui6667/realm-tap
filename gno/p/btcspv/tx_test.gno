package btcspv

import (
	"encoding/hex"
	"testing"
)

func TestParseRealTxs(t *testing.T) {
	block, err := ParseHeader(mustRaw(t, fixtureTxBlockHeader))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range fixtureTxs {
		tx, err := ParseTx(mustRaw(t, f.raw))
		if err != nil {
			t.Fatalf("%s: %v", f.name, err)
		}
		if tx.TxID.Hex() != f.txid {
			t.Fatalf("%s: txid %s, want %s", f.name, tx.TxID.Hex(), f.txid)
		}
		if tx.Segwit != f.segwit || tx.Coinbase != f.coinbase || tx.Inputs != f.inputs {
			t.Fatalf("%s: segwit=%v coinbase=%v inputs=%d", f.name, tx.Segwit, tx.Coinbase, tx.Inputs)
		}
		if len(tx.Outputs) != len(f.outputs) {
			t.Fatalf("%s: %d outputs, want %d", f.name, len(tx.Outputs), len(f.outputs))
		}
		for i, o := range f.outputs {
			got := tx.Outputs[i]
			if got.Value != o.value || hex.EncodeToString(got.Script) != o.script {
				t.Fatalf("%s out %d: %d %x, want %d %s", f.name, i, got.Value, got.Script, o.value, o.script)
			}
		}
		// The parsed txid must prove inclusion in the real block.
		var sibs []Hash
		for _, m := range f.merkle {
			h, _ := HashFromHex(m)
			sibs = append(sibs, h)
		}
		if !VerifyMerkle(tx.TxID, block.MerkleRoot, sibs, f.pos) {
			t.Fatalf("%s: merkle proof rejected", f.name)
		}
	}
}

func TestAddressScriptMatchesRealOutputs(t *testing.T) {
	seen := 0
	for _, f := range fixtureTxs {
		for _, o := range f.outputs {
			if len(o.address) < 3 || o.address[:3] != "bc1" {
				continue // legacy and p2sh addresses are not supported on purpose
			}
			script, err := AddressScript(o.address, Mainnet())
			if err != nil {
				t.Fatalf("%s: %v", o.address, err)
			}
			if hex.EncodeToString(script) != o.script {
				t.Fatalf("%s: script %x, want %s", o.address, script, o.script)
			}
			tx, _ := ParseTx(mustRaw(t, f.raw))
			if tx.PaidTo(script) != o.value {
				t.Fatalf("%s: PaidTo %d, want %d", o.address, tx.PaidTo(script), o.value)
			}
			seen++
		}
	}
	if seen < 3 {
		t.Fatalf("only %d segwit outputs exercised", seen)
	}
}

func TestAddressScriptRejects(t *testing.T) {
	p := Mainnet()
	cases := map[string]string{
		"legacy p2pkh":   "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
		"testnet hrp":    "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx",
		"bad checksum":   "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5",
		"mixed case":     "bc1qW508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
		"v1 with bech32": "bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7k7grplx",
	}
	for name, addr := range cases {
		if _, err := AddressScript(addr, p); err == nil {
			t.Fatalf("%s accepted: %s", name, addr)
		}
	}
	// BIP-173 test vector: P2WPKH.
	s, err := AddressScript("BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4", p)
	if err != nil || hex.EncodeToString(s) != "0014751e76e8199196d454941c45d1b3a323f1433bd6" {
		t.Fatalf("BIP-173 vector: %x %v", s, err)
	}
}

func TestParseTxRejects(t *testing.T) {
	raw := mustRaw(t, fixtureTxs[1].raw)
	if _, err := ParseTx(raw[:len(raw)-1]); err == nil {
		t.Fatal("truncated tx accepted")
	}
	if _, err := ParseTx(append(append([]byte{}, raw...), 0x00)); err != ErrTxTrailing {
		t.Fatalf("trailing byte: %v", err)
	}
	// A huge declared output count must fail cleanly, not loop.
	bad := append([]byte{}, raw[:4]...)
	bad = append(bad, 0x01)                  // one input
	bad = append(bad, make([]byte, 36)...)   // outpoint
	bad = append(bad, 0x00)                  // empty scriptSig
	bad = append(bad, 0xff, 0xff, 0xff, 0xff) // sequence
	bad = append(bad, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff)
	if _, err := ParseTx(bad); err == nil {
		t.Fatal("absurd output count accepted")
	}
	// Exactly 64 bytes once witness data is stripped.
	tx64 := append([]byte{}, raw[:4]...)
	tx64 = append(tx64, 0x01)
	tx64 = append(tx64, make([]byte, 36)...)
	tx64 = append(tx64, 0x00, 0xff, 0xff, 0xff, 0xff)
	tx64 = append(tx64, 0x01)
	tx64 = append(tx64, make([]byte, 8)...)
	tx64 = append(tx64, 0x04, 0x6a, 0x02, 0x01, 0x02) // 4-byte script
	tx64 = append(tx64, 0, 0, 0, 0)
	if len(tx64) != 64 {
		t.Fatalf("test vector is %d bytes", len(tx64))
	}
	if _, err := ParseTx(tx64); err != ErrTx64 {
		t.Fatalf("64-byte tx: %v", err)
	}
}
