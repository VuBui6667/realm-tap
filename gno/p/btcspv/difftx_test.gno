package btcspv

import (
	"encoding/hex"
	"strings"
	"testing"
)

// Differential test: btcspv parses hundreds of real mainnet transactions
// from every era (fixtures_difftx_test.gno) and must agree with Esplora on
// the txid, input count, coinbase flag, segwit serialization, every output's
// value and script, and every output address Esplora decodes.
func TestDifferentialTxParsing(t *testing.T) {
	types := map[string]int{}
	outputs, segwitAddrs, base58Addrs, segwitTxs, eras := 0, 0, 0, 0, map[uint64]bool{}
	for _, f := range diffTxs {
		raw := mustRaw(t, f.raw)
		tx, err := ParseTx(raw)
		if err != nil {
			t.Fatalf("%s (block %d): %v", f.txid, f.height, err)
		}
		if got := tx.TxID.Hex(); got != f.txid {
			t.Fatalf("block %d: txid %s, Esplora says %s", f.height, got, f.txid)
		}
		if tx.Inputs != f.inputs || tx.Coinbase != f.coinbase {
			t.Fatalf("%s: %d inputs coinbase=%v, Esplora %d %v", f.txid, tx.Inputs, tx.Coinbase, f.inputs, f.coinbase)
		}
		if tx.Segwit != (raw[4] == 0 && raw[5] == 1) {
			t.Fatalf("%s: segwit=%v", f.txid, tx.Segwit)
		}
		if tx.Segwit {
			segwitTxs++
		}
		if len(tx.Outputs) != len(f.outs) {
			t.Fatalf("%s: %d outputs, Esplora %d", f.txid, len(tx.Outputs), len(f.outs))
		}
		for i, o := range f.outs {
			got := tx.Outputs[i]
			if got.Value != o.value {
				t.Fatalf("%s:%d value %d, Esplora %d", f.txid, i, got.Value, o.value)
			}
			if hex.EncodeToString(got.Script) != o.script {
				t.Fatalf("%s:%d script %x, Esplora %s", f.txid, i, got.Script, o.script)
			}
			types[o.typ]++
			outputs++
			if o.addr == "" {
				continue
			}
			var want []byte
			if strings.HasPrefix(o.addr, "bc1") {
				want, err = AddressScript(o.addr, Mainnet())
				segwitAddrs++
			} else {
				want, err = base58Script(o.addr)
				base58Addrs++
			}
			if err != nil {
				t.Fatalf("%s:%d address %s: %v", f.txid, i, o.addr, err)
			}
			if string(want) != string(got.Script) {
				t.Fatalf("%s:%d address %s decodes to %x, parsed script %x", f.txid, i, o.addr, want, got.Script)
			}
		}
		eras[f.height] = true
	}
	// The sample must keep covering every kind of output and era it was built for.
	for _, typ := range []string{"p2pk", "p2pkh", "p2sh", "multisig", "op_return", "v0_p2wpkh", "v0_p2wsh", "v1_p2tr"} {
		if types[typ] == 0 {
			t.Fatalf("no %s output in the sample", typ)
		}
	}
	if len(diffTxs) < 300 || len(eras) < 40 || segwitTxs < 100 || segwitAddrs < 100 || base58Addrs < 100 {
		t.Fatalf("coverage: %d txs, %d blocks, %d segwit txs, %d+%d addresses", len(diffTxs), len(eras), segwitTxs, segwitAddrs, base58Addrs)
	}
	t.Logf("%d txs from %d blocks, %d outputs, %d segwit + %d base58 addresses", len(diffTxs), len(eras), outputs, segwitAddrs, base58Addrs)
}

// base58Script decodes a legacy address (Base58Check, independent of
// btcspv's parser) into the P2PKH or P2SH script it pays.
func base58Script(addr string) ([]byte, error) {
	const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
	num := []byte{} // big-endian
	for i := 0; i < len(addr); i++ {
		d := strings.IndexByte(alphabet, addr[i])
		if d < 0 {
			return nil, ErrAddress
		}
		carry := d
		for j := len(num) - 1; j >= 0; j-- {
			carry += int(num[j]) * 58
			num[j] = byte(carry)
			carry >>= 8
		}
		for carry > 0 {
			num = append([]byte{byte(carry)}, num...)
			carry >>= 8
		}
	}
	for i := 0; i < len(addr) && addr[i] == '1'; i++ {
		num = append([]byte{0}, num...)
	}
	if len(num) != 25 {
		return nil, ErrAddress
	}
	sum := DoubleSHA256(num[:21])
	if string(sum[:4]) != string(num[21:]) {
		return nil, ErrAddress
	}
	switch num[0] {
	case 0x00: // P2PKH: OP_DUP OP_HASH160 <20> OP_EQUALVERIFY OP_CHECKSIG
		return append(append([]byte{0x76, 0xa9, 0x14}, num[1:21]...), 0x88, 0xac), nil
	case 0x05: // P2SH: OP_HASH160 <20> OP_EQUAL
		return append(append([]byte{0xa9, 0x14}, num[1:21]...), 0x87), nil
	}
	return nil, ErrAddress
}

func TestBase58ScriptRejects(t *testing.T) {
	// The genesis coinbase's address, then a one-character typo.
	s, err := base58Script("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")
	if err != nil || hex.EncodeToString(s) != "76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac" {
		t.Fatalf("genesis address: %x %v", s, err)
	}
	if _, err := base58Script("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb"); err == nil {
		t.Fatal("bad checksum accepted")
	}
}
