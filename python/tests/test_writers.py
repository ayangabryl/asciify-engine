"""grid_to_text, grid_to_ansi, grid_to_svg, grid_to_html and grids_to_animated_svg against the JavaScript engine."""
import pytest
from conftest import fixture, grid_of, snake

from asciify_engine import grid_to_ansi, grid_to_html, grid_to_svg, grid_to_text, grids_to_animated_svg

DATA = fixture('writers.json')
GRIDS = {k: grid_of(g) for k, g in DATA['grids'].items()}
CASES = DATA['cases']
WRITERS = {'text': grid_to_text, 'ansi': grid_to_ansi, 'svg': grid_to_svg, 'html': grid_to_html}


def name(case):
    return f"{case['fn']}:{case.get('grid') or '+'.join(case['grids'])}:{case['options']}"


@pytest.mark.parametrize('case', CASES, ids=[name(c) for c in CASES])
def test_writer(case):
    if case['fn'] == 'animated':
        got = grids_to_animated_svg([GRIDS[g] for g in case['grids']], **snake(case['options']))
    else:
        got = WRITERS[case['fn']](GRIDS[case['grid']], **snake(case['options']))
    assert got == case['expected']
