# Text diagrams: boxes, tables, trees and the fixer (4.39)

`asciify-engine/diagram` draws text that lines up in a terminal, a code block or a README, and lines up diagrams that do not.
It counts columns as a terminal does: a CJK character or an emoji takes two, an accent or a joiner none. No DOM and no
dependencies, so it runs in Node, workers, edge runtimes and the browser.

## Fix a diagram before showing it

Box-drawing diagrams written by a model drift: an emoji or a CJK character takes two columns but is counted as one, a right
edge lands a space short, a border is a dash long. `fixDiagram` finds each box and table by its top border and puts every
row's edges back in line. It only adds or removes padding and border lines; a box too narrow for its text grows.

```ts
import { fixDiagram } from 'asciify-engine/diagram';

const { text, changed, boxes } = fixDiagram(diagram);
```

```bash
pbpaste | npx asciify-engine --fix          # the clipboard, lined up
npx asciify-engine --fix docs/arch.txt -o docs/arch.txt
```

It handles Unicode box drawing (`┌─┐ ╭─╮ ╔═╗ ┏━┓`) and ASCII (`+--+`), nested boxes, boxes side by side with arrows between
them, titles in a top border, and tables with junctions (`┬ ┼ ┴`). Text outside the boxes is kept as it is. When writing a
diagram for someone, run it through the fixer (or the MCP tool `asciify_fix_diagram`) before showing it.

## Draw them right the first time

```ts
import { box, table, tree } from 'asciify-engine/diagram';

box(['🚀 Deploy', '小明 ok'], { title: 'Steps' });
// ╭─ Steps ───╮
// │ 🚀 Deploy │
// │ 小明 ok   │
// ╰───────────╯

table([['Name', 'Score'], ['小明', 90], ['Ann 🎉', 100]]);
// ┌────────┬───────┐
// │ Name   │ Score │
// ├────────┼───────┤
// │ 小明   │    90 │
// │ Ann 🎉 │   100 │
// └────────┴───────┘

tree(['src/a.ts', 'src/b/c.ts', 'README.md']);
// ├── src
// │   ├── a.ts
// │   └── b
// │       └── c.ts
// └── README.md
```

| Function | Options |
| --- | --- |
| `box(text \| lines, options)` | `border` (`rounded` default, `single`, `double`, `heavy`, `ascii`, `none`), `title`, `titleAlign`, `align`, `padding` (`[vertical, horizontal]`, default `[0, 1]`), `width` (wraps) |
| `table(rows, options)` | `header` (default true), `border` (as above, plus `markdown` for a GitHub table), `align` (one or one a column; default numbers right), `padding`, `rules` (between body rows), `maxColumnWidth` (wraps) |
| `tree(input, options)` | `input`: a list of paths, a nested object (`{ src: { 'a.ts': null } }`) or `{ name, children }`; `style`: `unicode` or `ascii` |
| `sparkline(values, options)` | Inline Unicode block sparkline (`▁▂▃▄▅▆▇█`) from numeric series |
| `brailleChart(values, options)` | High-resolution 2×4 Braille line/area chart for terminals, logs & READMEs |
| `barChart(items, options)` | Horizontal CJK/emoji-safe labelled bar chart with automatic value alignment |
| `textWidth(text)`, `padTo(text, width, align)`, `wrap(text, width)`, `graphemes(text)` | The measuring underneath, for your own layouts |

## For agents

The MCP server (`npx asciify-engine mcp`, [cli.md](cli.md#as-an-mcp-server-438)) has `asciify_fix_diagram`, `asciify_table`,
`asciify_box` and `asciify_tree`. A table of data, a file tree or a box for a reply: draw it with these rather than by hand.
