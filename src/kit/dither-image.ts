import type { FieldMark, GlyphFieldOptions } from '../field';
import { requestFieldFrame } from '../field/field-gl';
import { ditherPixels } from '../studio/dither';
import { STUDIO_PALETTES, type DitherAlgorithm } from '../studio/model';
import { clamp, entryProgress, house, isDark, kitNow, mergeOptions, prefersReduced, resolveColor, styleKeeper, type KitHandle, type KitOptions } from './core';
import { mountPageField, pageHandle, type PageField } from './page-field';
import { resolveShaderPalette } from './shader-palettes';

export interface DitherImageOptions extends KitOptions {
  /** The image: a URL or an `<img>`. Default the first `<img>` inside, hidden while the field draws it. */
  src?: string | HTMLImageElement;
  /**
   * The brand's two tones: `[ground, ink]`, each a CSS colour or token. The ground fills the element under the marks; leave it
   * `'transparent'` to keep the element's own background. Default `['transparent', '--ascii-ink-strong']`.
   */
  tones?: [string, string];
  /**
   * The mark the image is drawn in: `bayer` (one gapped square a cell, empty, half or full by an ordered threshold, as pixel-dithered
   * brand art), `dither` (fine Bayer dots), `pixel`, `mosaic`, `dot`, `engraving`, `stipple`, … Default `bayer`.
   */
  mark?: FieldMark;
  /** Cell size in CSS px. Default 6. */
  cellSize?: number;
  /** `visible` develops the image in from blank when it scrolls into view, `scroll` ties that to scroll position, `none` shows it at once. Default `visible`. */
  reveal?: 'none' | 'visible' | 'scroll';
  /** Length of the `visible` reveal in ms. Default 1100. */
  duration?: number;
  /** Cover crop focus, 0 to 1 on each axis. Default the centre. */
  focus?: { x: number; y: number };
  /** The canvas's accessible name. Default the image's `alt`. */
  label?: string;
  /**
   * When set, renders through the zero-WebGL OKLab `ditherPixels()` Canvas2D path supporting all 19 studio algorithms
   * (`'floyd-steinberg'`, `'atkinson'`, `'bayer8'`, `'blue-noise'`, `'riemersma'`, `'halftone'`, etc.) with zero GPU contexts.
   * Leave unset for the default WebGL2 `GlyphField` pipeline.
   */
  algorithm?: DitherAlgorithm;
  /**
   * Named palette (`STUDIO_PALETTES`, `SHADER_PALETTES`, `PALETTES`, `'original'`) or explicit hex color array
   * used when `algorithm` is set. Defaults to the two `tones` colors (or `'mono'`).
   */
  palette?: string | readonly string[];
  /** Colour matching space for the zero-WebGL `algorithm` path. Default `'oklab'`. */
  colorSpace?: 'oklab' | 'rgb' | 'luminance';
  /** Perform dithering in linear light when `algorithm` is set. Default `true`. */
  linear?: boolean;
  /** Alternate scan direction per row for error-diffusion algorithms when `algorithm` is set. Default `true`. */
  serpentine?: boolean;
  /** Pixel block scale in CSS px for the zero-WebGL `algorithm` path (`>= 1`). Default `2`. */
  scale?: number;
  /** Dither error / pattern strength (`0` to `1`) for the zero-WebGL `algorithm` path. Default `1`. */
  amount?: number;
  /** Midpoint threshold (`0` to `1`) for the zero-WebGL `algorithm` path. Default `0.5`. */
  threshold?: number;
}

export interface DitherImageHandle extends KitHandle<DitherImageOptions> {
  /** Plays the reveal again from blank. */
  replay(): void;
}

type ResolvedDitherImageOptions = DitherImageOptions & {
  tones: [string, string];
  mark: FieldMark;
  cellSize: number;
  reveal: 'none' | 'visible' | 'scroll';
  duration: number;
};

const DEFAULTS: Pick<ResolvedDitherImageOptions, 'tones' | 'mark' | 'cellSize' | 'reveal' | 'duration'> = {
  tones: ['transparent', '--ascii-ink-strong'],
  mark: 'bayer',
  cellSize: 6,
  reveal: 'visible',
  duration: 1100,
};

function cssColorToHex(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const s = value.trim();
  const hex3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (hex3) return '#' + hex3[1].split('').map(c => c + c).join('').toLowerCase();
  const hex6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex6) return '#' + hex6[1].toLowerCase();
  const rgbm = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i.exec(s);
  if (rgbm) {
    const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${h(Number(rgbm[1]))}${h(Number(rgbm[2]))}${h(Number(rgbm[3]))}`;
  }
  return fallback;
}

function resolveDitherPalette(
  opts: ResolvedDitherImageOptions,
  element: HTMLElement,
  dark: boolean,
): { palette: string; colors: string[] } {
  const pal = opts.palette;
  if (typeof pal === 'string') {
    const trimmed = pal.trim();
    if (trimmed === 'original') return { palette: 'original', colors: [] };
    if (Object.prototype.hasOwnProperty.call(STUDIO_PALETTES, trimmed)) {
      return { palette: trimmed, colors: [...STUDIO_PALETTES[trimmed]] };
    }
    const shader = resolveShaderPalette(trimmed);
    if (shader) return { palette: 'custom', colors: shader };
  } else if (Array.isArray(pal) && pal.length > 0) {
    const colors = pal.map((c, idx) =>
      cssColorToHex(resolveColor(c, element, idx === 0 ? '#000000' : '#ffffff'), idx === 0 ? '#000000' : '#ffffff'),
    );
    return { palette: 'custom', colors };
  }
  const groundRaw = opts.tones[0];
  const inkRaw = opts.ink ?? opts.tones[1];
  const groundFallback = dark ? '#0b0b0b' : '#f5f2eb';
  const inkFallback = dark ? '#f0ede6' : '#141413';
  const ground = groundRaw === 'transparent'
    ? groundFallback
    : cssColorToHex(resolveColor(groundRaw, element, groundFallback), groundFallback);
  const ink = cssColorToHex(resolveColor(inkRaw, element, inkFallback), inkFallback);
  return { palette: 'custom', colors: [ground, ink] };
}

function mountCanvas2dDitherImage(
  element: HTMLElement,
  state: { current: ResolvedDitherImageOptions },
  own: HTMLImageElement | null,
  source: string | HTMLImageElement | null,
): DitherImageHandle {
  const o = () => state.current;
  const styles = styleKeeper();
  const noopHandle = (): DitherImageHandle => ({
    supported: false,
    field: null,
    update(next) { state.current = mergeOptions(state.current, next) as ResolvedDitherImageOptions; },
    play() {},
    pause() {},
    replay() {},
    destroy() { styles.restore(); },
  });
  if (typeof document === 'undefined') return noopHandle();

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return noopHandle();

  const computedPos = typeof getComputedStyle === 'function' ? getComputedStyle(element)?.position : '';
  if (computedPos === 'static') styles.set(element, 'position', 'relative');
  styles.set(element, 'isolation', 'isolate');
  canvas.dataset.asciiKit = '';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit;z-index:-1;image-rendering:pixelated';
  const label = o().label ?? (own?.alt || (typeof o().src === 'object' ? (o().src as HTMLImageElement).alt : '') || undefined);
  if (label) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
  } else {
    canvas.setAttribute('aria-hidden', 'true');
  }
  element.appendChild(canvas);
  if (own) styles.set(own, 'visibility', 'hidden');

  const still = () => !!(o().reducedMotion ?? prefersReduced());
  let level = o().reveal === 'none' || still() ? 1 : 0;
  let start = -1;
  let frame = false;
  let paused = false;
  let destroyed = false;
  let img: HTMLImageElement | null = null;
  let ownedImg: HTMLImageElement | null = null;

  const render = () => {
    if (destroyed || !img) return;
    const nw = img.naturalWidth || img.width || 0;
    const nh = img.naturalHeight || img.height || 0;
    if (nw <= 0 || nh <= 0) return;

    const cw = Math.max(1, Math.round(element.clientWidth || nw));
    const ch = Math.max(1, Math.round(element.clientHeight || nh));
    const pxScale = Math.max(1, Number.isFinite(o().scale) ? (o().scale as number) : 2);
    const dw = Math.max(1, Math.round(cw / pxScale));
    const dh = Math.max(1, Math.round(ch / pxScale));
    if (canvas.width !== dw || canvas.height !== dh) {
      canvas.width = dw;
      canvas.height = dh;
    }

    // Cover-crop source image with focus point.
    const focus = o().focus ?? { x: 0.5, y: 0.5 };
    const srcAspect = nw / nh;
    const dstAspect = dw / dh;
    let sx = 0, sy = 0, sw = nw, sh = nh;
    if (srcAspect > dstAspect) {
      sw = nh * dstAspect;
      sx = (nw - sw) * clamp(focus.x);
    } else if (srcAspect < dstAspect) {
      sh = nw / dstAspect;
      sy = (nh - sh) * clamp(focus.y);
    }

    ctx.clearRect(0, 0, dw, dh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    const imgData = ctx.getImageData(0, 0, dw, dh);
    const data = imgData.data;

    // Apply reveal progression as brightness attenuation before quantization so prints develop cleanly.
    if (level < 0.999) {
      const shift = Math.round((1 - level) * 255);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        data[i] = Math.max(0, data[i] - shift);
        data[i + 1] = Math.max(0, data[i + 1] - shift);
        data[i + 2] = Math.max(0, data[i + 2] - shift);
      }
    }

    const dark = isDark(element);
    const { palette, colors } = resolveDitherPalette(o(), element, dark);
    ditherPixels(data, dw, dh, {
      algorithm: o().algorithm!,
      palette,
      colors,
      scale: 1,
      amount: clamp(o().amount ?? 1),
      threshold: clamp(o().threshold ?? 0.5),
      motion: 'none',
      speed: 0,
      direction: 45,
      colorSpace: o().colorSpace ?? 'oklab',
      linear: o().linear ?? true,
      serpentine: o().serpentine ?? true,
    });
    ctx.putImageData(imgData, 0, 0);
  };

  const onImgLoad = () => { if (!destroyed) render(); };
  const bindSource = (src: string | HTMLImageElement | null) => {
    if (img) img.removeEventListener?.('load', onImgLoad);
    ownedImg = null;
    img = null;
    if (!src) return;
    if (typeof src === 'string') {
      if (typeof Image === 'undefined') return;
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.addEventListener?.('load', onImgLoad);
      el.src = src;
      ownedImg = el;
      img = el;
      if (el.complete && el.naturalWidth > 0) render();
    } else {
      img = src;
      if (src.complete && src.naturalWidth > 0) render();
      else src.addEventListener?.('load', onImgLoad);
    }
  };
  bindSource(source);

  const step = (now: number) => {
    frame = false;
    if (destroyed || paused || start < 0) return;
    const k = clamp((now - start) / Math.max(1, o().duration));
    level = house(k);
    render();
    if (k < 1) { frame = true; requestFieldFrame(step); } else start = -1;
  };
  const replay = () => {
    if (destroyed) return;
    if (still()) { level = 1; render(); return; }
    start = kitNow(state);
    level = 0;
    render();
    if (!frame && !paused) { frame = true; requestFieldFrame(step); }
  };
  const onScroll = () => {
    if (destroyed || paused || still()) return;
    const next = entryProgress(element);
    if (Math.abs(next - level) < 0.004) return;
    level = next;
    render();
  };

  let seen = false;
  const view = o().reveal === 'visible' && typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => { if (entry.isIntersecting && !seen) replay(); seen = entry.isIntersecting; }, { threshold: 0.3 })
    : null;
  view?.observe(element);
  const resize = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { if (!destroyed) render(); })
    : null;
  resize?.observe(element);
  const scrolling = o().reveal === 'scroll' && typeof window !== 'undefined';
  if (scrolling) { window.addEventListener('scroll', onScroll, { passive: true }); onScroll(); }

  return {
    supported: true,
    field: null,
    update(next) {
      const prevSrc = state.current.src;
      state.current = mergeOptions(state.current, next) as ResolvedDitherImageOptions;
      if (next.src !== undefined && next.src !== prevSrc) bindSource(next.src ?? own ?? null);
      else render();
    },
    play() {
      paused = false;
      if (start >= 0 && !frame && !destroyed) { frame = true; requestFieldFrame(step); }
    },
    pause() { paused = true; },
    replay,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      view?.disconnect();
      resize?.disconnect();
      if (scrolling && typeof window !== 'undefined') window.removeEventListener('scroll', onScroll);
      if (img) img.removeEventListener?.('load', onImgLoad);
      if (ownedImg) ownedImg.src = '';
      canvas.remove();
      styles.restore();
    },
  };
}

/** An image drawn in a brand's two tones as ordered pixel squares, dither, dots or engraving, developing in as it scrolls into view. */
export function ditherImage(element: HTMLElement, options: DitherImageOptions = {}): DitherImageHandle {
  const state: { current: ResolvedDitherImageOptions } = { current: { ...DEFAULTS, ...options } };
  const o = () => state.current;
  const own = o().src ? null : element.querySelector('img');
  const source = o().src ?? own ?? null;

  if (o().algorithm) {
    return mountCanvas2dDitherImage(element, state, own, source);
  }

  const styles = styleKeeper();
  // 0 is blank, 1 fully developed. Under reduced motion, or with no reveal, the image is there at once.
  let level = o().reveal === 'none' || (o().reducedMotion ?? prefersReduced()) ? 1 : 0, start = -1, frame = false;
  const look = (dark: boolean): GlyphFieldOptions => {
    const ground = o().tones[0];
    const background = ground === 'transparent' ? 'transparent' : resolveColor(ground, element, dark ? '#000000' : '#ffffff') ?? 'transparent';
    return {
      mark: o().mark, charset: ' .:-=+*#%@', cellSize: o().cellSize, cellAspect: 1, dotScale: 0.84, levels: 'auto', contrast: 1.1, fit: 'cover',
      focus: o().focus ?? { x: 0.5, y: 0.5 }, background, ...o().look,
      // The reveal lowers every tone together, so the screen fills in from its lightest marks to its darkest, as a print develops.
      brightness: (o().look?.brightness ?? 0) - (1 - level),
    };
  };

  let page: PageField | null = null;
  page = mountPageField({
    host: element,
    layer: 'under',
    look,
    ink: () => o().ink ?? o().tones[1],
    source,
    label: o().label ?? (own?.alt || (typeof o().src === 'object' ? (o().src as HTMLImageElement).alt : '') || undefined),
    kit: state,
    reducedMotion: () => o().reducedMotion,
    onFail: () => { page = null; styles.restore(); },
  });
  if (page && own) styles.set(own, 'visibility', 'hidden');
  if (page?.still()) level = 1;

  const step = (now: number) => {
    frame = false;
    if (!page || start < 0) return;
    const k = clamp((now - start) / o().duration);
    level = house(k);
    page.refresh();
    if (k < 1) { frame = true; requestFieldFrame(step); } else start = -1;
  };
  const replay = () => {
    if (!page) return;
    if (page.still()) { level = 1; page.refresh(); return; }
    start = kitNow(state); level = 0;
    page.refresh();
    if (!frame) { frame = true; requestFieldFrame(step); }
  };
  const onScroll = () => {
    if (!page || page.still()) return;
    const next = entryProgress(element);
    if (Math.abs(next - level) < 0.004) return;
    level = next;
    page.refresh();
  };

  let seen = false;
  const view = page && o().reveal === 'visible' && typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => { if (entry.isIntersecting && !seen) replay(); seen = entry.isIntersecting; }, { threshold: 0.3 })
    : null;
  view?.observe(element);
  const scrolling = !!page && o().reveal === 'scroll' && typeof window !== 'undefined';
  if (scrolling) { window.addEventListener('scroll', onScroll, { passive: true }); onScroll(); }
  page?.refresh();

  return pageHandle(() => page, state, () => {}, { replay }, () => {
    view?.disconnect();
    if (scrolling) window.removeEventListener('scroll', onScroll);
    styles.restore();
  });
}
