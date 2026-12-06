"""image_to_grid reads a lossless file to the same pixels, so to the same grid as the JavaScript engine; and the CLI."""
import subprocess
import sys

import pytest
from conftest import fixture, snake

from asciify_engine import fix_diagram, image_to_grid

Image = pytest.importorskip('PIL.Image')
CASES = {c['name']: c for c in fixture('grids.json')['cases']}


@pytest.mark.parametrize('name', ['transparent/0', 'transparent/9', 'rgb/13', 'block/half/transparent/1', 'block/braille/noise/0'])
def test_png(name, pixels, tmp_path):
    case = CASES[name]
    p = pixels[case['picture']]
    mode = {4: 'RGBA', 3: 'RGB', 1: 'L'}[p['channels']]
    path = tmp_path / 'picture.png'
    Image.frombytes(mode, (p['width'], p['height']), p['data']).save(path)
    got = image_to_grid(path, **snake(case['options']))
    assert got.lines == case['expected']['lines']


def test_cli_image(pixels, tmp_path):
    case = CASES['photo/0']
    p = pixels['photo']
    path = tmp_path / 'photo.png'
    Image.frombytes('RGBA', (p['width'], p['height']), p['data']).save(path)
    out = subprocess.run([sys.executable, '-m', 'asciify_engine', str(path), '-w', '100'], capture_output=True, text=True, encoding='utf-8', check=True)
    assert out.stdout.rstrip('\n').split('\n') == case['expected']['lines']


def test_cli_fix(tmp_path):
    text = '\n'.join(['┌──────┬───────┐', '│ Name │ Score │', '├──────┼───────┤', '│ 小明   │ 90    │', '└──────┴───────┘'])
    out = subprocess.run([sys.executable, '-m', 'asciify_engine', '--fix'], input=text, capture_output=True, text=True, encoding='utf-8', check=True)
    assert out.stdout == fix_diagram(text).text + '\n'
