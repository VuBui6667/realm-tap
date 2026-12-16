"""Unit tests for the relay bot's sync logic, with fake chain and fake relay.

Run: python3 -m unittest scripts/test_relay_bot.py   (from the project root)
"""
import os
import re
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import relay_bot  # noqa: E402


class FakeRelay:
    def __init__(self, blocks):
        self.blocks = dict(blocks)  # height -> hash
        self.calls = []

    def window(self):
        return min(self.blocks), max(self.blocks)

    def tip_hash(self):
        return self.blocks[max(self.blocks)]

    def has(self, h, block_hash):
        return self.blocks.get(h) == block_hash

    def submit(self, parent, headers):
        self.calls.append((parent, list(headers)))
        for i, hdr in enumerate(headers):
            self.blocks[parent + 1 + i] = hdr  # fake: "header" is the hash itself
        for h in [h for h in self.blocks if h > parent + len(headers)]:
            del self.blocks[h]
        return 1_000_000


class Args:
    batch = 3


class SyncTest(unittest.TestCase):
    def run_sync(self, relay_blocks, chain, **kw):
        relay = FakeRelay(relay_blocks)
        relay_bot.btc_tip_height = lambda: max(chain)
        relay_bot.btc_hash_at = lambda h: chain[h]
        relay_bot.btc_header = lambda block_hash: block_hash
        sent = relay_bot.sync_once(relay, Args(), **kw)
        return relay, sent

    def test_extends_in_batches(self):
        chain = {h: f"a{h}" for h in range(100, 108)}
        relay, sent = self.run_sync({h: f"a{h}" for h in range(100, 101)}, chain)
        self.assertEqual(sent, 7)
        self.assertEqual([c[0] for c in relay.calls], [100, 103, 106])
        self.assertEqual(relay.blocks, chain)

    def test_reserve_pauses_a_relay_before_the_key_runs_dry(self):
        class R:
            def __init__(self, ugnot):
                self.ugnot = ugnot

            def balance_ugnot(self, address):
                return self.ugnot

        class A:
            address, pkgpath, reserve = "g1x", "gno.land/r/x/btcrelay", 6
            swap, wall, btcpay = None, None, []

        self.assertTrue(relay_bot.below_reserve(R(5_999_999), A))
        self.assertTrue(relay_bot.below_reserve(R(None), A))  # can't tell: don't spend
        self.assertFalse(relay_bot.below_reserve(R(6_000_000), A))
        A.reserve = 0
        self.assertFalse(relay_bot.below_reserve(R(0), A))

    def test_reserve_does_not_pause_while_somebody_may_have_paid(self):
        class R:
            reserved = "[]"

            def balance_ugnot(self, address):
                return 1

            def qeval_string(self, pkg, expr):
                return self.reserved if pkg == "swap" else "[]"

        class A:
            address, pkgpath, reserve = "g1x", "gno.land/r/x/btcrelay", 6
            swap, wall, btcpay = "swap", "wall", ["pay"]

        self.assertTrue(relay_bot.below_reserve(R(), A))
        R.reserved = '[{"id":1}]'
        self.assertFalse(relay_bot.below_reserve(R(), A))

    def test_settles_between_batches_when_far_behind(self):
        chain, at = {h: f"a{h}" for h in range(100, 108)}, []
        self.run_sync({100: "a100"}, chain, after_batch=lambda: at.append(1))
        self.assertEqual(len(at), 2)  # 7 headers in batches of 3: after the first two, as the caller settles after the last

    def run_standby(self, minutes_ago, standby):
        import time as _time
        chain = {h: f"a{h}" for h in range(100, 103)}
        relay = FakeRelay({100: "a100"})
        mined = int(_time.time() - minutes_ago * 60)
        header = "00" * 68 + mined.to_bytes(4, "little").hex() + "00" * 8
        relay_bot.btc_tip_height = lambda: max(chain)
        relay_bot.btc_hash_at = lambda h: chain[h]
        relay_bot.btc_header = lambda block_hash: header
        args = Args()
        args.standby = standby
        return relay_bot.sync_once(relay, args)

    def test_standby_leaves_fresh_blocks_to_the_primary(self):
        self.assertEqual(self.run_standby(minutes_ago=10, standby=30), 0)

    def test_standby_relays_blocks_the_primary_missed(self):
        self.assertEqual(self.run_standby(minutes_ago=45, standby=30), 2)

    def test_up_to_date_sends_nothing(self):
        chain = {h: f"a{h}" for h in range(100, 105)}
        relay, sent = self.run_sync(chain, chain)
        self.assertEqual(sent, 0)
        self.assertEqual(relay.calls, [])

    def test_reorg_resubmits_from_fork_point(self):
        relay_blocks = {100: "a100", 101: "a101", 102: "x102", 103: "x103"}  # stale branch
        chain = {100: "a100", 101: "a101", 102: "b102", 103: "b103", 104: "b104"}
        relay, sent = self.run_sync(relay_blocks, chain)
        self.assertEqual(relay.calls[0][0], 101)  # parent = last common block
        self.assertEqual(relay.blocks, chain)
        self.assertEqual(sent, 3)

    def test_no_common_block(self):
        relay, sent = self.run_sync({100: "x100", 101: "x101"}, {100: "a100", 101: "a101", 102: "a102"})
        self.assertEqual(sent, 0)
        self.assertEqual(relay.calls, [])

    def test_tip_check_ignores_zero_work_confirmations(self):
        # testnet4: blocks near the tip can have 0 confirmations by work, so has() says
        # "missing" for them; the tip-hash check must keep the bot from resubmitting.
        chain = {h: f"a{h}" for h in range(100, 106)}
        relay = FakeRelay(chain)
        relay.has = lambda h, block_hash: h <= 101
        relay_bot.btc_tip_height = lambda: max(chain)
        relay_bot.btc_hash_at = lambda h: chain[h]
        relay_bot.btc_header = lambda block_hash: block_hash
        self.assertEqual(relay_bot.sync_once(relay, Args()), 0)
        self.assertEqual(relay.calls, [])

    def test_one_block_reorg_under_a_run_of_easy_blocks(self):
        # Gno.land mainnet, 2026-12-15: the relay kept 166590-166614, every block after 166598 was a
        # min-difficulty one (0 confirmations by work), and Bitcoin replaced 166614. Going back to
        # the last block with a confirmation gave 166598, a parent the realm refuses, for hours.
        chain = {h: f"{h:064x}" for h in range(166590, 166620)}
        stored = {h: chain[h] for h in range(166590, 166614)}
        stored[166614] = "f" * 64

        class Realm(relay_bot.Relay):
            def __init__(self):
                super().__init__(None)
                self.blocks, self.calls = dict(stored), []

            def _qeval(self, expr):
                if expr == "Window()":
                    return f"({min(self.blocks)} uint64)\n({max(self.blocks)} uint64)"
                if expr == "Tip()":
                    return f'({max(self.blocks)} uint64)\n("{self.blocks[max(self.blocks)]}" string)'
                m = re.fullmatch(r"hashHex\(get\((\d+)\)\.Hash\)", expr)
                if m:
                    return f'("{self.blocks[int(m.group(1))]}" string)'
                m = re.fullmatch(r'Confirmations\((\d+),"([0-9a-f]+)"\)', expr)
                height = int(m.group(1))
                return f"({int(self.blocks[height] == m.group(2) and height <= 166598)} uint64)"

            def submit(self, parent, headers):
                if parent < min(self.blocks) + 10:
                    raise RuntimeError("btcrelay: parent is older than the stored window")
                self.calls.append((parent, headers))
                return 1_000_000

        relay = Realm()
        relay_bot.btc_tip_height = lambda: max(chain)
        relay_bot.btc_hash_at = lambda h: chain[h]
        relay_bot.btc_header = lambda block_hash: block_hash
        args = Args()
        args.batch = 100
        self.assertEqual(relay_bot.sync_once(relay, args), 6)
        self.assertEqual(relay.calls, [(166613, [chain[h] for h in range(166614, 166620)])])

    def test_find_fork_point(self):
        f = relay_bot.find_fork_point(10, 15, lambda h, x: h <= 12, lambda h: "")
        self.assertEqual(f, 12)



class BitcoinCashTest(unittest.TestCase):
    """The Electrum source, with the servers' answers faked one by one."""

    def source(self, servers):
        source = relay_bot.BitcoinCash(list(servers))
        self.asked = []

        def ask(host, method, params):
            self.asked.append((host, method))
            server = servers[host]
            if isinstance(server, Exception):
                raise server
            if method == "blockchain.headers.subscribe":
                return {"height": max(server)}
            first, count = params
            return {"hex": "".join(server.get(h, "") for h in range(first, first + count))}

        source._ask = ask
        return source

    @staticmethod
    def chain(top, salt="00"):
        return {h: salt + f"{h:06x}".rjust(158, "0") for h in range(1, top + 1)}

    def test_reads_from_the_server_furthest_ahead(self):
        source = self.source({"stuck": self.chain(5), "down": OSError("refused"), "good": self.chain(9)})
        self.assertEqual(source.tip(), 9)
        self.assertEqual(source.headers(6, 9), [self.chain(9)[h] for h in range(6, 10)])
        self.assertEqual(self.asked[-1], ("good", "blockchain.block.headers"))

    def test_falls_back_when_an_answer_is_short_or_malformed(self):
        bad = {h: "zz" * 80 for h in range(1, 10)}
        source = self.source({"short": {9: "00" * 80}, "bad": bad, "good": self.chain(9)})
        source.tip()
        self.assertEqual(source.headers(8, 9), [self.chain(9)[8], self.chain(9)[9]])

    def test_says_when_no_server_answers(self):
        source = self.source({"a": OSError("x"), "b": OSError("y")})
        with self.assertRaises(RuntimeError):
            source.tip()
        with self.assertRaises(RuntimeError):
            source.headers(1, 2)

    def test_hash_at_gives_the_hash_of_the_header_it_read(self):
        # Bitcoin's and Bitcoin Cash's shared first block.
        genesis = ("01000000" + "00" * 32 + "3ba3edfd7a7b12b27ac72c3e67768f617fc81bc3888a51323a9fb8aa4b1e5e4a"
                   + "29ab5f49" + "ffff001d" + "1dac2b7c")
        source = self.source({"good": {0: genesis}})
        got = source.hash_at(0)
        self.assertEqual(got, "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f")
        self.assertEqual(source.header(got), genesis)


class FindPaymentTest(unittest.TestCase):
    ADDR = "tb1qexample"

    def order(self):
        return {"id": 7, "btc_address": self.ADDR,
                "reservation": {"sats": 5001, "after": 100, "deadline": 112, "buyer": "g1buyer"}}

    def run_find(self, txs):
        import json as _json
        relay_bot.esplora = lambda path: _json.dumps(txs)
        return relay_bot.find_payment(self.order())

    @staticmethod
    def hexid(name):
        return name.encode().hex().ljust(64, "0")

    def tx(self, txid, height, outs, confirmed=True):
        return {"txid": self.hexid(txid), "status": {"confirmed": confirmed, "block_height": height, "block_hash": f"{height:064x}"},
                "vout": [{"scriptpubkey_address": a, "value": v} for a, v in outs]}

    def test_rejects_non_hex_ids_from_esplora(self):
        bad = self.tx("good", 106, [(self.ADDR, 5001)])
        bad["status"]["block_hash"] = 'x") + Evil("'
        self.assertIsNone(self.run_find([bad]))

    def test_finds_exact_payment_in_window(self):
        txs = [self.tx("wrongamount", 105, [(self.ADDR, 5000)]),
               self.tx("toolate", 113, [(self.ADDR, 5001)]),
               self.tx("tooearly", 100, [(self.ADDR, 5001)]),
               self.tx("good", 106, [(self.ADDR, 3000), (self.ADDR, 2001), ("other", 9)])]
        self.assertEqual(self.run_find(txs), (self.hexid("good"), 106, f"{106:064x}"))

    def test_settle_asks_relay_for_confirmations(self):
        import json as _json
        order = self.order()
        relay_bot.esplora = lambda path: _json.dumps([self.tx("good", 110, [(self.ADDR, 5001)])])

        class R:
            conf = 1
            calls = []
            def qeval_string(self, pkg, expr):
                return _json.dumps({"min_confirmations": 2} if expr.startswith("Config") else [order])
            def confirmations(self, h, bh):
                return self.conf
            def call(self, *a):
                self.calls.append(a)
                return 1

        class A:
            swap = "gno.land/r/x/btcswap"

        r, tried = R(), set()
        self.assertEqual(relay_bot.settle_once(r, A(), tried), 0)  # 1 of 2 confirmations by work
        relay_bot.esplora = lambda path: (_json.dumps([self.tx("good", 110, [(self.ADDR, 5001)])])
                                          if "/address/" in path else ("00" if path.endswith("/hex") else '{"merkle":[],"pos":0}'))
        r.conf = 2
        self.assertEqual(relay_bot.settle_once(r, A(), tried), 1)
        self.assertEqual(r.calls[0][1], "Claim")

    def test_finds_a_payment_to_an_address_typed_in_capitals(self):
        import json as _json
        relay_bot.esplora = lambda path: _json.dumps([self.tx("good", 110, [(self.ADDR, 5001)])])
        self.assertEqual(len(relay_bot.find_paid_txs(self.ADDR.upper(), 5001, 100, 112)), 1)

    def test_reads_every_page_of_reserved_orders(self):
        import json as _json
        orders = [{"id": i} for i in range(250, 0, -1)]

        class R:
            def qeval_string(self, pkg, expr):
                before = int(expr.split(",")[1]) if "Before" in expr else 10**9
                return _json.dumps([o for o in orders if o["id"] < before][:100])

        class Old(R):  # a realm without pages
            def qeval_string(self, pkg, expr):
                if "Before" in expr:
                    raise RuntimeError("undefined: OrdersBeforeJSON")
                return super().qeval_string(pkg, expr)

        self.assertEqual(relay_bot.reserved_orders(R(), "swap"), orders)
        self.assertEqual(relay_bot.reserved_orders(Old(), "swap"), orders[:100])

    def test_an_order_that_cannot_be_looked_up_does_not_stop_the_next(self):
        import json as _json
        bad, good = {**self.order(), "id": 9, "btc_address": "tb1qbad"}, self.order()

        def esplora(path):
            if "tb1qbad" in path:
                raise RuntimeError("503")
            if "/address/" in path:
                return _json.dumps([self.tx("good", 110, [(self.ADDR, 5001)])])
            return "00" if path.endswith("/hex") else '{"merkle":[],"pos":0}'
        relay_bot.esplora = esplora

        class R:
            def qeval_string(self, pkg, expr):
                return _json.dumps({"min_confirmations": 2} if expr.startswith("Config") else [bad, good])
            def confirmations(self, h, bh):
                return 2
            def call(self, *a):
                return 1

        class A:
            swap = "gno.land/r/x/btcswap"
        self.assertEqual(relay_bot.settle_once(R(), A(), set()), 1)

    def test_one_failing_realm_does_not_stop_the_others(self):
        ran, saved = [], (relay_bot.settle_once, relay_bot.settle_wall_once, relay_bot.settle_btcpay_once, relay_bot.mint_gnomes_once)

        def absent(*_):
            raise RuntimeError("package not found")
        try:
            relay_bot.settle_once = absent
            relay_bot.settle_wall_once = lambda *_: ran.append("wall")
            relay_bot.settle_btcpay_once = absent
            relay_bot.mint_gnomes_once = lambda *_: ran.append("gnomes")

            class A:
                swap, wall, btcpay, gnomes = "s", "w", ["p"], "g"
            relay_bot.settle_all(None, A(), set())
        finally:
            relay_bot.settle_once, relay_bot.settle_wall_once, relay_bot.settle_btcpay_once, relay_bot.mint_gnomes_once = saved
        self.assertEqual(ran, ["wall", "gnomes"])

    def test_wall_publishes_confirmed_posts(self):
        import json as _json
        post = {"id": 3, "sats": 2024, "after": 100, "deadline": 112, "status": "pending"}
        cfg = {"address": self.ADDR, "confirmations": 1}

        def esplora(path):
            if "/address/" in path:
                return _json.dumps([self.tx("paid", 105, [(self.ADDR, 2024)]), self.tx("other", 106, [(self.ADDR, 2025)])])
            return "00" if path.endswith("/hex") else '{"merkle":["ab"],"pos":4}'
        relay_bot.esplora = esplora

        class R:
            conf = 0
            calls = []
            def qeval_string(self, pkg, expr):
                return _json.dumps(cfg if expr.startswith("Config") else [post])
            def confirmations(self, h, bh):
                return self.conf
            def call(self, *a):
                self.calls.append(a)
                return 1

        class A:
            wall = "gno.land/r/x/btcwall"

        r, tried = R(), set()
        self.assertEqual(relay_bot.settle_wall_once(r, A(), tried), 0)  # not confirmed yet
        r.conf = 1
        self.assertEqual(relay_bot.settle_wall_once(r, A(), tried), 1)
        self.assertEqual(r.calls[0][1:3], ("Confirm", [3, "00", 105, "ab", 4]))
        self.assertEqual(relay_bot.settle_wall_once(r, A(), tried), 0)  # not sent twice

    def test_btcpay_settles_confirmed_invoices(self):
        import json as _json
        inv = {"id": 9, "address": self.ADDR, "sats": 2001, "after": 100, "deadline": 112, "confirmations": 2, "status": "open"}

        def esplora(path):
            if "/address/" in path:
                return _json.dumps([self.tx("paid", 104, [(self.ADDR, 2001)])])
            return "00" if path.endswith("/hex") else '{"merkle":["cd"],"pos":1}'
        relay_bot.esplora = esplora

        class R:
            conf = 1
            calls = []
            def qeval_string(self, pkg, expr):
                return _json.dumps([inv])
            def confirmations(self, h, bh):
                return self.conf
            def call(self, *a):
                self.calls.append(a)
                return 1

        class A:
            btcpay = "gno.land/r/x/btcpay"

        r, tried = R(), set()
        self.assertEqual(relay_bot.settle_btcpay_once(r, A(), tried), 0)  # the invoice wants 2 confirmations
        r.conf = 2
        self.assertEqual(relay_bot.settle_btcpay_once(r, A(), tried), 1)
        self.assertEqual(r.calls[0][1:3], ("Pay", [9, "00", 104, "cd", 1]))

    def test_btcpay_late_duplicate_does_not_block_the_real_payment(self):
        import json as _json
        inv = {"id": 9, "address": self.ADDR, "sats": 2001, "after": 100, "deadline": 140, "confirmations": 1, "status": "open"}

        def esplora(path):
            if "/address/" in path:  # newest first, as Esplora lists them
                return _json.dumps([self.tx("late", 130, [(self.ADDR, 2001)]), self.tx("paid", 104, [(self.ADDR, 2001)])])
            return "00" if path.endswith("/hex") else '{"merkle":["cd"],"pos":1}'
        relay_bot.esplora = esplora

        class R:
            calls = []
            def qeval_string(self, pkg, expr):
                return _json.dumps([inv])
            def confirmations(self, h, bh):
                return 5
            def call(self, pkg, func, args, *rest):
                self.calls.append(args[2])
                if args[2] == 130:
                    raise RuntimeError("btcpay: payment is outside the invoice's window")
                return 1

        class A:
            btcpay = "gno.land/r/x/btcpay"

        r = R()
        self.assertEqual(relay_bot.settle_btcpay_once(r, A(), set()), 1)
        self.assertEqual(r.calls, [104])  # the older, in-window payment goes first

    def test_pages_back_through_dust(self):
        import json as _json
        dust = [self.tx(f"dust{i}", 200 - i, [(self.ADDR, 1)]) for i in range(25)]
        pages = {"": dust, dust[-1]["txid"]: [self.tx("good", 106, [(self.ADDR, 5001)])]}
        relay_bot.esplora = lambda path: _json.dumps(pages[path.rsplit("/chain", 1)[1].lstrip("/")])
        self.assertEqual(relay_bot.find_payment(self.order()), (self.hexid("good"), 106, f"{106:064x}"))

    def test_mints_paid_gnomes_once(self):
        import json as _json
        G = "gno.land/r/x/btcgnomes"
        paid = [{"id": 4, "merchant_pkg": G}, {"id": 5, "merchant_pkg": G}, {"id": 6, "merchant_pkg": "gno.land/r/x/other"}]

        class R:
            calls = []
            def qeval_string(self, pkg, expr):
                if expr.startswith("InvoicesJSON"):
                    return _json.dumps(paid)
                return "1" if expr == "OrderOf(4).Gnome" else ""
            def call(self, pkg, func, args, *rest):
                self.calls.append((pkg, func))
                return 1

        class A:
            btcpay = ["gno.land/r/x/btcpay"]
            gnomes = G

        r = R()
        self.assertEqual(relay_bot.mint_gnomes_once(r, A()), 1)  # #4 already minted, #6 isn't a gnome
        self.assertEqual(r.calls, [(G, "ClaimPaid")])
        paid.pop(1)
        self.assertEqual(relay_bot.mint_gnomes_once(r, A()), 0)

    def test_ignores_unconfirmed(self):
        self.assertIsNone(self.run_find([self.tx("mempool", 0, [(self.ADDR, 5001)], confirmed=False)]))


if __name__ == "__main__":
    unittest.main()
