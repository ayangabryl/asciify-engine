# JavaScript number and string semantics the ports rely on, where Python's differ.
import math
from decimal import ROUND_HALF_UP, Decimal

# JavaScript's \s, trim() and trimEnd() whitespace: WhiteSpace and LineTerminator (Python's also takes \x1c-\x1f and \x85).
SPACE = '\t\n\x0b\x0c\r \xa0                　﻿'
SPACE_CLASS = '[\\t\\n\\x0b\\x0c\\r \\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]'


def trim(s):
    return s.strip(SPACE)


def trim_end(s):
    return s.rstrip(SPACE)


def js_round(x):
    """Math.round: halves toward +infinity."""
    f = math.floor(x)
    return f + 1 if x - f >= 0.5 else f


def js_pow(x, y):
    """`x ** y` as V8 computes it: fdlibm's exact cases for 2, 1 and 0.5, the platform's pow otherwise."""
    if y == 2:
        return x * x
    if y == 1:
        return x
    if y == 0.5 and x >= 0 and math.copysign(1, x) > 0:
        return math.sqrt(x)
    return math.pow(x, y)


if hasattr(math, 'cbrt'):
    js_cbrt = math.cbrt
else:
    def js_cbrt(x):
        """Math.cbrt fallback for Python < 3.11."""
        if x == 0:
            return 0.0
        return math.copysign(math.pow(abs(x), 1.0 / 3.0), x)


def to_uint8(x):
    """A store into a Uint8Array: truncated toward zero, then modulo 256 (NaN and infinities are 0)."""
    if x != x or x in (math.inf, -math.inf):
        return 0
    return int(x) & 255


def number(x):
    """String(x) for a number: shortest round-trip digits, fixed between 1e-7 and 1e21, exponential outside."""
    if isinstance(x, bool):
        return 'true' if x else 'false'
    if isinstance(x, int) and abs(x) < 2 ** 53:
        return str(x)
    x = float(x)
    if x != x:
        return 'NaN'
    if x in (math.inf, -math.inf):
        return 'Infinity' if x > 0 else '-Infinity'
    if x == 0:
        return '0'
    sign, digits, exp = Decimal(repr(x)).normalize().as_tuple()
    s = ''.join(map(str, digits))
    k, n = len(s), exp + len(s)
    if k <= n <= 21:
        out = s + '0' * (n - k)
    elif 0 < n <= 21:
        out = s[:n] + '.' + s[n:]
    elif -6 < n <= 0:
        out = '0.' + '0' * -n + s
    else:
        e = n - 1
        out = (s if k == 1 else s[0] + '.' + s[1:]) + 'e' + ('+' if e > 0 else '-') + str(abs(e))
    return ('-' if sign else '') + out


def string(value):
    """String(value) for the values a cell or a box may hold."""
    if value is None:
        return 'null'
    if isinstance(value, str):
        return value
    if isinstance(value, (bool, int, float)):
        return number(value)
    return str(value)


def to_fixed(x, digits):
    """Number.prototype.toFixed: the exact binary value rounded half away from zero; '-' kept on a negative that rounds to 0."""
    x = float(x)
    if x != x:
        return 'NaN'
    if abs(x) >= 1e21:
        return number(x)
    if x == 0:
        x = 0.0
    q = Decimal(abs(x)).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    return ('-' if x < 0 else '') + format(q, 'f')
