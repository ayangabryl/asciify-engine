"""to_ascii_grid and to_block_grid against the JavaScript engine: same characters, same colours, every case."""
import base64

import pytest
from conftest import fixture, snake

from asciify_engine import to_ascii_grid, to_block_grid

CASES = fixture('grids.json')['cases']


def b64(value):
    return None if value is None else base64.b64encode(value).decode()


@pytest.mark.parametrize('case', CASES, ids=[c['name'] for c in CASES])
def test_grid(case, pixels):
    convert = to_block_grid if case['fn'] == 'block' else to_ascii_grid
    got = convert(pixels[case['picture']], **snake(case['options']))
    want = case['expected']
    assert (got.columns, got.rows) == (want['columns'], want['rows'])
    assert got.lines == want['lines']
    assert b64(got.colors) == want['colors']
    assert b64(got.backgrounds) == want['backgrounds']
    assert b64(got.alpha) == want['alpha']
    assert got.background == want['background']
    assert got.cell_aspect == want['cellAspect']
