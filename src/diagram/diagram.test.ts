import { describe, expect, it } from 'vitest';
import { barChart, box, brailleChart, fixDiagram, graphemes, sparkline, table, textWidth, tree } from '../diagram';

const widths = (text: string) => text.split('\n').map(textWidth);
/** Each line's last column holding one of `char`'s characters. */
const edges = (text: string, char: RegExp) => text.split('\n').map(line => { let col = 0, last = -1; for (const g of graphemes(line)) { if (char.test(g)) last = col; col += textWidth(g); } return last; });

describe('textWidth', () => {
  it('counts CJK and emoji as two columns, marks and joiners as none', () => {
    expect(textWidth('abc')).toBe(3);
    expect(textWidth('小明')).toBe(4);
    expect(textWidth('🚀')).toBe(2);
    expect(textWidth('👩‍💻')).toBe(2);
    expect(textWidth('🇯🇵')).toBe(2);
    expect(textWidth('é')).toBe(1);
    expect(textWidth('é')).toBe(1);
    expect(textWidth('✅ done')).toBe(7);
    expect(textWidth('ｱｲｳ')).toBe(3);
  });

  it('follows Unicode 17: text-style symbols take one column, newer wide characters two', () => {
    expect(textWidth('🌡')).toBe(1);
    expect(textWidth('🌡️')).toBe(2);
    expect(textWidth('🕹')).toBe(1);
    expect(textWidth('䷀')).toBe(2);
    expect(textWidth('𝌀')).toBe(2);
    expect(textWidth('☰')).toBe(2);
    expect(textWidth('𖿰')).toBe(2);
  });
});

describe('box and table', () => {
  it('draws a box whose edges line up around emoji and CJK', () => {
    const out = box(['🚀 Deploy', '小明 ok', 'plain'], { title: 'Steps' });
    expect(new Set(widths(out)).size).toBe(1);
    expect(out.split('\n')[0]).toMatch(/^╭─ Steps ─*╮$/);
  });
  it('draws a table with every border in line, numbers to the right', () => {
    const out = table([['Name', 'Score'], ['小明', 90], ['Ann 🎉', 100]]);
    expect(new Set(widths(out)).size).toBe(1);
    const lines = out.split('\n');
    expect(lines[3]).toMatch(/│ 小明\s+│\s+90 │/);
    expect(lines[2].startsWith('├')).toBe(true);
  });
  it('writes a GitHub table', () => {
    expect(table([['a', 'b'], ['1', '2']], { border: 'markdown' }).split('\n')).toEqual(['|   a |   b |', '|----:|----:|', '|   1 |   2 |']);
    expect(table([['name', 'x'], ['ann', 'y']], { border: 'markdown' }).split('\n')).toEqual(['| name | x   |', '|------|-----|', '| ann  | y   |']);
  });
  it('draws a tree from paths', () => {
    expect(tree(['src/a.ts', 'src/b/c.ts', 'README.md'])).toBe(['├── src', '│   ├── a.ts', '│   └── b', '│       └── c.ts', '└── README.md'].join('\n'));
    expect(tree({ name: 'app', children: ['x', { name: 'y', children: ['z'] }] })).toBe(['app', '├── x', '└── y', '    └── z'].join('\n'));
  });
});

describe('fixDiagram', () => {
  it('lines up a box an emoji pushed out of line', () => {
    // As an AI writes it: each emoji counted as one column, so those rows run one column long.
    const broken = ['┌──────────────┐', '│ 🚀 Deploy     │', '│ ✅ Tests      │', '│ Done         │', '└──────────────┘'].join('\n');
    const { text, changed } = fixDiagram(broken);
    expect(changed).toBe(2);
    expect(new Set(widths(text)).size).toBe(1);
    expect(text).toContain('🚀 Deploy');
  });

  it('lines up ASCII boxes side by side, with the arrow between them', () => {
    const broken = ['+--------+     +---------+', '| Client | --> | Server |', '+--------+     +---------+'].join('\n');
    const { text } = fixDiagram(broken);
    expect(text.split('\n')[1]).toBe('| Client | --> | Server  |');
  });

  it('lines up a table with CJK cells, junctions included', () => {
    // Each CJK character counted as one column: the row runs two long, in its first cell.
    const broken = ['┌──────┬───────┐', '│ Name │ Score │', '├──────┼───────┤', '│ 小明   │ 90    │', '│ Ann  │ 100   │', '└──────┴───────┘'].join('\n');
    const { text } = fixDiagram(broken);
    const lines = text.split('\n');
    expect(new Set(widths(text)).size).toBe(1);
    expect(edges(text, /[│┐┤┘]/)).toEqual(Array(6).fill(15));
    expect(edges(text, /[┬┼┴]/).filter(e => e >= 0)).toEqual([7, 7, 7]);
    // The inner bar of every body row under the junctions.
    for (const at of [1, 3, 4]) expect(edges(lines[at].replace(/│\s*$/, ''), /│/)[0]).toBe(7);
    expect(lines[3]).toContain('小明');
  });

  it('lines up nested boxes', () => {
    const broken = ['╭──────────────────╮', '│ outer            │', '│ ┌────────────┐   │', '│ │ 日本語        │   │', '│ └────────────┘   │', '╰──────────────────╯'].join('\n');
    const { text } = fixDiagram(broken);
    expect(new Set(widths(text)).size).toBe(1);
    const inner = edges(text, /[┐│┘]/);
    expect(inner[2]).toBe(inner[3]);
  });

  it('extends or trims a border that is a dash off', () => {
    const broken = ['┌────────┐', '│ abcdef │', '└─────────┘'].join('\n');
    expect(fixDiagram(broken).text.split('\n')[2]).toBe('└────────┘');
  });

  it('leaves a diagram in line, and text that is no diagram, as it is', () => {
    const fine = box(['ok', 'fine'], { border: 'single' });
    expect(fixDiagram(fine)).toMatchObject({ text: fine, changed: 0 });
    const prose = 'a + b = c\n|x| is the size of x\n--> and <-- arrows';
    expect(fixDiagram(prose)).toMatchObject({ text: prose, changed: 0 });
  });

  it('never cuts text: a box too narrow for what it holds grows to fit it', () => {
    const broken = ['┌───┐', '│ longer │', '└───┘'].join('\n');
    expect(fixDiagram(broken).text).toBe(['┌────────┐', '│ longer │', '└────────┘'].join('\n'));
  });

  it('widens a box drawn as if CJK took one column each', () => {
    // The border counts 小明 as two columns, as a model does; on screen it takes four.
    const broken = ['┌────┐', '│ 小明 │', '└────┘'].join('\n');
    const { text } = fixDiagram(broken);
    expect(text).toBe(['┌──────┐', '│ 小明 │', '└──────┘'].join('\n'));
  });

  it('widens a table column and the borders and rules around it', () => {
    const broken = ['┌────┬────┐', '│ 名前 │ 点 │', '├────┼────┤', '│ 小明 │ 90 │', '└────┴────┘'].join('\n');
    const { text } = fixDiagram(broken);
    expect(new Set(widths(text)).size).toBe(1);
    expect(edges(text, /[┬┼┴]/).filter(e => e >= 0)).toEqual([7, 7, 7]);
  });

  it('widens an ASCII table across its header rule', () => {
    const broken = ['+----+----+', '| ab | cd |', '+----+----+', '| 小明 | 90 |', '| x  | 1  |', '+----+----+'].join('\n');
    const { text } = fixDiagram(broken);
    expect(new Set(widths(text)).size).toBe(1);
    expect(text.split('\n')[0]).toBe('+------+----+');
  });

  it('keeps ASCII boxes stacked one under another apart', () => {
    const stacked = ['+---+', '| a |', '+---+', '+-------+', '| wider |', '+-------+'].join('\n');
    expect(fixDiagram(stacked).text).toBe(stacked);
  });

  it('changes nothing the second time', () => {
    const fixtures = [
      ['┌──────────────┐', '│ 🚀 Deploy     │', '└──────────────┘'],
      ['+--------+     +---------+', '| Client | --> | Server |', '+--------+     +---------+'],
      ['+----+----+', '| ab | cd |', '+----+----+', '| 小明 | 90 |', '+----+----+'],
      ['╭──────────────────╮', '│ ┌────────────┐   │', '│ │ 日本語        │   │', '│ └────────────┘   │', '╰──────────────────╯'],
      ['┌────┬────┐', '│ 名前 │ 点 │', '├────┼────┤', '│ 小明 │ 90 │', '└────┴────┘'],
    ].map(lines => lines.join('\n'));
    for (const fixture of fixtures) {
      const once = fixDiagram(fixture).text;
      expect(fixDiagram(once)).toMatchObject({ text: once, changed: 0 });
    }
  });

  it('keeps a title in the top border', () => {
    const broken = ['╭─ Plan ────╮', '│ 🚀 ship it  │', '╰───────────╯'].join('\n');
    const { text } = fixDiagram(broken);
    expect(new Set(widths(text)).size).toBe(1);
    expect(text.split('\n')[0]).toMatch(/^╭─ Plan ─+╮$/);
  });
});

describe('charts (sparkline, brailleChart, barChart)', () => {
  it('renders sparklines with scaling, resampling, NaN gaps, and ANSI color gradients', () => {
    expect(sparkline([])).toBe('');
    expect(sparkline([0, 2, 4, 6, 8])).toBe('▁▃▅▆█');
    expect(sparkline([1, Number.NaN, 5])).toBe('▁ █');
    expect(graphemes(sparkline([0, 10], { width: 5 }))).toHaveLength(5);
    const colored = sparkline([1, 5, 9], { color: ['#2266ff', '#ff6622'] });
    expect(colored).toContain('\x1b[38;2;');
    expect(colored).toContain('\x1b[0m');
  });

  it('renders 2x4 Unicode Braille line and area charts with axes, title, legend, and multi-series ANSI color', () => {
    const line = brailleChart([0, 2, 5, 3, 8, 6, 10], { width: 14, height: 4 });
    const rows = line.split('\n');
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(graphemes(r)).toHaveLength(14);
      for (const ch of graphemes(r)) {
        const cp = ch.codePointAt(0)!;
        expect(cp).toBeGreaterThanOrEqual(0x2800);
        expect(cp).toBeLessThanOrEqual(0x28ff);
      }
    }

    const multi = brailleChart(
      [
        { label: 'CPU', values: [10, 30, 60, 40, 80], color: '#58c4ff', style: 'area' },
        { label: 'MEM', values: [20, 25, 35, 50, 55], color: '#ff8a5b', style: 'line' },
      ],
      { width: 16, height: 5, axes: true, title: 'Telemetry', xLabels: ['0s', '5s'] },
    );
    expect(multi).toContain('Telemetry');
    expect(multi).toContain('┤');
    expect(multi).toContain('└' + '─'.repeat(16));
    expect(multi).toContain('CPU');
    expect(multi).toContain('MEM');
    expect(multi).toContain('\x1b[38;2;');
  });

  it('renders width-aligned horizontal bar charts with eighth-block precision, CJK/emoji alignment, sorting, and colors', () => {
    const out = barChart(
      [
        { label: 'Rust 🦀', value: 92, color: '#ff8844' },
        { label: '日本語', value: 64 },
        { label: 'TS', value: 88 },
      ],
      { width: 20, sort: 'desc', title: 'Benchmarks' },
    );
    const lines = out.split('\n');
    expect(lines[0]).toBe('Benchmarks');
    expect(lines[1]).toContain('Rust 🦀');
    expect(lines[2]).toContain('TS');
    expect(lines[3]).toContain('日本語');
    // Every `│` divider aligns to the exact same visual column despite emoji & CJK labels!
    const pipes = lines.slice(1).map(l => textWidth(l.split('│')[0]));
    expect(new Set(pipes).size).toBe(1);
    expect(lines[1]).toContain('\x1b[38;2;255;136;68m');

    const fromRecord = barChart({ A: 10, B: 5 }, { width: 10, barChar: '#' });
    expect(fromRecord).toContain('########## 10');
    expect(fromRecord).toContain('##### 5');
  });
});
