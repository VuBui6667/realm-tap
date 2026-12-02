// Package btcinvoice shows how any realm can accept bitcoin with btcspv and
// btcrelay: a merchant opens an invoice for an exact amount to a fresh
// Bitcoin address; anyone submits the payment proof; other realms ask IsPaid.
//
// The whole integration is the Pay function: parse the transaction, check
// the output, ask the relay for confirmations.
//
// A realm that gates an action on payment must open the invoice itself (so
// Merchant is that realm) or check Terms: anyone can open an invoice, so an
// id supplied by a user proves nothing until its terms are checked.
package btcinvoice

import (
	"chain/runtime/unsafe"
	"encoding/hex"
	"errors"
	"strconv"
	"strings"

	"gno.land/p/nt/avl/v0"
	btcspv "gno.land/p/orangetap/btcspv"
	"gno.land/r/orangetap/btcrelay"
)

const (
	Confirmations = 3
	MinSats       = 1_000
)

type Invoice struct {
	Merchant address
	Memo     string
	Address  string
	script   string
	Sats     uint64
	After    uint64 // only payments mined after this relay height count
	PaidTx   string
}

var (
	invoices = avl.NewTree() // id -> *Invoice
	usedTxs  = avl.NewTree() // txid -> invoice id
	count    uint64
)

// Open creates an invoice for exactly sats to btcAddress and returns its id.
func Open(cur realm, btcAddress string, sats uint64, memo string) uint64 {
	noCoins()
	if sats < MinSats {
		panic("btcinvoice: amount below the minimum")
	}
	p := btcspv.Mainnet()
	if btcrelay.Network() == btcspv.Testnet4().Name {
		p = btcspv.Testnet4()
	}
	script, err := btcspv.AddressScript(btcAddress, p)
	if err != nil {
		panic(err)
	}
	tip, _ := btcrelay.Tip()
	count++
	invoices.Set(key(count), &Invoice{Merchant: cur.Previous().Address(), Memo: memo,
		Address: btcAddress, script: string(script), Sats: sats, After: tip})
	return count
}

// Pay marks an invoice paid, given the raw payment transaction, its block
// height and its Merkle proof (mempool.space's format). Anyone may call it.
func Pay(_ realm, id uint64, rawTxHex string, height uint64, proofHex string, index uint32) {
	noCoins()
	inv := mustGet(id)
	if inv.PaidTx != "" {
		panic("btcinvoice: already paid")
	}
	raw, err := hex.DecodeString(rawTxHex)
	if err != nil {
		panic(err)
	}
	tx, err := btcspv.ParseTx(raw)
	if err != nil {
		panic(err)
	}
	if height <= inv.After || usedTxs.Has(string(tx.TxID[:])) {
		panic("btcinvoice: payment is too old or already used")
	}
	if tx.PaidTo([]byte(inv.script)) != inv.Sats {
		panic("btcinvoice: wrong amount")
	}
	if !btcrelay.VerifyTx(tx.TxID.Hex(), height, proofHex, index, Confirmations) {
		panic("btcinvoice: not confirmed")
	}
	usedTxs.Set(string(tx.TxID[:]), id)
	inv.PaidTx = tx.TxID.Hex()
}

// IsPaid reports whether the invoice was paid. See the package comment:
// check Terms (or open the invoice from your realm) before trusting it.
func IsPaid(id uint64) bool {
	v := invoices.Get(key(id))
	return v != nil && v.(*Invoice).PaidTx != ""
}

// Terms returns who opened the invoice, the address and amount it requires,
// and the paying transaction ("" while unpaid).
func Terms(id uint64) (merchant address, btcAddress string, sats uint64, paidTx string) {
	inv := mustGet(id)
	return inv.Merchant, inv.Address, inv.Sats, inv.PaidTx
}

func Render(_ string) string {
	out := "# Bitcoin invoices\n\n| # | Memo | Sats | Paid by |\n|---|---|---|---|\n"
	invoices.ReverseIterate("", "", func(k string, v any) bool {
		inv := v.(*Invoice)
		paid := "unpaid"
		if inv.PaidTx != "" {
			paid = "`" + inv.PaidTx[:16] + "…`"
		}
		out += "| " + strconv.FormatUint(keyID(k), 10) + " | " + cell(inv.Memo) + " | " + strconv.FormatUint(inv.Sats, 10) + " | " + paid + " |\n"
		return false
	})
	return out
}

func noCoins() {
	if len(unsafe.OriginSend()) > 0 {
		panic("btcinvoice: this call takes no coins")
	}
}

// cell keeps a user-written memo inside its table cell.
func cell(s string) string {
	return strings.NewReplacer("|", "/", "\n", " ", "\r", " ").Replace(s)
}

func mustGet(id uint64) *Invoice {
	v := invoices.Get(key(id))
	if v == nil {
		panic(errors.New("btcinvoice: no such invoice"))
	}
	return v.(*Invoice)
}

func key(id uint64) string {
	return string([]byte{byte(id >> 56), byte(id >> 48), byte(id >> 40), byte(id >> 32), byte(id >> 24), byte(id >> 16), byte(id >> 8), byte(id)})
}

func keyID(k string) uint64 {
	var id uint64
	for i := 0; i < 8; i++ {
		id = id<<8 | uint64(k[i])
	}
	return id
}
