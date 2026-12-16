"""Fresh Bitcoin testnet4 addresses for the desk, made offline with the standard library only, and
the check that an address on either list is well formed.

Every order needs an address no order used before. The owner makes a batch once: the private keys
go to a file only the owner keeps, the addresses to desk/payouts.<network>.txt, which is all
the desk reads.
Keys are for testnet4 only: this is not constant-time code, so never use it for keys that hold BTC.
"""
import hashlib
import secrets

P = 2**256 - 2**32 - 977
N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
G = (0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798,
     0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8)
CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def _add(a, b):
    if a is None:
        return b
    if b is None:
        return a
    if a[0] == b[0] and (a[1] + b[1]) % P == 0:
        return None
    if a == b:
        m = 3 * a[0] * a[0] * pow(2 * a[1], -1, P) % P
    else:
        m = (b[1] - a[1]) * pow(b[0] - a[0], -1, P) % P
    x = (m * m - a[0] - b[0]) % P
    return x, (m * (a[0] - x) - a[1]) % P


def public_key(secret):
    """Compressed public key of a 32-byte secret."""
    k = int.from_bytes(secret, "big")
    if not 0 < k < N:
        raise ValueError("secret out of range")
    point, step = None, G
    while k:
        if k & 1:
            point = _add(point, step)
        step = _add(step, step)
        k >>= 1
    return bytes([2 + (point[1] & 1)]) + point[0].to_bytes(32, "big")


def _polymod(values):
    chk = 1
    for v in values:
        top = chk >> 25
        chk = (chk & 0x1FFFFFF) << 5 ^ v
        for i, g in enumerate((0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3)):
            chk ^= g if (top >> i) & 1 else 0
    return chk


def _expand(hrp):
    return [ord(c) >> 5 for c in hrp] + [0] + [ord(c) & 31 for c in hrp]


def p2wpkh_address(pubkey, hrp="tb"):
    program = hashlib.new("ripemd160", hashlib.sha256(pubkey).digest()).digest()
    data, acc, bits = [0], 0, 0  # witness version 0, then the program in 5-bit groups
    for byte in program:
        acc, bits = acc << 8 | byte, bits + 8
        while bits >= 5:
            bits -= 5
            data.append(acc >> bits & 31)
    poly = _polymod(_expand(hrp) + data + [0] * 6) ^ 1
    data += [poly >> 5 * (5 - i) & 31 for i in range(6)]
    return hrp + "1" + "".join(CHARSET[d] for d in data)


def is_testnet_p2wpkh(address):
    """A well-formed tb1q… address with a 20-byte program (checksum included)."""
    return address.startswith("tb1q") and len(address) == 42 and _checksum(address) == 1


def is_mainnet_address(address):
    """A well-formed bc1q… or bc1p… address every wallet can pay: native segwit, or taproot (checksum included)."""
    if address.startswith("bc1q"):
        # 20-byte programs (one key) and 32-byte ones (scripts); BIP173's checksum
        return len(address) in (42, 62) and _checksum(address) == 1 and _padded(address)
    return address.startswith("bc1p") and len(address) == 62 and _checksum(address) == 0x2BC830A3 and _padded(address)  # BIP350


def _checksum(address):
    if any(c not in CHARSET for c in address[3:]):
        return None
    return _polymod(_expand(address[:2]) + [CHARSET.index(c) for c in address[3:]])


def _padded(address):
    """The bits left over after the program's last byte are zero, as BIP173 wants."""
    program = address[4:-6]
    return CHARSET.index(program[-1]) & ((1 << len(program) * 5 % 8) - 1) == 0


def wif(secret):
    """Testnet wallet import format, for a compressed key."""
    body = b"\xef" + secret + b"\x01"
    body += hashlib.sha256(hashlib.sha256(body).digest()).digest()[:4]
    n, out = int.from_bytes(body, "big"), ""
    while n:
        n, r = divmod(n, 58)
        out = B58[r] + out
    return out


def new_key():
    """(address, WIF) of a new random key."""
    while True:
        secret = secrets.token_bytes(32)
        if 0 < int.from_bytes(secret, "big") < N:
            return p2wpkh_address(public_key(secret)), wif(secret)
