import { graphemes, graphemeWidth } from './width';

/*
 * Lines up a box-drawing diagram whose edges wander: a row one column too wide because an emoji or a CJK character takes
 * two columns, a right edge drawn a space short, a bottom border one dash long. Each box or table is found by its top
 * border; the column its rows mostly agree on for each edge is kept, and every row is padded or trimmed (spaces in its
 * cells, lines in its borders) so its edges fall there. Text is never cut: a row that cannot fit is left as it was.
 */

const TL = '┌╭╔┏╒╓+', TR = '┐╮╗┓╕╖+', BL = '└╰╚┗╘╙+', BR = '┘╯╝┛╛╜+';
const H = '─═━┄┈╌┅┉╍-=';
const V = '│║┃┆┊╎┇┋╏|';
const TD = '┬╦┳╤╥', TU = '┴╩┻╧╨', LJ = '├╠┣╞╟', RJ = '┤╣┫╡╢', X = '┼╬╋╪╫';

/** A row as columns: a wide character fills two (the second is ''), a zero-width one joins the column before it. */
function columns(line: string): string[] {
  const out: string[] = [];
  for (const g of graphemes(line)) {
    const w = graphemeWidth(g);
    if (w === 0 && out.length) out[out.length - 1] += g;
    else if (w === 2) out.push(g, '');
    else out.push(g);
  }
  return out;
}
/** Whether `c` is one of `set`'s characters (an empty cell, the second half of a wide character, never is). */
const has = (set: string, c: string | undefined) => !!c && c.length > 0 && set.includes(c);
const isH = (c: string | undefined) => has(H, c);
const isV = (c: string | undefined) => has(V, c);

interface Frame { top: number; bottom: number; left: number; right: number }

/** The boxes and tables in the grid: top border, bottom border, left and right edge as the top border has them. */
function frames(grid: string[][]): Frame[] {
  const found: Frame[] = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      if (!has(TL, row[c]) || !isH(row[c + 1])) continue;
      // Along the top border to its corner: lines, junctions and a title, never an edge.
      let right = -1, lines = 0;
      for (let k = c + 1; k < row.length; k++) {
        const ch = row[k];
        if (ch === '') continue;
        if (has(TR, ch) && !(ch === '+' && isH(row[k + 1]))) { right = k; break; }
        if (isH(ch)) { lines++; continue; }
        if (ch === '+' || has(TD, ch)) continue;
        if (isV(ch) || has(TL, ch)) break;
      }
      if (right < 0 || lines < 2) continue;
      // Down the left edge to the bottom corner, allowing the edge to wander a little.
      let bottom = -1;
      for (let k = r + 1; k < grid.length && bottom < 0; k++) {
        const near = nearest(grid[k], c, 3, ch => isV(ch) || has(LJ, ch) || has(BL, ch) || ch === '+');
        if (near < 0) break;
        if (has(BL, grid[k][near]) && (isH(grid[k][near + 1]) || has(TU, grid[k][near + 1] ?? ''))) {
          // An ASCII rule (+----+) with a row of cells right under it is a table's inner rule, not its bottom.
          const below = grid[k][near] === '+' && k + 1 < grid.length ? nearest(grid[k + 1], c, 3, isV) : -1;
          if (below < 0) bottom = k;
        }
      }
      if (bottom > r) found.push({ top: r, bottom, left: c, right });
    }
  }
  return found;
}

/** The column within `tol` of `at` holding a character `test` accepts, nearest first; -1 if none. */
function nearest(row: string[], at: number, tol: number, test: (ch: string) => boolean) {
  for (let d = 0; d <= tol; d++) {
    if (at - d >= 0 && test(row[at - d] ?? '')) return at - d;
    if (d && test(row[at + d] ?? '')) return at + d;
  }
  return -1;
}

const mode = (values: number[], prefer: number) => {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = prefer, most = counts.get(prefer) ?? 0;
  for (const [v, n] of counts) if (n > most) { best = v; most = n; }
  return best;
};

const isBorderRow = (row: string[], at: number) => {
  const ch = row[at];
  return has(TL, ch) || has(BL, ch) || has(LJ, ch) || (ch === '+' && isH(row[at + 1]));
};

/** Columns a stretch needs: its text without the padding or line after it, plus one column of that padding. */
function need(stretch: string[], border: boolean) {
  let k = stretch.length;
  while (k > 0 && (border ? isH(stretch[k - 1]) : stretch[k - 1] === ' ')) k--;
  return k + (k < stretch.length ? 1 : 0);
}

/**
 * One frame lined up: returns the rows it changed, or null when it was already in line or cannot be fixed. `inside` are the
 * frames within it, whose edges are skipped when reading its rows.
 */
function align(grid: string[][], f: Frame, inside: Frame[]): number[] | null {
  const rows = Array.from({ length: f.bottom - f.top + 1 }, (_, i) => f.top + i);
  // How many inner columns a table has: the junctions in its top border.
  let count = 0;
  for (let k = f.left + 1; k < f.right; k++) if (has(TD, grid[f.top][k]) || (grid[f.top][k] === '+' && isH(grid[f.top][k + 1]))) count++;
  // Each row's edges as drawn.
  const seen = rows.map(r => {
    const row = grid[r];
    const left = nearest(row, f.left, 3, ch => isV(ch) || has(TL, ch) || has(BL, ch) || has(LJ, ch) || ch === '+');
    if (left < 0) return null;
    const border = isBorderRow(row, left);
    const bars: number[] = [];
    if (border) {
      // A border runs from its corner past its junctions to the first closing corner.
      for (let k = left + 1; k < row.length; k++) {
        const ch = row[k];
        if (ch === '') continue;
        if (ch === '+' ? !isH(row[k + 1]) : has(TR, ch) || has(BR, ch) || has(RJ, ch)) { bars.push(k); break; }
        if (has(TD, ch) || has(TU, ch) || has(X, ch) || ch === '+') bars.push(k);
        else if (isV(ch) || has(TL, ch) || has(BL, ch)) return null;
      }
      if (!bars.length || !(has(TR, row[bars[bars.length - 1]]) || has(BR, row[bars[bars.length - 1]]) || has(RJ, row[bars[bars.length - 1]]) || row[bars[bars.length - 1]] === '+')) return null;
    } else {
      // The bars after the left edge, the edges of boxes nested inside skipped; this frame's are the first ones.
      const skip = new Set<number>();
      for (const g of inside) if (g.top < r && r < g.bottom) { skip.add(g.left); skip.add(g.right); }
      for (let k = left + 1; k < row.length && bars.length < count + 1; k++) if ((isV(row[k]) || has(RJ, row[k])) && !skip.has(k)) bars.push(k);
      if (!bars.length) return null;
    }
    return { row: r, left, bars, border };
  });
  if (seen.some(s => !s)) return null;
  const edges = seen as { row: number; left: number; bars: number[]; border: boolean }[];
  const L = mode(edges.map(e => e.left), f.left);
  // Each column's width: where most rows have it, but never less than the widest content needs.
  const full = edges.filter(e => e.bars.length === count + 1);
  if (!full.length) return null;
  const points = (e: { left: number; bars: number[] }) => [e.left, ...e.bars];
  const gaps = Array.from({ length: count + 1 }, (_, s) => {
    const spans = full.map(e => points(e)[s + 1] - points(e)[s] - 1);
    const needs = full.map(e => need(grid[e.row].slice(points(e)[s] + 1, points(e)[s + 1]), e.border));
    return Math.max(mode(spans, spans[0]), ...needs);
  });
  const targets = [L];
  for (const gap of gaps) targets.push(targets[targets.length - 1] + 1 + gap);
  let R = targets[targets.length - 1];
  // A row with fewer bars (a cell spanning columns) needs its whole width.
  for (const e of edges) if (e.bars.length !== count + 1) R = Math.max(R, L + 1 + need(grid[e.row].slice(e.left + 1, e.bars[e.bars.length - 1]), e.border));
  if (R !== targets[targets.length - 1]) {
    // The last column takes the extra width.
    targets[targets.length - 1] = R;
  }
  const changed: number[] = [];
  for (const e of edges) {
    const current = e.bars.length === count + 1 ? points(e) : [e.left, e.bars[e.bars.length - 1]];
    const want = e.bars.length === count + 1 ? targets : [L, R];
    if (want.every((t, k) => t === current[k])) continue;
    const next = refit(grid[e.row], current, want, e.border);
    if (!next) continue;
    grid[e.row] = next;
    changed.push(e.row);
  }
  return changed.length ? changed : null;
}

/** A row with its edges moved from `current` to `targets` by padding or trimming each stretch between them. */
function refit(row: string[], current: number[], targets: number[], border: boolean): string[] | null {
  const out = row.slice(0, current[0]);
  // Before the first edge: spaces may come or go.
  if (current[0] !== targets[0]) {
    const d = targets[0] - current[0];
    if (d > 0) out.push(...Array(d).fill(' '));
    else { for (let k = 0; k < -d; k++) { if (out[out.length - 1] !== ' ') return null; out.pop(); } }
  }
  for (let k = 0; k < current.length; k++) {
    out.push(row[current[k]]);
    if (k === current.length - 1) break;
    const stretch = row.slice(current[k] + 1, current[k + 1]);
    const want = targets[k + 1] - targets[k] - 1;
    const fitted = fit(stretch, want, border);
    if (!fitted) return null;
    out.push(...fitted);
  }
  out.push(...row.slice(current[current.length - 1] + 1));
  return out;
}

/** A stretch made `want` columns wide: borders by their own line character, cells by spaces at the end (then the start). */
function fit(stretch: string[], want: number, border: boolean): string[] | null {
  const out = stretch.slice();
  if (out.length === want) return out;
  if (border) {
    const line = out.find(isH) ?? '─';
    while (out.length < want) out.push(line);
    while (out.length > want) { const at = out.lastIndexOf(line); if (at < 0 || !isH(out[at])) return null; out.splice(at, 1); }
    return out;
  }
  while (out.length < want) out.push(' ');
  while (out.length > want) {
    if (out[out.length - 1] === ' ' && out[out.length - 2] === ' ') out.pop();
    else if (out[out.length - 1] === ' ' && out.length - 1 > 0 && out.slice(0, -1).some(ch => ch !== ' ')) {
      // The last space before the edge goes only when another space can take its place at the start.
      if (out[0] === ' ' && out[1] === ' ') out.shift(); else out.pop();
    } else if (out[0] === ' ' && out[1] === ' ') out.shift();
    else return null;
  }
  return out;
}

export interface FixResult {
  /** The diagram, lined up. */
  text: string;
  /** How many lines changed. */
  changed: number;
  /** Boxes and tables found. */
  boxes: number;
}

/**
 * Lines up a box-drawing diagram (Unicode or `+--+` ASCII): boxes, nested boxes, side-by-side boxes and tables whose edges
 * wander because of emoji, CJK characters or miscounted spaces. Text and everything outside the boxes are kept.
 */
export function fixDiagram(text: string): FixResult {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const grid = lines.map(line => columns(line.replace(/\t/g, '    ')));
  const touched = new Set<number>();
  let found = frames(grid).length;
  // One frame at a time, narrowest first (inner boxes before the boxes around them), found again after each: a fix moves
  // whatever stands to its right.
  for (let pass = 0; pass < 200; pass++) {
    const all = frames(grid).sort((a, b) => (a.right - a.left) - (b.right - b.left) || a.left - b.left || a.top - b.top);
    found = Math.max(found, all.length);
    let fixed = false;
    for (const f of all) {
      const inside = all.filter(g => g !== f && g.top > f.top && g.bottom < f.bottom && g.left > f.left && g.right < f.right);
      const changed = align(grid, f, inside);
      if (changed) { changed.forEach(r => touched.add(r)); fixed = true; break; }
    }
    if (!fixed) break;
  }
  const out = grid.map((row, r) => (touched.has(r) ? row.join('').replace(/\s+$/, '') : lines[r]));
  return { text: out.join('\n'), changed: [...touched].filter(r => out[r] !== lines[r]).length, boxes: found };
}
