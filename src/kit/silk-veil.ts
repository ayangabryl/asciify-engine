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

  const d = Math.max(1, ambCount);
  return {
    width,
    height,
    luma,
    edge,
    gradX,
    gradY,
    rgb,
    ambientRgb: [Math.round(ambR / d), Math.round(ambG / d), Math.round(ambB / d)] as const,
  };
}

function sampleImageToContentField(img: HTMLImageElement, sampleW = 72, sampleH = 72): ContentField | null {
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

    // True 4-edge feathered rectangular mask (matches Nano Banana 3 floating rectangular plate, NOT an oval vignette)
    if (cfg.feather) {
      const hMask = 'linear-gradient(to right, transparent 0%, #000 9%, #000 91%, transparent 100%)';
      const vMask = 'linear-gradient(to bottom, transparent 0%, #000 9%, #000 91%, transparent 100%)';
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
    const idleY = Math.sin(t * 0.42) * 5.2 * active;
    const idleX = Math.cos(t * 0.31) * 2.6 * active;
    const ptrY = (pointer.smoothX - 0.5) * 10.5 * pointer.smooth;
    const ptrX = (0.5 - pointer.smoothY) * 6.8 * pointer.smooth;
    const ry = idleY + ptrY;
    const rx = idleX + ptrX;
    const alreadyInset = img.offsetWidth > 4 && width > 4 && img.offsetWidth < width * 0.88;
    const baseScale = cfg.feather ? (alreadyInset ? 0.985 : 0.905) : 1;
    const scale = baseScale + 0.01 * Math.sin(t * 0.38) * active;
    const bobY = Math.sin(t * 0.64) * 3.2 * active;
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
    const visibility = Math.max(phaseIntensity, wakeGain * 0.9, rippleActive ? 0.95 : 0);
    if (visibility < 0.015) return;

    const mode = cfg.mode;
    const ramp = resolveSilkRamp(mode, cfg.charset);
    // Ultra-fine organza cloth pitch matching Google Nano Banana 3's pinpoint silk mesh
    const step = clamp(
      cfg.density ?? (mode === 'dots' ? 2.9 : mode === 'dither' ? 3.2 : mode === 'braille' ? 6.0 : 6.6),
      2.4,
      16,
    );

    // Measure untransformed visual box so cloth drapes strictly across the floating photo plate
    const img = getImg();
    const fW = img && img.offsetWidth > 4 ? Math.min(width, img.offsetWidth) : width;
    const fH = img && img.offsetHeight > 4 ? Math.min(height, img.offsetHeight) : height;
    const fx0 = img && img.offsetWidth > 4 ? img.offsetLeft : (width - fW) * 0.5;
    const fy0 = img && img.offsetHeight > 4 ? img.offsetTop : (height - fH) * 0.5;

    const cols = Math.floor(fW / step);
    const rows = Math.floor(fH / step);
    const customTint = cfg.tint !== 'auto' && cfg.tint !== 'pearl' ? parseHexColor(cfg.tint) : null;
    const useContent = cfg.contentAware && content !== null;

    if (mode === 'ascii' || mode === 'braille' || mode === 'blocks') {
      const fontSize = Math.round(step * (mode === 'braille' ? 1.12 : 1.0));
      ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    const aspect = width / Math.max(1, height);
    const pulseBoost = 1 + energy * 0.45;
    const tA = t * 0.88;
    const tB = t * 0.66;
    const tC = t * 0.52;

    for (let r = 0; r <= rows; r++) {
      const v = rows > 0 ? r / rows : 0;
      const baseY = fy0 + v * fH;

      // Soft interior feathering dissolves dots into mist BEFORE the feathered card edge (zero edge bunching!)
      const edgeV = cfg.feather ? smoothstep(0.02, 0.16, v) * smoothstep(0.02, 0.16, 1 - v) : 1;
      if (edgeV < 0.02) continue;

      for (let c = 0; c <= cols; c++) {
        const u = cols > 0 ? c / cols : 0;
        const baseX = fx0 + u * fW;
        const edgeH = cfg.feather ? smoothstep(0.02, 0.16, u) * smoothstep(0.02, 0.16, 1 - u) : 1;
        const edgeMask = edgeH * edgeV;
        if (edgeMask < 0.02) continue;
        const dispFade = edgeMask * edgeMask;

        let luma = 0.45, edgeMag = 0;
        let pr = 255, pg = 252, pb = 247;
        if (useContent && content) {
          const sx = Math.min(content.width - 1, Math.max(0, Math.floor(u * (content.width - 1))));
          const sy = Math.min(content.height - 1, Math.max(0, Math.floor(v * (content.height - 1))));
          const si = sy * content.width + sx;
          luma = content.luma[si];
          edgeMag = content.edge[si];
          pr = content.rgb[si * 3];
          pg = content.rgb[si * 3 + 1];
          pb = content.rgb[si * 3 + 2];
        }

        // True 3D undulating organza cloth height z(u,v,t) + analytical gradient (dzdu, dzdv).
        // Pure smooth cloth geometry (zero pixel jitter!) so adjacent rows physically bunch
        // along steep grazing folds into luminous silky moiré ribbons over the sharp subject.
        const p1 = u * 4.8 - v * 3.0 + tA + (useContent ? luma * 0.35 : 0);
        const p2 = u * 2.6 + v * 5.1 - tB;
        const p3 = (u * 3.5 + v * 2.7) + Math.sin(p1) * 0.72 - tC;

        const s1 = Math.sin(p1), c1 = Math.cos(p1);
        const s2 = Math.sin(p2), c2 = Math.cos(p2);
        const s3 = Math.sin(p3), c3 = Math.cos(p3);

        const z = (0.54 * s1 + 0.38 * c2 + 0.24 * s3) * pulseBoost;
        const dzdu = (0.54 * 4.8 * c1 - 0.38 * 2.6 * s2 + 0.24 * 3.5 * c3) * pulseBoost;
        const dzdv = (-0.54 * 3.0 * c1 - 0.38 * 5.1 * s2 + 0.24 * 2.7 * c3) * pulseBoost;

        // Smooth perspective cloth projection — keeps woven lattice lines geometrically pure with zero perimeter bunching
        const slope = Math.hypot(dzdu, dzdv);
        let dx = (-dzdu * 3.2 + z * (u - 0.5) * 11) * dispFade;
        let dy = (-dzdv * 3.2 + z * (v - 0.5) * 11) * dispFade;

        // Pointer silk cloth wake
        let ptrBoost = 0;
        if (cfg.hover !== 'none' && wakeGain > 0.01) {
          const px = baseX / width - pointer.smoothX;
          const py = baseY / height - pointer.smoothY;
          const pDist = Math.hypot(px * aspect, py);
          ptrBoost = Math.exp(-pDist * pDist * 16) * wakeGain;
          if (ptrBoost > 0.01) {
            const push = cfg.hover === 'ripple' ? 28 : 18;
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
            dx += (rx / (rDist + 0.02)) * ringBoost * 14;
            dy += (ry / (rDist + 0.02)) * ringBoost * 14;
          }
        }

        // Grazing-angle cloth fold ribbons: distinct luminous organza crests separated by serene sheer valleys
        const foldRaw = smoothstep(1.35, 3.65, slope);
        const foldGlow = Math.pow(foldRaw, 1.35);
        const ribbonWave = smoothstep(0.24, 0.92, 0.5 + 0.5 * s3);
        const rawCrest = clamp01(foldGlow * 0.78 + ribbonWave * foldGlow * 0.34 + (cfg.state === 'generating' ? 0.07 : 0));

        // Content-aware delicacy: luminous gossamer shimmer across shadows, hair & contours;
        // bright skin, eyes & highlights stay razor-sharp and untouched!
        const shadowLift = useContent
          ? clamp(0.09 + Math.pow(1 - luma, 1.35) * 0.98 + edgeMag * 0.42, 0.06, 1.24)
          : 0.86;

        const baseAlpha = rawCrest * phaseIntensity * shadowLift;
        const alpha = clamp01((baseAlpha + ptrBoost * 0.56 + ringBoost * 0.85 + energy * rawCrest * 0.3) * edgeMask);
        if (alpha < 0.045) continue;

        // Luminous warm alabaster-pearl harmonized subtly with local pixel RGB
        let tr = 255, tg = 252, tb = 247;
        if (customTint) {
          [tr, tg, tb] = customTint;
        } else if (cfg.tint === 'auto' && useContent) {
          tr = Math.min(255, Math.round(pr * 0.24 + 255 * 0.76));
          tg = Math.min(255, Math.round(pg * 0.24 + 252 * 0.76));
          tb = Math.min(255, Math.round(pb * 0.24 + 247 * 0.76));
        }

        const x = baseX + dx;
        const y = baseY + dy;

        if (mode === 'dots') {
          // Ultra-fine optical pinpoint micro-dots (0.36px - 0.78px), true Nano Banana 3 organza delicacy
          const radius = 0.36 + foldGlow * 0.34 + edgeMag * 0.1 + ringBoost * 0.34;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.86, alpha).toFixed(3)})`;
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
    cfg.state = next;
    element.dataset.veilState = next;
    targetIntensity = next === 'generating' ? 1.2 : next === 'refining' ? 1 : 0;
    applyPhotoPresentation();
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

  const replay = (durationMs = 2600): Promise<void> => {
    clearReplay();
    return new Promise(resolve => {
      if (destroyed) { resolve(); return; }
      setState('generating');
      ripple(0.5, 0.48);
      const t1 = setTimeout(() => {
        if (destroyed) return;
        setState('refining');
        ripple(0.5, 0.48);
      }, Math.round(durationMs * 0.44));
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
