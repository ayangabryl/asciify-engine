import { GLYPH_CHARS, GLYPH_COLS, GLYPH_ROWS } from './glyph-table';
import type { AsciiGlyphs } from './grid';

export interface MeasureGlyphsOptions {
  /** The size the text is shown at, in CSS px. Default 14. */
  size?: number;
  /** Font weight. Default 400. */
  weight?: number | string;
  /** Line height as a multiple of the size; default the font's own (ascent plus descent), as a `<pre>` at `line-height: normal` comes close to. */
  lineHeight?: number;
  /** What the text sits on: 'dark' (light characters, the default) or 'light' (dark characters). Match `toAsciiGrid`'s `background`. */
  background?: 'dark' | 'light';
  /** Device pixels per CSS px the text is drawn at. Default the screen's (`devicePixelRatio`), at most 3. */
  pixelRatio?: number;
}

const SHAPE_SIZE = 120;
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
function pen(width: number, height: number): Pen | null {
  const w = Math.max(1, Math.ceil(width)), h = Math.max(1, Math.ceil(height));
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas.getContext('2d', { willReadFrequently: true });
}

/**
 * Measures a font as `toAsciiGrid` matches characters: where each printable ASCII character puts its strokes, and how much
 * light it gives off at the size, weight, background and pixel density the text will be shown at, anti-aliasing included, so
 * tones come out true in that font on that screen. Pass the result as `glyphs` to `toAsciiGrid`, `imageToAsciiGrid` or the
 * GPU converter. Needs a 2D canvas (a browser or a worker) and resolves once the font has loaded. A font the browser does not
 * have measures as its fallback, which is what the reader would see.
 *
 * ```ts
 * const glyphs = await measureGlyphs('"JetBrains Mono", monospace', { size: 12 });
 * const grid = imageToAsciiGrid(img, { columns: 120, glyphs });
 * ```
 */
export async function measureGlyphs(family: string, options: MeasureGlyphsOptions = {}): Promise<AsciiGlyphs> {
  const size = Math.max(4, Math.min(200, options.size ?? 14)), weight = options.weight ?? 400;
  const ratio = Math.max(1, Math.min(3, options.pixelRatio ?? (typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1)));
  const light = options.background === 'light';
  const shapeFont = `${weight} ${SHAPE_SIZE}px ${family}`, inkFont = `${weight} ${size * ratio}px ${family}`;
  const fonts = (globalThis as { document?: { fonts?: FontFaceSet }; fonts?: FontFaceSet }).document?.fonts ?? (globalThis as { fonts?: FontFaceSet }).fonts;
  await Promise.all([fonts?.load(shapeFont), fonts?.load(inkFont)].map(p => p?.catch(() => [])));
  const probe = pen(1, 1);
  if (!probe) throw new Error('measureGlyphs needs a 2D canvas: call it in a browser or a worker.');

  // Strokes: each character drawn large, its coverage averaged over a 3 × 5 grid of its cell.
  probe.font = shapeFont;
  const big = probe.measureText('M');
  const width = Math.round(big.width), ascent = Math.round(big.fontBoundingBoxAscent), height = Math.round(big.fontBoundingBoxAscent + big.fontBoundingBoxDescent);
  const shape = pen(width, height)!;
  const coverage = new Uint8Array(GLYPH_CHARS.length * GLYPH_COLS * GLYPH_ROWS);
  let at = 0;
  for (const char of GLYPH_CHARS) {
    shape.fillStyle = '#000'; shape.fillRect(0, 0, width, height);
    shape.fillStyle = '#fff'; shape.font = shapeFont; shape.textBaseline = 'alphabetic';
    shape.fillText(char, 0, ascent);
    const { data } = shape.getImageData(0, 0, width, height);
    for (let r = 0; r < GLYPH_ROWS; r++) for (let c = 0; c < GLYPH_COLS; c++) {
      const x0 = Math.round((c * width) / GLYPH_COLS), x1 = Math.round(((c + 1) * width) / GLYPH_COLS);
      const y0 = Math.round((r * height) / GLYPH_ROWS), y1 = Math.round(((r + 1) * height) / GLYPH_ROWS);
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += data[(y * width + x) * 4] / 255;
      coverage[at++] = Math.round((sum / Math.max(1, (x1 - x0) * (y1 - y0))) * 255);
    }
  }

  // Tone: the light a character gives off at reading size, as a share of its cell lit fully, over many copies at shifting
  // sub-pixel offsets (as text falls on a screen), in the colours it will be read in.
  probe.font = inkFont;
  const small = probe.measureText('M');
  const cw = small.width, natural = small.fontBoundingBoxAscent + small.fontBoundingBoxDescent;
  const ch = options.lineHeight ? options.lineHeight * size * ratio : natural;
  const top = (ch - natural) / 2 + small.fontBoundingBoxAscent;
  const across = 32, down = 4;
  const sheet = pen(cw * across, ch * down)!;
  const sw = sheet.canvas.width, sh = sheet.canvas.height;
  const ink = new Array<number>(GLYPH_CHARS.length);
  const ground = light ? '#fff' : '#000', text = light ? '#000' : '#fff';
  for (let g = 0; g < GLYPH_CHARS.length; g++) {
    sheet.fillStyle = ground; sheet.fillRect(0, 0, sw, sh);
    sheet.fillStyle = text; sheet.font = inkFont; sheet.textBaseline = 'alphabetic';
    for (let r = 0; r < down; r++) for (let i = 0; i < across; i++) sheet.fillText(GLYPH_CHARS[g], i * cw + r * 0.25, r * ch + top);
    const { data } = sheet.getImageData(0, 0, Math.floor(cw * across), Math.floor(ch * down));
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += linear(data[i] / 255);
    const lit = sum / Math.max(1, data.length / 4);
    ink[g] = Math.round((light ? 1 - lit : lit) * 1000) / 1000;
  }
  if (coverage.every(v => v === 0)) throw new Error(`measureGlyphs could not draw ${family}.`);
  return { coverage, ink, cellAspect: +(ch / cw).toFixed(4), font: `${weight} ${size}px ${family}` };
}
