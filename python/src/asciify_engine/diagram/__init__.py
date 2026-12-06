# Port of engine/src/diagram.ts: text diagrams that line up. Boxes, tables and trees measured by the columns their characters
# take (CJK and emoji take two), and fix_diagram, which lines up a box-drawing diagram whose edges wander, as AI-drawn ones do.
from .draw import BORDERS, box, table, tree
from .fix import FixResult, fix_diagram
from .width import grapheme_width, graphemes, pad_to, text_width, wrap

__all__ = ['BORDERS', 'FixResult', 'box', 'fix_diagram', 'grapheme_width', 'graphemes', 'pad_to', 'table', 'text_width', 'tree', 'wrap']
