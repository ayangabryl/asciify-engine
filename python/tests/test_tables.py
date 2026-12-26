"""The curves the converter builds at import, bit for bit against the JavaScript engine's."""
from array import array

from conftest import fixture, unb64

from asciify_engine._js import js_pow
from asciify_engine.headless import blocks, grid


def f32(value):
    return array('f', unb64(value)).tolist()


def f64(value):
    return array('d', unb64(value)).tolist()


def test_to_linear():
    assert grid.TO_LINEAR.tolist() == f32(fixture('tables.json')['toLinear'])
    assert blocks.LINEAR.tolist() == f32(fixture('tables.json')['toLinear'])


def test_perceptual():
    assert grid.PERCEPTUAL.tolist() == f32(fixture('tables.json')['perceptual'])


def test_powered():
    for power, table in fixture('tables.json')['powered'].items():
        assert grid.powered_table(float(power)) == f32(table), power


def test_pow():
    t = fixture('tables.json')
    inputs = f64(t['powInputs'])
    assert [js_pow(x, 1 / 0.85) for x in inputs] == f64(t['powShape'])
    assert [js_pow(x, 1 / 2.4) for x in inputs] == f64(t['powSrgb'])
    assert [js_pow(x, 1 / (1.4 * 0.85)) for x in inputs] == f64(t['powGamma'])
    assert js_pow(1.45, 0.45) == t['inkLift']
