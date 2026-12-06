"""Grapheme clusters, widths, box, table, tree and fix_diagram against the JavaScript engine."""
import pytest
from conftest import fixture, snake

from asciify_engine import box, fix_diagram, grapheme_width, graphemes, pad_to, table, text_width, tree, wrap
from asciify_engine.diagram import _unicode

DATA = fixture('diagram.json')


def test_unicode_version():
    assert _unicode.UNICODE_VERSION == DATA['unicode']


@pytest.mark.parametrize('case', DATA['widths'], ids=[repr(c['text']) for c in DATA['widths']])
def test_width(case):
    assert graphemes(case['text']) == case['graphemes']
    assert [grapheme_width(g) for g in graphemes(case['text'])] == case['each']
    assert text_width(case['text']) == case['width']


def test_corpus():
    wrong = [c['text'] for c in DATA['corpus']
             if graphemes(c['text']) != c['graphemes'] or text_width(c['text']) != c['width'] or [grapheme_width(g) for g in c['graphemes']] != c['each']]
    assert not wrong, f'{len(wrong)} of {len(DATA["corpus"])}: {wrong[:5]!r}'


@pytest.mark.parametrize('case', DATA['pad'])
def test_pad(case):
    assert pad_to(case['text'], case['width'], case['align']) == case['expected']


@pytest.mark.parametrize('case', DATA['wrap'])
def test_wrap(case):
    assert wrap(case['text'], case['width']) == case['expected']


@pytest.mark.parametrize('case', DATA['boxes'])
def test_box(case):
    assert box(case['content'], **snake(case['options'])) == case['expected']


@pytest.mark.parametrize('case', DATA['tables'])
def test_table(case):
    assert table(case['rows'], **snake(case['options'])) == case['expected']


@pytest.mark.parametrize('case', DATA['trees'])
def test_tree(case):
    assert tree(case['input'], **case['options']) == case['expected']


def test_tree_key_order():
    # Object.entries puts array-index keys first, in numeric order.
    assert tree({'b': None, '10': None, 'a': None, '9': None}) == '├── 9\n├── 10\n├── b\n└── a'


@pytest.mark.parametrize('case', DATA['fixes'], ids=[str(i) for i in range(len(DATA['fixes']))])
def test_fix(case):
    got = fix_diagram(case['text'])
    want = case['expected']
    assert (got.text, got.changed, got.boxes) == (want['text'], want['changed'], want['boxes'])
