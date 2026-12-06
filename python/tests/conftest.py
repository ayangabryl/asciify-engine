import base64
import json
import zlib
from pathlib import Path

import pytest

from asciify_engine import AsciiGrid

FIXTURES = Path(__file__).parent / 'fixtures'
_loaded = {}


def fixture(name):
    if name not in _loaded:
        _loaded[name] = json.loads((FIXTURES / name).read_text(encoding='utf-8'))
    return _loaded[name]


def unb64(value):
    return None if value is None else base64.b64decode(value)


def grid_of(stored):
    return AsciiGrid(stored['columns'], stored['rows'], stored['lines'], unb64(stored['colors']), stored['background'], stored['cellAspect'],
                     unb64(stored.get('backgrounds')), unb64(stored.get('alpha')))


SNAKE = {'cellAspect': 'cell_aspect', 'fontSize': 'font_size', 'fontFamily': 'font_family', 'lineHeight': 'line_height', 'titleAlign': 'title_align',
         'maxColumnWidth': 'max_column_width'}


def snake(options):
    return {SNAKE.get(k, k): v for k, v in options.items()}


def pictures():
    stored = fixture('grids.json')['pictures']
    return {k: {'data': zlib.decompress(base64.b64decode(p['data'])), 'width': p['width'], 'height': p['height'], 'channels': p['channels']} for k, p in stored.items()}


@pytest.fixture(scope='session')
def pixels():
    return pictures()
