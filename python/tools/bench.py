"""Times the converter on the fixture photo (768×432, cropped to 640×360). Run: python tools/bench.py"""
import base64
import json
import sys
import time
import zlib
from pathlib import Path

from asciify_engine import to_ascii_grid, to_block_grid

stored = json.loads((Path(__file__).parent.parent / 'tests' / 'fixtures' / 'grids.json').read_text())['pictures']['photo']
full = zlib.decompress(base64.b64decode(stored['data']))
W, H = stored['width'], stored['height']
crop = b''.join(full[(y * W + 64) * 4:(y * W + 64 + 640) * 4] for y in range(36, 36 + 360))
photo = {'data': crop, 'width': 640, 'height': 360}


def best(label, fn, runs=3):
    times = []
    for _ in range(runs):
        t = time.perf_counter()
        fn()
        times.append(time.perf_counter() - t)
    print(f'{label:<44} {min(times) * 1000:7.0f} ms')


print(f'Python {sys.version.split()[0]}')
best('640×360, 100 columns, shape', lambda: to_ascii_grid(photo, columns=100))
best('640×360, 100 columns, shape, color', lambda: to_ascii_grid(photo, columns=100, color=True))
best('640×360, 100 columns, tone', lambda: to_ascii_grid(photo, columns=100, mode='tone'))
best('640×360, 160 columns, shape', lambda: to_ascii_grid(photo, columns=160))
best('640×360, 100 columns, braille', lambda: to_block_grid(photo, columns=100))
best('640×360, 100 columns, half, color', lambda: to_block_grid(photo, columns=100, mode='half', color=True))
best('768×432, 80 columns, shape', lambda: to_ascii_grid({'data': full, 'width': W, 'height': H}, columns=80))
