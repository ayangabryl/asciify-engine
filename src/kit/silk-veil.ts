import { CHARACTER_SETS, resolveCharset } from '../studio/characters';
import { prefersReduced, type KitHandle, type KitOptions } from './core';

/** What the content-aware Silk Veil draws along its undulating 3D organza cloth folds. */
export type SilkVeilMode = 'dots' | 'ascii' | 'braille' | 'blocks' | 'dither';

/** Lifecycle phase for AI image generation, inpainting, upscaling, or progressive reveals. */
export type SilkVeilState = 'idle' | 'generating' | 'refining' | 'done';

/** Pointer hover behavior when the cursor glides over the image. */
export type SilkVeilHover = 'wake' | 'ripple' | 'none';

/** Click / tap response on the veil surface. */
export type SilkVeilClick = 'ripple' | 'crystallize' | 'none';

/** Optional audio or synthetic beat source driving organic veil wave pulses. */
export type SilkVeilAudio =
  | false
  | null
  | HTMLMediaElement
  | MediaStream
  | AnalyserNode
  | { bpm: number; reactivity?: number };

export interface SilkVeilOptions extends KitOptions {
  /** Image element to drape with the veil. Default: first `<img>` inside `element`. */
  image?: HTMLImageElement | null;
  /** Rendering mark along 3D cloth folds: `'dots'` (pinpoint organza micro-dots), `'ascii'`, `'braille'`, `'blocks'`, or `'dither'` (64-level Bayer). Default `'dots'`. */
  mode?: SilkVeilMode;
  /** Named character set (any of `CHARACTER_SETS`) or custom string for `'ascii'` mode. Default `' .·:+*#'`. */
  charset?: keyof typeof CHARACTER_SETS | (string & {});
  /** Lifecycle phase: `'generating'` (dense luminous cloth folds), `'refining'` (sheer travelling organza waves over sharp image), `'done'` (clear until hover), or `'idle'`. Default `'refining'`. */
  state?: SilkVeilState;
  /** Enable real-time Sobel edge + luminance + color analysis so folds accentuate shadows & contours while keeping highlights crystal-sharp. Default `true`. */
  contentAware?: boolean;
  /** Paint a real multi-stop blurred ambient canvas sampled from the image itself behind the floating frame. Default `true`. */
  ambientBleed?: boolean;
  /** Softly feather all four rectangular edges so the image floats seamlessly out of the ambient aura. Default `true`. */
  feather?: boolean;
  /** Enable gentle 3D perspective breathing & pointer tilt parallax (0px layout shift). Default `true`. */
  float?: boolean;
  /** Mark tint: `'auto'` (luminous pearl harmonized with local RGB), `'pearl'` (pure warm alabaster), or any CSS hex color. Default `'auto'`. */
  tint?: 'auto' | 'pearl' | (string & {});
  /** Base lattice pitch in CSS pixels (2.8–16). Default `3.6` for dots/dither, `6.2` for braille, `6.8` for ascii/blocks. */
  density?: number;
  /** Wave animation speed multiplier (0 holds still). Default `1`. */
  speed?: number;
  /** Pointer hover behavior (`'wake'` wakes the silk cloth & tilts gently, `'ripple'` displaces, `'none'` disables). Default `'wake'`. */
  hover?: SilkVeilHover;
  /** Click / tap response (`'ripple'` sends an expanding caustic cloth wave, `'crystallize'` plays a full reveal). Default `'ripple'`. */
  click?: SilkVeilClick;
  /** Optional Web Audio or `{ bpm }` reactivity. Default `false`. */
  audio?: SilkVeilAudio;
  /** Called whenever lifecycle state changes. */
  onState?: (state: SilkVeilState) => void;
}

export interface SilkVeilHandle extends KitHandle<SilkVeilOptions> {
  /** Current lifecycle state. */
  readonly state: SilkVeilState;
  /** Transitions cleanly between `'generating'`, `'refining'`, `'done'`, and `'idle'`. */
  setState(next: SilkVeilState): void;
  /** Switches mark mode (`'dots' | 'ascii' | 'braille' | 'blocks' | 'dither'`) and optional charset on the fly. */
  setMode(mode: SilkVeilMode, charset?: SilkVeilOptions['charset']): void;
  /** Fires an expanding luminous caustic cloth ripple at normalized `[0..1, 0..1]` (default center). */
  ripple(x?: number, y?: number): void;
  /** Fires the curved prismatic RGB dispersion laser scan-beam across the floating frame. */
  scan(durationMs?: number): void;
  /** Plays a full `generating -> refining -> done` reveal sequence (resolves on completion). */
  replay(durationMs?: number): Promise<void>;
  /** Re-analyzes the underlying image & refreshes the blurred ambient aura after `img.src` changes. */
  refreshContent(): void;
  /** Feeds external audio energy `(0..1)` when driving reactivity manually. */
  setEnergy(level: number): void;
}

export interface ContentField {
  readonly width: number;
  readonly height: number;
  readonly luma: Float32Array;
  readonly edge: Float32Array;
  readonly gradX: Float32Array;
  readonly gradY: Float32Array;
  /** Smooth Gaussian-filtered 3D depth-relief surface derived from subject form & silhouette contours. */
  readonly depth: Float32Array;
  /** Smooth horizontal 3D surface normal gradient of `depth` for true form-hugging mask draping. */
  readonly depthGradX: Float32Array;
  /** Smooth vertical 3D surface normal gradient of `depth` for true form-hugging mask draping. */
  readonly depthGradY: Float32Array;
  readonly rgb: Uint8ClampedArray;
  readonly ambientRgb: readonly [number, number, number];
}

const BRAILLE_RAMP = '⠀⠄⠆⠇⠏⠟⠿⣿';
const BLOCK_RAMP = ' ·░▒▓█';
const DEFAULT_ASCII_RAMP = ' .·:+*#';

/** 8x8 Bayer threshold matrix normalized to [0..1) for zero-banding perceptual dither crests. */
const BAYER8 = new Float32Array(64);
for (let y = 0; y < 8; y++) {
  for (let x = 0; x < 8; x++) {
    let v = 0;
    for (let i = 0; i < 3; i++) {
      const xb = (x >> i) & 1;
      const yb = (y >> i) & 1;
      v = (v << 2) | (((xb ^ yb) << 1) | yb);
    }
    BAYER8[y * 8 + x] = (v + 0.5) / 64;
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function parseHexColor(color: string): [number, number, number] | null {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1];
  if (h.length === 3) {
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * Pure pixel-buffer analyzer: computes perceptual luminance, Sobel edge magnitude, directional contour gradient,
 * and dominant edge-perimeter ambient halo RGB in ~1ms with zero DOM dependencies.
 */
export function analyzeContentPixels(rgba: Uint8ClampedArray, width: number, height: number): ContentField {
  const n = width * height;
  const luma = new Float32Array(n);
  const edge = new Float32Array(n);
  const gradX = new Float32Array(n);
  const gradY = new Float32Array(n);
  const rgb = new Uint8ClampedArray(n * 3);

  let ambR = 0, ambG = 0, ambB = 0, ambCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p4 = idx * 4;
      const r = rgba[p4] ?? 0;
      const g = rgba[p4 + 1] ?? 0;
      const b = rgba[p4 + 2] ?? 0;
      rgb[idx * 3] = r;
      rgb[idx * 3 + 1] = g;
      rgb[idx * 3 + 2] = b;
      luma[idx] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) {
        ambR += r;
        ambG += g;
        ambB += b;
        ambCount++;
      }
    }
  }

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const tl = luma[row - width + x - 1];
      const tc = luma[row - width + x];
      const tr = luma[row - width + x + 1];
      const ml = luma[row + x - 1];
      const mr = luma[row + x + 1];
      const bl = luma[row + width + x - 1];
      const bc = luma[row + width + x];
      const br = luma[row + width + x + 1];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(1, Math.hypot(gx, gy) * 0.85);
      const idx = row + x;
      edge[idx] = mag;
      gradX[idx] = gx;
      gradY[idx] = gy;
    }
  }

  // Separable smooth 2-pass blur builds a continuous 3D subject depth-relief surface (incorporating chroma & rim contrast)
  const rawDepth = new Float32Array(n);
  const borderLuma = (0.2126 * (ambR / Math.max(1, ambCount)) + 0.7152 * (ambG / Math.max(1, ambCount)) + 0.0722 * (ambB / Math.max(1, ambCount))) / 255;
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    const contrastFromBg = Math.abs(luma[i] - borderLuma);
    rawDepth[i] = clamp01(luma[i] * 0.44 + contrastFromBg * 0.28 + chroma * 0.28 + edge[i] * 0.24);
  }
  const blurPass = (src: Float32Array, radius: number): Float32Array => {
    const tmp = new Float32Array(n);
    const out = new Float32Array(n);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let s = 0, c = 0;
        const x0 = Math.max(0, x - radius), x1 = Math.min(width - 1, x + radius);
        for (let k = x0; k <= x1; k++) { s += src[row + k]; c++; }
        tmp[row + x] = s / c;
      }
    }
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        let s = 0, c = 0;
        const y0 = Math.max(0, y - radius), y1 = Math.min(height - 1, y + radius);
        for (let k = y0; k <= y1; k++) { s += tmp[k * width + x]; c++; }
        out[y * width + x] = s / c;
      }
    }
    return out;
  };
  const rBlur = Math.max(1, Math.min(4, Math.round(Math.min(width, height) / 18)));
  const depth = blurPass(blurPass(rawDepth, rBlur), rBlur);
  const depthGradX = new Float32Array(n);
  const depthGradY = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const ym = Math.max(0, y - 2), yp = Math.min(height - 1, y + 2);
    for (let x = 0; x < width; x++) {
      const xm = Math.max(0, x - 2), xp = Math.min(width - 1, x + 2);
      const idx = y * width + x;
      depthGradX[idx] = (depth[y * width + xp] - depth[y * width + xm]) * 1.4;
      depthGradY[idx] = (depth[yp * width + x] - depth[ym * width + x]) * 1.4;
    }
  }

  const d = Math.max(1, ambCount);
  return {
    width,
    height,
    luma,
    edge,
    gradX,
    gradY,
    depth,
    depthGradX,
    depthGradY,
    rgb,
    ambientRgb: [Math.round(ambR / d), Math.round(ambG / d), Math.round(ambB / d)] as const,
  };
}

function sampleImageToContentField(img: HTMLImageElement, sampleW = 96, sampleH = 96): ContentField | null {
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth < 2 || img.naturalHeight < 2) return null;
  try {
    const scratch = document.createElement('canvas');
    scratch.width = sampleW;
    scratch.height = sampleH;
    const g = scratch.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, sampleW, sampleH);
    const data = g.getImageData(0, 0, sampleW, sampleH).data;
    return analyzeContentPixels(data, sampleW, sampleH);
  } catch {
    return null;
  }
}

function resolveSilkRamp(mode: SilkVeilMode, charset?: SilkVeilOptions['charset']): string[] {
  if (mode === 'braille') return [...BRAILLE_RAMP];
  if (mode === 'blocks') return [...BLOCK_RAMP];
  if (mode === 'ascii') {
    if (!charset) return [...DEFAULT_ASCII_RAMP];
    if (typeof charset === 'string' && charset in CHARACTER_SETS) {
      const resolved = resolveCharset(charset as keyof typeof CHARACTER_SETS) ?? DEFAULT_ASCII_RAMP;
      return [...resolved];
    }
    const chars = [...String(charset)];
    return chars.length >= 2 ? chars : [...DEFAULT_ASCII_RAMP];
  }
  return ['·'];
}

interface SilkVeilConfig {
  image?: HTMLImageElement | null;
  mode: SilkVeilMode;
  charset?: SilkVeilOptions['charset'];
  state: SilkVeilState;
  contentAware: boolean;
  ambientBleed: boolean;
  feather: boolean;
  float: boolean;
  tint: 'auto' | 'pearl' | (string & {});
  density?: number;
  speed: number;
  hover: SilkVeilHover;
  click: SilkVeilClick;
  audio: SilkVeilAudio;
  onState?: (state: SilkVeilState) => void;
  reducedMotion?: boolean;
}

/**
 * Content-aware 3D organza Silk Veil for AI image generation, upscaling, and live reveals.
 * Projects an ultra-fine pinpoint micro-dot, ASCII, Braille, block, or Bayer 8×8 cloth mesh
 * onto a 3D undulating wave surface where steep cloth folds naturally compress into luminous
 * moiré ribbons over a crystal-sharp image, framed by a real blurred ambient color backdrop,
 * 4-edge rectangular feathering, and serene 3D floating perspective tilt.
 */
export function silkVeil(element: HTMLElement, options: SilkVeilOptions = {}): SilkVeilHandle {
  const cfg: SilkVeilConfig = {
    image: options.image,
    mode: options.mode ?? 'dots',
    charset: options.charset,
    state: options.state ?? 'refining',
    contentAware: options.contentAware ?? true,
    ambientBleed: options.ambientBleed ?? true,
    feather: options.feather ?? true,
    float: options.float ?? true,
    tint: options.tint ?? 'auto',
    density: options.density,
    speed: options.speed ?? 1,
    hover: options.hover ?? 'wake',
    click: options.click ?? 'ripple',
    audio: options.audio ?? false,
    onState: options.onState,
    reducedMotion: options.reducedMotion,
  };

  let destroyed = false;
  let paused = false;
  let raf = 0;
  let time = 0.85;
  let externalEnergy = 0;
  let content: ContentField | null = null;
  let phaseIntensity = cfg.state === 'generating' ? 1.2 : cfg.state === 'refining' ? 1 : 0;
  let targetIntensity = phaseIntensity;
  let replayTimers: ReturnType<typeof setTimeout>[] = [];

  const pointer = { x: 0.5, y: 0.48, smoothX: 0.5, smoothY: 0.48, active: false, smooth: 0 };
  const rippleState = { x: 0.5, y: 0.48, age: 99 };
  const scanState = { progress: 2, duration: 1.05, direction: 1 as 1 | -1 };
  let prismSprites: { r: HTMLCanvasElement; g: HTMLCanvasElement; b: HTMLCanvasElement } | null = null;
  let prismBandCanvas: HTMLCanvasElement | null = null;

  const buildPrismSprites = (img: HTMLImageElement) => {
    prismSprites = null;
    if (typeof document === 'undefined' || !img.complete || img.naturalWidth < 2) return;
    try {
      const pw = 180;
      const ph = Math.max(40, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * pw));
      const base = document.createElement('canvas');
      base.width = pw;
      base.height = ph;
      const bg = base.getContext('2d', { willReadFrequently: true });
      if (!bg) return;
      bg.drawImage(img, 0, 0, pw, ph);
      const src = bg.getImageData(0, 0, pw, ph).data;
      const makeChannel = (ch: 0 | 1 | 2) => {
        const c = document.createElement('canvas');
        c.width = pw;
        c.height = ph;
        const g = c.getContext('2d');
        if (!g) return c;
        const out = g.createImageData(pw, ph);
        const d = out.data;
        for (let i = 0; i < src.length; i += 4) {
          const v = src[i + ch];
          const boost = v > 70 ? Math.min(255, Math.round((v - 55) * 1.45)) : 0;
          d[i + ch] = boost;
          d[i + 3] = boost;
        }
        g.putImageData(out, 0, 0);
        return c;
      };
      prismSprites = { r: makeChannel(0), g: makeChannel(1), b: makeChannel(2) };
    } catch {
      prismSprites = null;
    }
  };

  const getImg = () => cfg.image ?? element.querySelector<HTMLImageElement>('img');

  const savedPos = element.style.position;
  const savedOverflow = element.style.overflow;
  const savedBg = element.style.background;
  if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
    element.style.position = 'relative';
  }
  element.style.overflow = 'hidden';

  // Layer 0: Real blurred ambient photo backdrop (samples actual image interior for lush multi-tone bokeh aura)
  const ambientCanvas = document.createElement('canvas');
  ambientCanvas.setAttribute('aria-hidden', 'true');
  ambientCanvas.style.cssText =
    'position:absolute;inset:-16%;width:132%;height:132%;pointer-events:none;z-index:0;display:block;filter:blur(56px) saturate(1.44) brightness(0.76);transform:scale(1.12);transition:opacity 420ms ease;will-change:transform;';
  element.prepend(ambientCanvas);
  const ambCtx = ambientCanvas.getContext('2d');

  // Layer 2: Ultra-crisp HiDPI 3D organza cloth overlay canvas
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;will-change:transform;';
  element.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  // Optional Web Audio analyser wiring (zero UI clutter)
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let audioBins: Uint8Array<ArrayBuffer> | null = null;

  const setupAudio = () => {
    analyser = null;
    audioBins = null;
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    const src = cfg.audio;
    if (!src || typeof src !== 'object' || 'bpm' in src) return;
    if ('getByteFrequencyData' in src && typeof src.getByteFrequencyData === 'function') {
      analyser = src;
      audioBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    try {
      audioCtx = new AudioContext();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      if (typeof HTMLMediaElement !== 'undefined' && src instanceof HTMLMediaElement) {
        const node = audioCtx.createMediaElementSource(src);
        node.connect(analyser);
        analyser.connect(audioCtx.destination);
      } else if (typeof MediaStream !== 'undefined' && src instanceof MediaStream) {
        const node = audioCtx.createMediaStreamSource(src);
        node.connect(analyser);
      }
      audioBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      analyser = null;
    }
  };
  setupAudio();

  const paintAmbientBackdrop = () => {
    const img = getImg();
    ambientCanvas.style.opacity = cfg.ambientBleed ? '1' : '0';
    if (!cfg.ambientBleed || !ambCtx || !img || !img.complete || img.naturalWidth < 2) return;
    ambientCanvas.width = 64;
    ambientCanvas.height = 64;
    try {
      // Sample the inner 76% of the subject so studio dark borders never wash out the luminous color aura
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const insetX = Math.round(nw * 0.12);
      const insetY = Math.round(nh * 0.12);
      ambCtx.clearRect(0, 0, 64, 64);
      ambCtx.drawImage(img, insetX, insetY, Math.max(2, nw - insetX * 2), Math.max(2, nh - insetY * 2), 0, 0, 64, 64);
    } catch {
      // Cross-origin image fallback uses extracted perimeter halo gradient
    }
  };

  const applyPhotoPresentation = () => {
    const img = getImg();
    if (!img) return;
    img.style.position = img.style.position || 'relative';
    img.style.zIndex = '1';
    img.style.willChange = 'transform';

    // Adaptive 4-edge feathered mask: soft bokeh mist while generating/refining, crisp floating museum print once settled!
    if (cfg.feather && cfg.state !== 'done') {
      const hMask = 'linear-gradient(to right, transparent 0%, #000 13%, #000 87%, transparent 100%)';
      const vMask = 'linear-gradient(to bottom, transparent 0%, #000 13%, #000 87%, transparent 100%)';
      img.style.webkitMaskImage = `${hMask}, ${vMask}`;
      img.style.webkitMaskComposite = 'source-in';
      img.style.maskImage = `${hMask}, ${vMask}`;
      img.style.maskComposite = 'intersect';
    } else {
      img.style.webkitMaskImage = '';
      img.style.maskImage = '';
    }

    // Keep the underlying subject razor-sharp — never smear faces with cheap heavy blur!
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    img.style.transition = still ? 'none' : 'filter 420ms cubic-bezier(.16,1,.3,1)';
    if (cfg.state === 'generating') {
      img.style.filter = 'blur(0.75px) contrast(1.04) saturate(1.06)';
    } else if (cfg.state === 'refining') {
      img.style.filter = 'contrast(1.02) saturate(1.03)';
    } else {
      img.style.filter = 'none';
    }

    paintAmbientBackdrop();
    if (cfg.ambientBleed && content) {
      const [r, g, b] = content.ambientRgb;
      const mid = `rgb(${Math.round(r * 0.36)}, ${Math.round(g * 0.36)}, ${Math.round(b * 0.36)})`;
      const deep = `rgb(${Math.round(r * 0.14)}, ${Math.round(g * 0.14)}, ${Math.round(b * 0.14)})`;
      element.style.background = `radial-gradient(ellipse 80% 84% at 50% 48%, ${mid} 0%, ${deep} 100%)`;
    }
  };

  const apply3dFloat = (t: number) => {
    const img = getImg();
    if (!img) return;
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    if (!cfg.float || still) {
      img.style.transform = '';
      canvas.style.transform = '';
      ambientCanvas.style.transform = 'scale(1.12)';
      return;
    }
    const active = clamp01(Math.max(phaseIntensity, pointer.smooth));
    const tiltScale = clamp((width || 640) / 620, 0.58, 1);
    const idleY = Math.sin(t * 0.42) * 5.0 * active * tiltScale;
    const idleX = Math.cos(t * 0.31) * 2.5 * active * tiltScale;
    const ptrY = (pointer.smoothX - 0.5) * 10.5 * pointer.smooth * tiltScale;
    const ptrX = (0.5 - pointer.smoothY) * 6.8 * pointer.smooth * tiltScale;
    const ry = idleY + ptrY;
    const rx = idleX + ptrX;
    const alreadyInset = img.offsetWidth > 4 && width > 4 && img.offsetWidth < width * 0.88;
    const baseScale = cfg.feather ? (alreadyInset ? 0.985 : 0.905) : 1;
    const scale = baseScale + 0.01 * Math.sin(t * 0.38) * active;
    const bobY = Math.sin(t * 0.64) * 3.0 * active * tiltScale;
    const fW = img.offsetWidth > 4 ? Math.min(width, img.offsetWidth) : width;
    const fH = img.offsetHeight > 4 ? Math.min(height, img.offsetHeight) : height;
    const cx = img.offsetWidth > 4 ? img.offsetLeft + fW * 0.5 : width * 0.5;
    const cy = img.offsetHeight > 4 ? img.offsetTop + fH * 0.5 : height * 0.5;
    canvas.style.transformOrigin = `${cx.toFixed(1)}px ${cy.toFixed(1)}px`;
    const tx = `perspective(1040px) translate3d(0, ${bobY.toFixed(2)}px, 0) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    img.style.transform = tx;
    canvas.style.transform = tx;
    // Counter-parallax ambient aura gives unmistakable depth separation behind the floating frame
    const ambX = (-ry * 1.9).toFixed(1);
    const ambY = (rx * 1.6 - bobY * 0.6).toFixed(1);
    ambientCanvas.style.transform = `translate3d(${ambX}px, ${ambY}px, 0) scale(1.16)`;
  };

  const refreshContent = () => {
    const img = getImg();
    if (!img) return;
    if (cfg.contentAware || cfg.ambientBleed) {
      content = sampleImageToContentField(img);
    }
    buildPrismSprites(img);
    applyPhotoPresentation();
  };

  const img0 = getImg();
  const onImgLoad = () => {
    if (!destroyed) {
      refreshContent();
      draw(time);
    }
  };
  if (img0) {
    if (img0.complete && img0.naturalWidth > 0) refreshContent();
    else img0.addEventListener('load', onImgLoad, { once: true });
  }

  let width = 0, height = 0;
  const resize = () => {
    if (!ctx) return;
    const rect = element.getBoundingClientRect();
    width = Math.max(1, rect.width || element.clientWidth || 320);
    height = Math.max(1, rect.height || element.clientHeight || 240);
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Keep bokeh ambient aura crisp and multi-toned on mobile containers as well as desktop
    const blurPx = Math.round(clamp(width * 0.085, 28, 56));
    ambientCanvas.style.filter = `blur(${blurPx}px) saturate(1.42) brightness(0.76)`;
  };

  const readAudioEnergy = (t: number): number => {
    if (externalEnergy > 0.001) return clamp01(externalEnergy);
    if (analyser && audioBins) {
      analyser.getByteFrequencyData(audioBins);
      let sum = 0;
      const count = Math.max(1, Math.min(12, audioBins.length));
      for (let i = 0; i < count; i++) sum += audioBins[i];
      return clamp01(sum / (count * 255));
    }
    if (cfg.audio && typeof cfg.audio === 'object' && 'bpm' in cfg.audio && cfg.audio.bpm > 0) {
      const beatPhase = (t * cfg.audio.bpm) / 60;
      const frac = beatPhase - Math.floor(beatPhase);
      return Math.pow(1 - frac, 3) * clamp01(cfg.audio.reactivity ?? 0.65);
    }
    return 0;
  };

  const draw = (t: number) => {
    if (!ctx || width < 2 || height < 2) return;
    apply3dFloat(t);
    ctx.clearRect(0, 0, width, height);

    const energy = readAudioEnergy(t);
    const wakeGain = cfg.hover !== 'none' ? pointer.smooth : 0;
    const rippleActive = rippleState.age < 2.6;
    const scanActive = scanState.progress >= 0 && scanState.progress <= 1;
    const visibility = Math.max(phaseIntensity, wakeGain * 0.9, rippleActive ? 0.95 : 0, scanActive ? 1 : 0);
    if (visibility < 0.015) return;

    const mode = cfg.mode;
    const ramp = resolveSilkRamp(mode, cfg.charset);

    // Measure untransformed visual box so cloth drapes strictly across the floating photo plate
    const img = getImg();
    const fW = img && img.offsetWidth > 4 ? Math.min(width, img.offsetWidth) : width;
    const fH = img && img.offsetHeight > 4 ? Math.min(height, img.offsetHeight) : height;
    const fx0 = img && img.offsetWidth > 4 ? img.offsetLeft : (width - fW) * 0.5;
    const fy0 = img && img.offsetHeight > 4 ? img.offsetTop : (height - fH) * 0.5;

    // Curved Prismatic RGB Laser Scan-Arc (sweeps across image on crystallize / scan() / replay() like Gemini Nano Banana)
    const drawPrismScan = () => {
      if (!scanActive) return;
      const p = scanState.progress;
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const yFrac = scanState.direction > 0 ? 1.04 - eased * 1.08 : -0.04 + eased * 1.08;
      const beamY = fy0 + yFrac * fH;
      const bow = Math.min(30, fH * 0.072) * Math.sin(clamp01(p) * Math.PI);
      const env = Math.sin(clamp01(p) * Math.PI);
      if (env < 0.01) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(fx0, fy0, fW, fH);
      ctx.clip();

      // 1. Genuine RGB chromatic dispersion wake trailing behind the scan arc
      if (prismSprites) {
        const bw = Math.max(2, Math.round(fW));
        const bh = Math.max(2, Math.round(fH));
        if (!prismBandCanvas) prismBandCanvas = document.createElement('canvas');
        if (prismBandCanvas.width !== bw || prismBandCanvas.height !== bh) {
          prismBandCanvas.width = bw;
          prismBandCanvas.height = bh;
        }
        const pg = prismBandCanvas.getContext('2d');
        if (pg) {
          const shift = Math.max(5, fH * 0.022) * env;
          pg.clearRect(0, 0, bw, bh);
          pg.globalCompositeOperation = 'lighter';
          pg.globalAlpha = 0.85 * env;
          pg.drawImage(prismSprites.r, 0, -shift * 1.2, bw, bh);
          pg.drawImage(prismSprites.g, 0, shift * 0.25, bw, bh);
          pg.drawImage(prismSprites.b, 0, shift * 1.45, bw, bh);
          // Mask RGB refraction cleanly to a curved band around the laser front
          pg.globalCompositeOperation = 'destination-in';
          pg.globalAlpha = 1;
          const bandH = Math.max(38, fH * 0.17);
          const localY = beamY - fy0;
          const maskG = pg.createLinearGradient(0, localY - bandH * 0.7, 0, localY + bandH * 0.75);
          maskG.addColorStop(0, 'rgba(0,0,0,0)');
          maskG.addColorStop(0.45, 'rgba(0,0,0,0.92)');
          maskG.addColorStop(0.68, 'rgba(0,0,0,0.48)');
          maskG.addColorStop(1, 'rgba(0,0,0,0)');
          pg.fillStyle = maskG;
          pg.fillRect(0, 0, bw, bh);
          pg.globalCompositeOperation = 'source-over';
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha = 0.72 * env;
          ctx.drawImage(prismBandCanvas, fx0, fy0, fW, fH);
        }
      }

      // 2. Curved iridescent optical bloom + razor-hot white laser arc with silky horizontal end-taper (zero hard clip!)
      ctx.globalCompositeOperation = 'screen';
      const traceArc = (offsetY: number) => {
        ctx.beginPath();
        ctx.moveTo(fx0, beamY + offsetY);
        ctx.quadraticCurveTo(fx0 + fW * 0.5, beamY - bow + offsetY, fx0 + fW, beamY + offsetY);
      };
      const horizFade = (r: number, g: number, b: number, a: number) => {
        const lg = ctx.createLinearGradient(fx0, 0, fx0 + fW, 0);
        lg.addColorStop(0, `rgba(${r},${g},${b},0)`);
        lg.addColorStop(0.12, `rgba(${r},${g},${b},${(a * 0.85).toFixed(3)})`);
        lg.addColorStop(0.5, `rgba(${r},${g},${b},${a.toFixed(3)})`);
        lg.addColorStop(0.88, `rgba(${r},${g},${b},${(a * 0.85).toFixed(3)})`);
        lg.addColorStop(1, `rgba(${r},${g},${b},0)`);
        return lg;
      };
      ctx.lineCap = 'round';
      // Wide cool cyan-indigo optical veil glow
      traceArc(0);
      ctx.strokeStyle = horizFade(130, 212, 255, 0.36 * env);
      ctx.lineWidth = Math.max(14, fH * 0.048);
      ctx.stroke();
      // Chromatic violet-rose trailing fringe
      traceArc(scanState.direction > 0 ? 5 : -5);
      ctx.strokeStyle = horizFade(244, 130, 255, 0.25 * env);
      ctx.lineWidth = Math.max(7, fH * 0.022);
      ctx.stroke();
      // Razor-hot pearlescent white core
      traceArc(0);
      ctx.strokeStyle = horizFade(255, 254, 250, 0.96 * env);
      ctx.lineWidth = Math.max(2.0, fH * 0.0065);
      ctx.stroke();
      ctx.restore();
    };

    const veilVis = Math.max(phaseIntensity, wakeGain * 0.9, rippleActive ? 0.95 : 0);
    if (veilVis < 0.015) {
      drawPrismScan();
      return;
    }

    // Proportional mobile & desktop scale: keeps dots jewel-fine on 390px mobile AND crisp on 1440px Retina!
    const sizeScale = clamp(Math.min(fW, fH) / 400, 0.62, 1.08);
    const baseStep = mode === 'dots' ? 3.0 : mode === 'dither' ? 3.2 : mode === 'braille' ? 6.0 : 6.6;
    const step = clamp(cfg.density ?? baseStep * (0.34 + 0.66 * sizeScale), 2.1, 16);

    const cols = Math.floor(fW / step);
    const rows = Math.floor(fH / step);
    const customTint = cfg.tint !== 'auto' && cfg.tint !== 'pearl' ? parseHexColor(cfg.tint) : null;
    const useContent = cfg.contentAware && content !== null;

    // Travelling volumetric Gemini wave-light ribbons gliding diagonally across the 3D mask (feathered on all 4 edges, zero hard clip!)
    const wavePos = 0.5 + 0.56 * Math.sin(t * 0.58 - 0.4);
    const wavePos2 = 0.5 - 0.52 * Math.cos(t * 0.41 + 0.7);
    const lightGain = clamp01(phaseIntensity * (cfg.state === 'generating' ? 0.38 : 0.22) + energy * 0.16);
    if (lightGain > 0.015) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Primary pearlescent diagonal wave-light ribbon (-30° optical caustic sweep)
      const cx1 = fx0 + wavePos * fW;
      const cy1 = fy0 + (0.48 + 0.12 * Math.cos(t * 0.44)) * fH;
      ctx.save();
      ctx.translate(cx1, cy1);
      ctx.rotate(-0.52);
      ctx.scale(0.52, 1.85);
      const r1 = Math.max(fW, fH) * 0.48;
      const g1 = ctx.createRadialGradient(0, 0, 0, 0, 0, r1);
      g1.addColorStop(0, `rgba(255,251,242,${(lightGain * 0.78).toFixed(3)})`);
      g1.addColorStop(0.32, `rgba(224,238,255,${(lightGain * 0.36).toFixed(3)})`);
      g1.addColorStop(0.7, `rgba(255,244,228,${(lightGain * 0.09).toFixed(3)})`);
      g1.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(-r1, -r1, r1 * 2, r1 * 2);
      ctx.restore();

      // Secondary counter-drifting iridescent sheen wave
      const cx2 = fx0 + wavePos2 * fW;
      const cy2 = fy0 + (0.52 - 0.14 * Math.sin(t * 0.36)) * fH;
      ctx.save();
      ctx.translate(cx2, cy2);
      ctx.rotate(0.46);
      ctx.scale(0.58, 1.55);
      const r2 = Math.max(fW, fH) * 0.4;
      const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, r2);
      g2.addColorStop(0, `rgba(208,228,255,${(lightGain * 0.48).toFixed(3)})`);
      g2.addColorStop(0.5, `rgba(255,248,236,${(lightGain * 0.14).toFixed(3)})`);
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(-r2, -r2, r2 * 2, r2 * 2);
      ctx.restore();

      // Soft 4-edge feathered mask on the wave-light so it dissolves seamlessly into the bokeh aura (zero hard rectangle!)
      if (cfg.feather) {
        ctx.globalCompositeOperation = 'destination-in';
        const gh = ctx.createLinearGradient(fx0, 0, fx0 + fW, 0);
        gh.addColorStop(0, 'rgba(0,0,0,0)');
        gh.addColorStop(0.16, 'rgba(0,0,0,1)');
        gh.addColorStop(0.84, 'rgba(0,0,0,1)');
        gh.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gh;
        ctx.fillRect(0, 0, width, height);

        const gv = ctx.createLinearGradient(0, fy0, 0, fy0 + fH);
        gv.addColorStop(0, 'rgba(0,0,0,0)');
        gv.addColorStop(0.16, 'rgba(0,0,0,1)');
        gv.addColorStop(0.84, 'rgba(0,0,0,1)');
        gv.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gv;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }

    if (mode === 'ascii' || mode === 'braille' || mode === 'blocks') {
      const fontSize = Math.round(step * (mode === 'braille' ? 1.12 : 1.0));
      ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    const aspect = width / Math.max(1, height);
    const pulseBoost = 1 + energy * 0.45;
    const tA = t * 0.86;
    const tB = t * 0.62;
    const tC = t * 0.48;

    // Bilinear field sampler so 3D depth-mask contours are silky smooth with zero grid stairstepping
    const cw = content?.width ?? 1;
    const ch = content?.height ?? 1;

    for (let r = 0; r <= rows; r++) {
      const v = rows > 0 ? r / rows : 0;
      const baseY = fy0 + v * fH;

      // Soft interior feathering dissolves dots into mist BEFORE the feathered card edge (zero edge bunching!)
      const edgeV = cfg.feather ? smoothstep(0.03, 0.18, v) * smoothstep(0.03, 0.18, 1 - v) : 1;
      if (edgeV < 0.02) continue;

      for (let c = 0; c <= cols; c++) {
        const u = cols > 0 ? c / cols : 0;
        const baseX = fx0 + u * fW;
        const edgeH = cfg.feather ? smoothstep(0.03, 0.18, u) * smoothstep(0.03, 0.18, 1 - u) : 1;
        const edgeMask = edgeH * edgeV;
        if (edgeMask < 0.02) continue;
        const dispFade = edgeMask * edgeMask * sizeScale;

        let luma = 0.45, edgeMag = 0, depthVal = 0.5, dGx = 0, dGy = 0;
        let pr = 255, pg = 252, pb = 247;
        if (useContent && content) {
          const fx = u * (cw - 1);
          const fy = v * (ch - 1);
          const x0 = Math.min(cw - 1, Math.max(0, fx | 0));
          const y0 = Math.min(ch - 1, Math.max(0, fy | 0));
          const x1 = Math.min(cw - 1, x0 + 1);
          const y1 = Math.min(ch - 1, y0 + 1);
          const tx = fx - x0;
          const ty = fy - y0;
          const i00 = y0 * cw + x0;
          const i10 = y0 * cw + x1;
          const i01 = y1 * cw + x0;
          const i11 = y1 * cw + x1;
          const w00 = (1 - tx) * (1 - ty);
          const w10 = tx * (1 - ty);
          const w01 = (1 - tx) * ty;
          const w11 = tx * ty;

          luma = content.luma[i00] * w00 + content.luma[i10] * w10 + content.luma[i01] * w01 + content.luma[i11] * w11;
          edgeMag = content.edge[i00] * w00 + content.edge[i10] * w10 + content.edge[i01] * w01 + content.edge[i11] * w11;
          depthVal = content.depth[i00] * w00 + content.depth[i10] * w10 + content.depth[i01] * w01 + content.depth[i11] * w11;
          dGx = content.depthGradX[i00] * w00 + content.depthGradX[i10] * w10 + content.depthGradX[i01] * w01 + content.depthGradX[i11] * w11;
          dGy = content.depthGradY[i00] * w00 + content.depthGradY[i10] * w10 + content.depthGradY[i01] * w01 + content.depthGradY[i11] * w11;
          // Smooth bilinear RGB sampling so dot ribbons carry silky, artifact-free local color transitions
          pr = content.rgb[i00 * 3] * w00 + content.rgb[i10 * 3] * w10 + content.rgb[i01 * 3] * w01 + content.rgb[i11 * 3] * w11;
          pg = content.rgb[i00 * 3 + 1] * w00 + content.rgb[i10 * 3 + 1] * w10 + content.rgb[i01 * 3 + 1] * w01 + content.rgb[i11 * 3 + 1] * w11;
          pb = content.rgb[i00 * 3 + 2] * w00 + content.rgb[i10 * 3 + 2] * w10 + content.rgb[i01 * 3 + 2] * w01 + content.rgb[i11 * 3 + 2] * w11;
        }

        // True 3D Sculpted Cloth Topology + Subject Depth-Relief Draping:
        // Large perspective foreshortening physically compresses adjacent dot rows into gleaming curved 3D ribbons along fold crests!
        const maskWarp = useContent ? depthVal * 2.15 : 0;
        const p1 = u * 4.2 - v * 2.7 + tA + maskWarp;
        const p2 = u * 2.3 + v * 4.5 - tB - maskWarp * 0.72;
        const p3 = (u * 3.1 + v * 2.4) + Math.sin(p1) * 0.78 - tC;

        const s1 = Math.sin(p1), c1 = Math.cos(p1);
        const s2 = Math.sin(p2), c2 = Math.cos(p2);
        const s3 = Math.sin(p3), c3 = Math.cos(p3);

        const clothZ = (0.56 * s1 + 0.36 * c2 + 0.24 * s3) * pulseBoost;
        const subjectZ = useContent ? (depthVal - 0.38) * 1.85 : 0;
        const z = clothZ + subjectZ;
        const dzdu = (0.56 * 4.2 * c1 - 0.36 * 2.3 * s2 + 0.24 * 3.1 * c3) * pulseBoost;
        const dzdv = (-0.56 * 2.7 * c1 - 0.36 * 4.5 * s2 + 0.24 * 2.4 * c3) * pulseBoost;

        // Strong 3D foreshortening + subject normal wrap so dot rows bunch tightly into curved silk ribbons over contours!
        const formSlope = Math.hypot(dGx, dGy);
        const slope = Math.hypot(dzdu + dGx * 3.2, dzdv + dGy * 3.2);
        let dx = (-dzdu * 7.4 + dGx * 22.0 + z * (u - 0.5) * 18.5) * dispFade;
        let dy = (-dzdv * 7.4 + dGy * 22.0 + z * (v - 0.5) * 16.5) * dispFade;

        // Pointer silk cloth wake
        let ptrBoost = 0;
        if (cfg.hover !== 'none' && wakeGain > 0.01) {
          const px = baseX / width - pointer.smoothX;
          const py = baseY / height - pointer.smoothY;
          const pDist = Math.hypot(px * aspect, py);
          ptrBoost = Math.exp(-pDist * pDist * 16) * wakeGain;
          if (ptrBoost > 0.01) {
            const push = (cfg.hover === 'ripple' ? 26 : 16) * sizeScale;
            dx += px * ptrBoost * push;
            dy += py * ptrBoost * push;
          }
        }

        // Click caustic cloth ripple
        let ringBoost = 0;
        if (rippleActive) {
          const rx = baseX / width - rippleState.x;
          const ry = baseY / height - rippleState.y;
          const rDist = Math.hypot(rx * aspect, ry);
          const front = rippleState.age * 0.58;
          const q = (rDist - front) * 9.5;
          ringBoost = Math.exp(-(q * q)) * Math.max(0, 1 - rippleState.age / 2.5);
          if (ringBoost > 0.01) {
            dx += (rx / (rDist + 0.02)) * ringBoost * 13 * sizeScale;
            dy += (ry / (rDist + 0.02)) * ringBoost * 13 * sizeScale;
          }
        }

        // Travelling Gemini wave-light excitation: dots along 3D mask ridges flare softly as the light wave sweeps past!
        const diagCoord = u * 0.82 + v * 0.36;
        const wDist1 = diagCoord - (wavePos * 0.82 + 0.18);
        const wDist2 = (u * 0.72 - v * 0.42 + 0.2) - (wavePos2 * 0.72);
        const waveLight = Math.exp(-(wDist1 * wDist1) * 13.5) + Math.exp(-(wDist2 * wDist2) * 16.0) * 0.55;

        // Grazing-angle 3D cloth fold + sculpted 3D mask contour gleam
        const foldRaw = smoothstep(1.15, 3.6, slope);
        const foldGlow = Math.pow(foldRaw, 1.32);
        const maskRim = smoothstep(0.08, 0.52, formSlope) * 0.65;
        const lightShimmer = waveLight * (0.38 + foldGlow * 0.55 + maskRim * 0.45);
        const rawCrest = clamp01(foldGlow * 0.62 + maskRim * 0.42 + lightShimmer * 0.72 + (cfg.state === 'generating' ? 0.06 : 0));

        // Content-aware optical balance: luminous along 3D mask contours, shadows & light wave;
        // whisper-sheer over sharp bright faces/eyes so subject detail stays crystal clear!
        const shadowLift = useContent
          ? clamp(0.14 + Math.pow(1 - luma, 1.3) * 0.88 + edgeMag * 0.46 + maskRim * 0.34, 0.09, 1.28)
          : 0.88;

        const baseAlpha = rawCrest * phaseIntensity * shadowLift;
        const alpha = clamp01((baseAlpha + ptrBoost * 0.56 + ringBoost * 0.85 + energy * rawCrest * 0.3) * edgeMask);
        if (alpha < 0.045) continue;

        // Vivid content-aware color tinting: lifts local subject chroma + ambient harmony so dots glow in the photo's real colors!
        let tr = 255, tg = 252, tb = 247;
        if (customTint) {
          [tr, tg, tb] = customTint;
        } else if (cfg.tint === 'auto' && useContent && content) {
          // Harmonize dark background dots with the photo's ambient aura so empty shadows sparkle with colored mist
          const darkMix = smoothstep(0.06, 0.26, luma);
          const amb = content.ambientRgb;
          const sr = pr * darkMix + (amb[0] * 0.72 + 54) * (1 - darkMix);
          const sg = pg * darkMix + (amb[1] * 0.72 + 56) * (1 - darkMix);
          const sb = pb * darkMix + (amb[2] * 0.72 + 68) * (1 - darkMix);
          // Boost saturation 1.55x and lift luminance floor so crimson/magenta/cobalt/gold dots stay crisp & jewel-bright
          const avg = (sr + sg + sb) / 3;
          let cr = clamp(avg + (sr - avg) * 1.55, 0, 255);
          let cg = clamp(avg + (sg - avg) * 1.55, 0, 255);
          let cb = clamp(avg + (sb - avg) * 1.55, 0, 255);
          const peak = Math.max(cr, cg, cb, 1);
          const lift = peak < 185 ? 185 / peak : 1;
          cr = Math.min(255, cr * lift);
          cg = Math.min(255, cg * lift);
          cb = Math.min(255, cb * lift);
          // Blend 72% vivid lifted subject chroma with 28% pearlescent highlight on wave crests
          const pearl = clamp(0.22 + waveLight * 0.24 + foldGlow * 0.14, 0.16, 0.56);
          tr = Math.min(255, Math.round(cr * (1 - pearl) + 255 * pearl));
          tg = Math.min(255, Math.round(cg * (1 - pearl) + 252 * pearl));
          tb = Math.min(255, Math.round(cb * (1 - pearl) + 250 * pearl));
        }

        const x = baseX + dx;
        const y = baseY + dy;

        if (mode === 'dots') {
          // Jewel-fine proportional pinpoint micro-dots (tight luminous ribbons along 3D crests!)
          const rScale = 0.44 + 0.56 * sizeScale;
          const radius = (0.38 + foldGlow * 0.34 + waveLight * 0.18 + edgeMag * 0.12 + ringBoost * 0.34) * rScale;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.92, alpha * 1.08).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        } else if (mode === 'dither') {
          const threshold = BAYER8[(r & 7) * 8 + (c & 7)];
          const signal = clamp01((useContent ? (1 - luma) * 0.55 + edgeMag * 0.45 : 0.55) * 0.65 + alpha * 0.55);
          if (signal <= threshold) continue;
          const size = Math.max(1.0, step * (0.28 + foldGlow * 0.24));
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.92, alpha * 1.1).toFixed(3)})`;
          ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size);
        } else {
          const tone = useContent ? clamp01((1 - luma) * 0.52 + edgeMag * 0.48 + foldGlow * 0.3) : clamp01(alpha);
          const idx = Math.min(ramp.length - 1, Math.max(1, Math.floor(tone * ramp.length)));
          const glyph = ramp[idx];
          if (!glyph || glyph === ' ') continue;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.92, alpha).toFixed(3)})`;
          ctx.fillText(glyph, x, y);
        }
      }
    }

    drawPrismScan();
  };

  // Pointer & click listeners
  const onPointerMove = (e: PointerEvent) => {
    if (cfg.hover === 'none') return;
    const r = element.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    pointer.x = clamp01((e.clientX - r.left) / r.width);
    pointer.y = clamp01((e.clientY - r.top) / r.height);
    pointer.active = true;
    if (cfg.reducedMotion ?? prefersReduced()) draw(time);
  };
  const onPointerLeave = () => { pointer.active = false; };
  const onClick = (e: MouseEvent) => {
    if (cfg.click === 'none') return;
    const r = element.getBoundingClientRect();
    const nx = r.width > 0 ? clamp01((e.clientX - r.left) / r.width) : 0.5;
    const ny = r.height > 0 ? clamp01((e.clientY - r.top) / r.height) : 0.5;
    if (cfg.click === 'crystallize') {
      void replay();
    } else {
      ripple(nx, ny);
    }
  };

  element.addEventListener('pointermove', onPointerMove, { passive: true });
  element.addEventListener('pointerleave', onPointerLeave, { passive: true });
  element.addEventListener('click', onClick);

  const ro = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => { resize(); draw(time); })
    : null;
  ro?.observe(element);

  const clearReplay = () => {
    for (const id of replayTimers) clearTimeout(id);
    replayTimers = [];
  };

  const setState = (next: SilkVeilState) => {
    const prev = cfg.state;
    cfg.state = next;
    element.dataset.veilState = next;
    targetIntensity = next === 'generating' ? 1.25 : next === 'refining' ? 1 : 0;
    applyPhotoPresentation();
    if (next === 'done' && (prev === 'generating' || prev === 'refining')) {
      scan(980);
    }
    cfg.onState?.(next);
    if (cfg.reducedMotion ?? prefersReduced()) {
      phaseIntensity = targetIntensity;
      draw(time);
    }
  };

  const setMode = (mode: SilkVeilMode, charset?: SilkVeilOptions['charset']) => {
    cfg.mode = mode;
    if (charset !== undefined) cfg.charset = charset;
    draw(time);
  };

  const ripple = (x = 0.5, y = 0.48) => {
    rippleState.x = clamp01(x);
    rippleState.y = clamp01(y);
    rippleState.age = 0;
    if (cfg.reducedMotion ?? prefersReduced()) draw(time + 0.4);
  };

  const scan = (durationMs = 1050) => {
    scanState.progress = 0;
    scanState.duration = Math.max(0.35, durationMs / 1000);
    scanState.direction = scanState.direction > 0 ? -1 : 1;
    if (cfg.reducedMotion ?? prefersReduced()) {
      scanState.progress = 0.48;
      draw(time);
    }
  };

  const replay = (durationMs = 2600): Promise<void> => {
    clearReplay();
    return new Promise(resolve => {
      if (destroyed) { resolve(); return; }
      setState('generating');
      scan(Math.round(durationMs * 0.46));
      ripple(0.5, 0.48);
      const t1 = setTimeout(() => {
        if (destroyed) return;
        setState('refining');
        ripple(0.5, 0.48);
      }, Math.round(durationMs * 0.48));
      const t2 = setTimeout(() => {
        if (destroyed) return;
        setState('done');
        resolve();
      }, durationMs);
      replayTimers.push(t1, t2);
    });
  };

  resize();
  element.dataset.veilState = cfg.state;
  applyPhotoPresentation();
  draw(time);

  let last = typeof performance !== 'undefined' ? performance.now() : 0;
  const loop = (now: number) => {
    if (destroyed) return;
    raf = requestAnimationFrame(loop);
    if (paused) { last = now; return; }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    if (!still) {
      time += dt * clamp(cfg.speed, 0, 5);
      phaseIntensity += (targetIntensity - phaseIntensity) * Math.min(1, dt * 4.5);
      const ptrTarget = pointer.active ? 1 : 0;
      pointer.smooth += (ptrTarget - pointer.smooth) * Math.min(1, dt * 6);
      pointer.smoothX += (pointer.x - pointer.smoothX) * Math.min(1, dt * 7);
      pointer.smoothY += (pointer.y - pointer.smoothY) * Math.min(1, dt * 7);
      if (rippleState.age < 3) rippleState.age += dt;
      if (scanState.progress <= 1.05) scanState.progress += dt / scanState.duration;
      draw(time);
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    raf = requestAnimationFrame(loop);
  }

  return {
    get supported() { return !!ctx && !destroyed; },
    get field() { return null; },
    get state() { return cfg.state; },
    setState,
    setMode,
    ripple,
    scan,
    replay,
    refreshContent,
    setEnergy(level: number) { externalEnergy = clamp01(level); },
    update(patch: Partial<SilkVeilOptions>) {
      if (destroyed) return;
      const audioChanged = patch.audio !== undefined && patch.audio !== cfg.audio;
      const stateChanged = patch.state !== undefined && patch.state !== cfg.state;
      Object.assign(cfg, patch);
      if (audioChanged) setupAudio();
      if (stateChanged) setState(cfg.state);
      else applyPhotoPresentation();
      if (patch.image !== undefined || patch.contentAware !== undefined) refreshContent();
      draw(time);
    },
    play() { paused = false; },
    pause() { paused = true; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearReplay();
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      ro?.disconnect();
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerleave', onPointerLeave);
      element.removeEventListener('click', onClick);
      img0?.removeEventListener('load', onImgLoad);
      ambientCanvas.remove();
      canvas.remove();
      element.style.position = savedPos;
      element.style.overflow = savedOverflow;
      element.style.background = savedBg;
      delete element.dataset.veilState;
      const img = getImg();
      if (img) {
        img.style.webkitMaskImage = '';
        img.style.webkitMaskComposite = '';
        img.style.maskImage = '';
        img.style.maskComposite = '';
        img.style.filter = '';
        img.style.transform = '';
        img.style.transition = '';
        img.style.willChange = '';
      }
      if (audioCtx) void audioCtx.close().catch(() => {});
    },
  };
}
