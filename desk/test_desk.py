"""Unit tests for the desk: addresses, prices, the plan and one round against a fake chain.

Run: python3 -I desk/test_desk.py
"""
import contextlib
import io
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import btckeys  # noqa: E402
import desk  # noqa: E402

POLICY = {"spreads_pct": [1, 5], "order_gnot": 11, "max_order_gnot": 16, "min_sats_per_gnot": 60,
          "reprice_below_pct": 5, "reprice_above_pct": 12, "keep_owner_gnot": 30, "max_price_gap_pct": 5}
G = desk.GNOT
PLENTY = 1000 * G


def order(oid, gnot, sats, status="open", address="tb1qx", seller="owner", expirable=False):
    return {"id": oid, "ugnot": int(gnot * G), "price_sats": sats, "status": status, "btc_address": address,
            "seller": seller, "reservation": {"expirable": expirable, "sats": sats + 1, "after": 100, "window": 12} if status == "reserved" else None}


def payment(sats, height=None, address="p1", txid="tx"):
    status = {"confirmed": True, "block_height": height} if height else {"confirmed": False}
    return {"txid": txid, "status": status, "vout": [{"scriptpubkey_address": address, "value": sats}, {"value": 5}]}


def plan(mine=(), market=100, budget=PLENTY, owner=PLENTY, free=("a", "b", "c"), policy=POLICY, floor=1000):
    return desk.plan(policy, market, list(mine), budget, owner, list(free), floor)


class KeysTest(unittest.TestCase):
    def test_bip173_vector(self):
        # Secret 1 is the generator point, the key of BIP173's examples.
        pub = btckeys.public_key((1).to_bytes(32, "big"))
        self.assertEqual(pub.hex(), "0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798")
        self.assertEqual(btckeys.p2wpkh_address(pub), "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx")

    def test_bip143_key(self):
        secret = bytes.fromhex("619c335025c7f4012e556c2a58b2506e30b8511b53ade95ea316fd8c3286feb9")
        self.assertEqual(btckeys.public_key(secret).hex(), "025476c2e83188368da1ff3e292e7acafcdb3566bb0ad253f62fc70f07aeee6357")

    def test_wif_of_one(self):
        self.assertEqual(btckeys.wif((1).to_bytes(32, "big")), "cMahea7zqjxrtgAbB7LSGbcQUr1uX1ojuat9jZodMN87JcbXMTcA")

    def test_checksum(self):
        good = btckeys.new_key()[0]
        self.assertTrue(btckeys.is_testnet_p2wpkh(good))
        self.assertFalse(btckeys.is_testnet_p2wpkh(good[:-1] + ("q" if good[-1] != "q" else "p")))
        self.assertFalse(btckeys.is_testnet_p2wpkh("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"))

    def test_addresses_for_btc(self):
        good = ["bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",  # BIP173, one key
                "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3",  # BIP173, a script
                "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0",  # BIP350, taproot
                desk.Market("mainnet", btc=True).stranger()]
        bad = ["", "bc1q", "bc1p", btckeys.new_key()[0], good[0].upper(), good[0][:-1] + "5", good[2][:-1] + "q", good[0] + "q",
               "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd",  # BIP350: taproot with the old checksum
               "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh",  # BIP350: segwit v0 with the new one
               "bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs",  # a later version: anyone could spend it
               "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2", "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"]
        self.assertEqual([a for a in good if not btckeys.is_mainnet_address(a)], [])
        self.assertEqual([a for a in bad if btckeys.is_mainnet_address(a)], [])
        self.assertFalse(any(btckeys.is_testnet_p2wpkh(a) for a in good))


class PriceTest(unittest.TestCase):
    def test_median(self):
        self.assertEqual(desk.agreed("x", {"a": 1.0, "b": 1.01, "c": 1.02}, 5), 1.01)

    def test_one_source_is_not_enough(self):
        with self.assertRaises(desk.Hold):
            desk.agreed("x", {"a": 1.0, "b": None}, 5)

    def test_disagreement_holds(self):
        with self.assertRaises(desk.Hold):
            desk.agreed("x", {"a": 1.0, "b": 1.0, "c": 1.2}, 5)

    def test_nonsense_is_ignored(self):
        self.assertEqual(desk.agreed("x", {"a": 1.0, "b": 1.0, "c": 0, "d": float("nan"), "e": float("inf")}, 5), 1.0)

    def test_broken_source_is_skipped(self):
        def fetch(url):
            if "mexc" in url:
                raise OSError("blocked")
            if "kucoin" in url:
                return {"data": {"bestBid": "0.04", "bestAsk": "0.04"}}
            if "GNOT" in url:
                return {"result": {"X": {"a": ["0.04"], "b": ["0.04"]}}}
            if "huobi" in url:
                return {"unexpected": True}
            if "mempool" in url:
                return {"USD": 40000}
            if "coinbase" in url:
                return {"data": {"amount": "40000"}}
            return {"result": {"X": {"a": ["40000"], "b": ["40000"]}}}
        self.assertAlmostEqual(desk.market_rate(POLICY, fetch)[0], 100)


class PlanTest(unittest.TestCase):
    def test_fills_the_ladder(self):
        withdraw, post, _ = plan()
        self.assertEqual(withdraw, [])
        self.assertEqual(post, [(11 * G, 1111, "a"), (11 * G, 1155, "b")])

    def test_order_grows_to_the_swaps_minimum_price(self):
        _, post, _ = plan(market=70)
        self.assertEqual(post[0][0], 15 * G)
        self.assertGreaterEqual(post[0][1], 1000)

    def test_no_order_above_the_size_limit(self):
        _, post, notes = plan(market=61)  # would take 17 GNOT
        self.assertEqual(post, [(16 * G, 1025, "a")])
        self.assertIn("does not fit", notes[0])

    def test_floor(self):
        self.assertEqual(plan(market=50)[1], [])

    def test_leaves_a_stocked_book_alone(self):
        self.assertEqual(plan([order(1, 11, 1111), order(2, 11, 1155)]), ([], [], []))

    def test_withdraws_cheap_orders_even_without_budget(self):
        withdraw, post, _ = plan([order(1, 11, 900), order(2, 11, 1155)], budget=0)
        self.assertEqual((withdraw, post), ([1], []))

    def test_dear_order_is_repriced_only_when_affordable(self):
        dear = [order(1, 11, 1111), order(2, 11, 1500)]
        withdraw, post, _ = plan(dear)
        self.assertEqual((withdraw, [p[1] for p in post]), ([2], [1155]))
        self.assertEqual(plan(dear, budget=5 * G)[:2], ([], []))

    def test_reserved_orders_do_not_fill_a_rung(self):
        self.assertEqual(len(plan([order(1, 11, 1111, "reserved")])[1]), 2)

    def test_budget_bounds_posts(self):
        self.assertEqual(len(plan(budget=14 * G)[1]), 1)
        self.assertEqual(len(plan(budget=12 * G)[1]), 0)

    def test_owner_keeps_the_reserve(self):
        self.assertEqual(len(plan(owner=43 * G)[1]), 1)
        self.assertEqual(len(plan(owner=41 * G)[1]), 0)

    def test_needs_a_fresh_address(self):
        self.assertEqual([p[2] for p in plan(free=("only",))[1]], ["only"])

    def test_never_posts_under_the_floor_or_over_the_limits(self):
        for market in range(1, 4000, 7):
            for budget in (0, 13 * G, 26 * G, PLENTY):
                _, post, _ = plan(market=market / 3, budget=budget)
                self.assertLessEqual(sum(p[0] for p in post), budget)
                for ugnot, sats, _ in post:
                    self.assertGreaterEqual(sats / (ugnot / G), POLICY["min_sats_per_gnot"])
                    self.assertGreaterEqual(sats, 1000)
                    self.assertLessEqual(ugnot, 16 * G)


def session(limit=50, used=0, expires=2000, period=0, reset=0, allow="vm/exec:swap"):
    return {"allow_paths": [allow], "BaseSessionAccount": {"expires_at": str(expires), "spend_limit": f"{limit * G}ugnot",
            "spend_used": f"{used * G}ugnot" if used else "", "spend_period": str(period), "spend_reset": str(reset)}}


class SessionTest(unittest.TestCase):
    def test_budget(self):
        self.assertEqual(desk.session_budget(session(50, 20), 1000), 30 * G)
        self.assertEqual(desk.session_budget(session(50, 20), 2000), 0)  # expired
        self.assertEqual(desk.session_budget(session(50, 20, expires=0), 9999), 30 * G)  # no expiry
        self.assertEqual(desk.session_budget(session(50, 20, period=100, reset=800), 899), 30 * G)
        self.assertEqual(desk.session_budget(session(50, 20, period=100, reset=800), 900), 50 * G)  # new period

    def test_coins(self):
        self.assertEqual([desk.ugnot(c) for c in ("", None, "5ugnot", "1foo,7ugnot", "9foougnot")], [0, 0, 5, 7, 0])


class FakeChain:
    class a:
        owner, allow, market = "owner", "vm/exec:swap", desk.Market("mainnet")

    def __init__(self, session, orders=(), tip_time=1000, tip=125, network="bitcoin-testnet4"):
        self.network = network
        self._session, self._orders, self.tip_time, self.tip, self.calls = session, list(orders), tip_time, tip, []

    def session(self):
        return self._session

    def orders(self):
        return self._orders

    def config(self):
        return {"network": self.network, "min_price_sats": 1000, "relay_tip_time": self.tip_time, "relay_tip": self.tip}

    def balance(self):
        return PLENTY

    def call(self, func, args, send=0):
        self.calls.append((func, args, send))
        return 1, "hash", 9


def fetch(url):
    usd = "0.04" if "GNOT" in url or "gnot" in url else "40000"
    if "kraken" in url:
        return {"result": {"X": {"a": [usd], "b": [usd]}}}
    return {"data": {"bestBid": usd, "bestAsk": usd, "amount": usd}, "bidPrice": usd, "askPrice": usd, "USD": usd,
            "tick": {"bid": [float(usd)], "ask": [float(usd)]}}


class PaidInTimeTest(unittest.TestCase):
    """Reserved after block 100 for 12 blocks, 1,112 sats to p1; the relay keeps at most 32 blocks."""

    def paid(self, *txs, tip=125):
        return desk.paid_in_time(order(1, 11, 1111, "reserved", "p1", expirable=True), tip, desk.Market("mainnet"), lambda url: list(txs))

    def test_first_and_last_block_of_the_window_count(self):
        self.assertEqual([self.paid(payment(1112, h)) for h in (100, 101, 112, 113)], [None, "tx", "tx", None])

    def test_only_the_exact_amount_to_the_address(self):
        self.assertIsNone(self.paid(payment(1111, 105), payment(1112, 105, "p2")))
        self.assertEqual(self.paid(payment(9, 104, txid="dust"), payment(1112, 105)), "tx")

    def test_unconfirmed_counts_only_while_the_next_block_is_in_the_window(self):
        self.assertEqual([self.paid(payment(1112), tip=t) for t in (111, 112)], ["tx", None])

    def test_not_after_the_relay_dropped_its_block(self):
        self.assertEqual([self.paid(payment(1112, 105), tip=t) for t in (136, 137)], ["tx", None])


class RoundTest(unittest.TestCase):
    def go(self, chain, now=1000, txs=()):
        def get(url):
            if "/address/" not in url:
                return fetch(url)
            if txs is None:
                raise OSError("mempool.space is down")
            return list(txs)
        with contextlib.redirect_stdout(io.StringIO()):
            desk.run_round(chain, POLICY, ["p1", "p2", "p3"], now=lambda: now, fetch=get)
        return chain.calls

    def test_posts_to_unused_approved_addresses(self):
        calls = self.go(FakeChain(session(), [order(1, 11, 1111, "filled", "p1")]))
        self.assertEqual([(c[0], c[1][1]) for c in calls], [("CreateOrder", "p2"), ("CreateOrder", "p3")])
        self.assertEqual(calls[0][2], 11 * G)

    def test_does_nothing_without_a_live_session(self):
        for s in (None, session(used=50), session(expires=900), session(allow="vm/exec:other")):
            self.assertEqual(self.go(FakeChain(s, [order(1, 11, 1, "open", "p1")])), [])

    def test_never_touches_the_owners_own_orders(self):
        chain = FakeChain(session(limit=1), [order(1, 11, 1, "open", "elsewhere"), order(2, 11, 1, "open", "p1", "someone")])
        self.assertEqual(self.go(chain), [])

    def test_ends_lapsed_reservations(self):
        chain = FakeChain(session(limit=1), [order(1, 11, 1111, "reserved", "p1", expirable=True), order(2, 11, 1111, "reserved", "p2")])
        self.assertEqual(self.go(chain), [("Expire", [1], 0)])

    def test_never_ends_a_reservation_that_was_paid_in_time(self):
        lapsed = [order(1, 11, 1111, "reserved", "p1", expirable=True)]
        self.assertEqual(self.go(FakeChain(session(limit=1), lapsed), txs=[payment(1112, 105)]), [])
        self.assertEqual(self.go(FakeChain(session(limit=1), lapsed), txs=[payment(1112, 120)]), [("Expire", [1], 0)])

    def test_keeps_the_reservation_when_the_payment_cannot_be_looked_up(self):
        self.assertEqual(self.go(FakeChain(session(limit=1), [order(1, 11, 1111, "reserved", "p1", expirable=True)]), txs=None), [])

    def test_posts_nothing_while_the_relay_is_behind_but_still_withdraws(self):
        chain = FakeChain(session(), [order(1, 11, 100, "open", "p1")], tip_time=1000 - desk.MAX_RELAY_LAG - 1)
        self.assertEqual(self.go(chain), [("CancelOrder", [1], 0)])

    def test_stops_when_the_swap_takes_the_other_bitcoin(self):
        with self.assertRaises(desk.Hold):
            self.go(FakeChain(session(), network="bitcoin-mainnet"))


class MarketTest(unittest.TestCase):
    """For BTC the payment is looked up on Bitcoin's own network, and its relay keeps more blocks."""

    def test_looks_on_the_right_network(self):
        for btc, start in ((False, "https://mempool.space/testnet4/api/address/p1/"), (True, "https://mempool.space/api/address/p1/")):
            asked = []
            desk.paid_in_time(order(1, 11, 1111, "reserved", "p1"), 125, desk.Market("mainnet", btc), lambda url: asked.append(url) or [])
            self.assertTrue(asked[0].startswith(start), asked)

    def test_a_payment_counts_as_long_as_the_relay_keeps_its_block(self):
        lapsed = order(1, 11, 1111, "reserved", "p1", expirable=True)
        found = [desk.paid_in_time(lapsed, tip, desk.Market("mainnet", btc=True), lambda url: [payment(1112, 105)]) for tip in (184, 185)]
        self.assertEqual(found, ["tx", None])

    def test_paths(self):
        m = desk.Market("mainnet", btc=True)
        self.assertEqual((m.swap, m.relay, os.path.basename(m.payouts), os.path.basename(m.policy)),
                         ("bitcoin/btcswap", "bitcoin/btcrelay", "payouts.btc.txt", "policy.btc.json"))
        self.assertEqual(desk.Market("local").payouts, desk.Market("onyx").payouts)

    def test_no_btc_market_on_the_testnet_and_no_btc_keys(self):
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            desk.main(["status", "--network", "onyx", "--btc"])
        with self.assertRaises(SystemExit):
            desk.main(["payouts", "--btc"])


class PolicyTest(unittest.TestCase):
    def test_shipped_files_load(self):
        here = os.path.dirname(os.path.abspath(__file__))
        desk.load_policy(os.path.join(here, "policy.json"))
        markets = [desk.Market("mainnet"), desk.Market("onyx"), desk.Market("mainnet", btc=True)]
        lists = [desk.load_payouts(m.payouts, m) for m in markets]
        self.assertTrue(all(len(x) > 10 for x in lists[:2]))
        btc = desk.load_policy(markets[2].policy)
        # The BTC market takes 1 to 100 GNOT and at most 10,000 sats an order.
        self.assertLessEqual(btc["max_order_gnot"], 100)
        # Shared between chains, an address would let one bitcoin payment settle an order on each.
        self.assertFalse(set(lists[0]) & set(lists[1]))


if __name__ == "__main__":
    unittest.main()
