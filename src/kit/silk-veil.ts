import { CHARACTER_SETS, resolveCharset } from '../studio/characters';
import { prefersReduced, type KitHandle, type KitOptions } from './core';

/** What the content-aware Silk Veil draws along its undulating 3D wave crests. */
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
  /** Rendering mark along wave crests: `'dots'` (Nano micro-dots), `'ascii'`, `'braille'`, `'blocks'`, or `'dither'` (64-level Bayer). Default `'dots'`. */
  mode?: SilkVeilMode;
  /** Named character set (any of `CHARACTER_SETS`) or custom string for `'ascii'` mode. Default `' .·:+*#'`. */
  charset?: keyof typeof CHARACTER_SETS | (string & {});
  /** Lifecycle phase: `'generating'` (dense veil + soft blur), `'refining'` (sweeping ribbons over sharp image), `'done'` (clear until hover), or `'idle'`. Default `'refining'`. */
  state?: SilkVeilState;
  /** Enable real-time Sobel edge + luminance + color analysis so waves hug real subject contours and tint naturally. Default `true`. */
  contentAware?: boolean;
  /** Automatically extract warm/cool edge color into an ambient diffused backdrop with feathered image edges. Default `true`. */
  ambientBleed?: boolean;
  /** Softly feather the image perimeter so it floats out of the ambient halo. Default `true`. */
  feather?: boolean;
  /** Mark tint: `'auto'` (blends luminous pearl with true underlying pixel color), `'pearl'` (warm alabaster white), or any CSS hex color. Default `'auto'`. */
  tint?: 'auto' | 'pearl' | (string & {});
  /** Base lattice spacing in CSS pixels (3.5–16). Default `5.4` for dots/dither, `8.5` for characters. */
  density?: number;
  /** Wave animation speed multiplier (0 holds still). Default `1`. */
  speed?: number;
  /** Pointer hover behavior (`'wake'` wakes the silk mesh under cursor, `'ripple'` displaces, `'none'` disables). Default `'wake'`. */
  hover?: SilkVeilHover;
  /** Click / tap response (`'ripple'` sends expanding wave ring, `'crystallize'` triggers a reveal pass). Default `'ripple'`. */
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
  /** Fires an expanding luminous caustic ripple at normalized `[0..1, 0..1]` (default center). */
  ripple(x?: number, y?: number): void;
  /** Plays a full `generating -> refining -> done` reveal sequence (resolves on completion). */
  replay(durationMs?: number): Promise<void>;
  /** Re-analyzes the underlying image after `img.src` changes. */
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
      // Perceptual Rec.709 luminance
      luma[idx] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      // Perimeter pixels drive the warm/cool ambient diffused backdrop halo
      if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) {
        ambR += r;
        ambG += g;
        ambB += b;
        ambCount++;
      }
    }
  }

  // Sobel 3x3 edge magnitude & tangent gradient for contour-hugging silk waves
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
      const mag = Math.min(1, Math.hypot(gx, gy) * 0.65);
      const i = row + x;
      edge[i] = mag;
      gradX[i] = gx;
      gradY[i] = gy;
    }
  }

  const ambientRgb: [number, number, number] = ambCount > 0
    ? [Math.round(ambR / ambCount), Math.round(ambG / ambCount), Math.round(ambB / ambCount)]
    : [46, 36, 28];

  return { width, height, luma, edge, gradX, gradY, rgb, ambientRgb };
}

function sampleImageToContentField(img: HTMLImageElement): ContentField | null {
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth < 2 || img.naturalHeight < 2) return null;
  try {
    const maxDim = 96;
    const aspect = img.naturalWidth / img.naturalHeight;
    const w = aspect >= 1 ? maxDim : Math.max(16, Math.round(maxDim * aspect));
    const h = aspect >= 1 ? Math.max(16, Math.round(maxDim / aspect)) : maxDim;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const c = off.getContext('2d', { willReadFrequently: true });
    if (!c) return null;
    c.drawImage(img, 0, 0, w, h);
    const data = c.getImageData(0, 0, w, h).data;
    return analyzeContentPixels(data, w, h);
  } catch {
    // Cross-origin tainted images gracefully fall back to smooth geometric silk flow.
    return null;
  }
}

function resolveSilkRamp(mode: SilkVeilMode, charset?: SilkVeilOptions['charset']): string {
  if (mode === 'braille') return BRAILLE_RAMP;
  if (mode === 'blocks') return BLOCK_RAMP;
  if (typeof charset === 'string' && charset.length > 0) {
    return resolveCharset(charset) ?? charset;
  }
  return DEFAULT_ASCII_RAMP;
}

/**
 * Content-aware 3D-warped Silk Veil over any image:
 * - Analyzes the image's Sobel edges, contour gradients, luminance, and perimeter color in ~1ms
 * - Drapes a dense curvilinear lattice of micro-dots, ASCII/Braille/Block characters, or 64-level Bayer dither
 *   whose silk waves bend organically around real subject contours and blend with underlying pixel colors
 * - Built for AI image generation (`generating -> refining -> done`), inpainting/upscaling, progressive image reveals,
 *   luxury photo hovers, and optional Web Audio / BPM reactivity — zero dependencies.
 */
export function silkVeil(element: HTMLElement, options: SilkVeilOptions = {}): SilkVeilHandle {
  const cfg = {
    mode: options.mode ?? 'dots' as SilkVeilMode,
    charset: options.charset,
    state: options.state ?? 'refining' as SilkVeilState,
    contentAware: options.contentAware !== false,
    ambientBleed: options.ambientBleed !== false,
    feather: options.feather !== false,
    tint: options.tint ?? 'auto',
    density: options.density,
    speed: options.speed ?? 1,
    hover: options.hover ?? 'wake' as SilkVeilHover,
    click: options.click ?? 'ripple' as SilkVeilClick,
    audio: options.audio ?? false as SilkVeilAudio,
    reducedMotion: options.reducedMotion,
    onState: options.onState,
    image: options.image,
  };

  let destroyed = false;
  let paused = false;
  let raf = 0;
  let time = 1.85;
  let phaseIntensity = cfg.state === 'generating' ? 1.35 : cfg.state === 'refining' ? 1 : 0;
  let targetIntensity = phaseIntensity;
  let externalEnergy = 0;
  let content: ContentField | null = null;
  let replayTimers: ReturnType<typeof setTimeout>[] = [];

  const pointer = { x: 0.5, y: 0.45, active: false, smooth: 0 };
  const rippleState = { x: 0.5, y: 0.45, age: 10 };

  const getImg = () => (cfg.image === undefined ? element.querySelector('img') : cfg.image);

  // Preserve original inline host styles so destroy() restores cleanly
  const savedPos = element.style.position;
  const savedOverflow = element.style.overflow;
  const savedBg = element.style.background;
  if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
    element.style.position = 'relative';
  }
  element.style.overflow = 'hidden';

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;';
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

  const applyPhotoPresentation = () => {
    const img = getImg();
    if (!img) return;
    if (cfg.feather) {
      const mask = 'radial-gradient(ellipse 70% 76% at 50% 48%, #000 42%, transparent 92%)';
      img.style.webkitMaskImage = mask;
      img.style.maskImage = mask;
    } else {
      img.style.webkitMaskImage = '';
      img.style.maskImage = '';
    }
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    img.style.transition = still ? 'none' : 'filter 480ms cubic-bezier(.16,1,.3,1), opacity 420ms ease';
    if (cfg.state === 'generating') {
      img.style.filter = 'blur(8px) saturate(1.15) brightness(0.92)';
    } else if (cfg.state === 'refining') {
      img.style.filter = 'blur(0.4px) saturate(1.04)';
    } else {
      img.style.filter = 'none';
    }
    if (cfg.ambientBleed && content) {
      const [r, g, b] = content.ambientRgb;
      const hi = `rgb(${Math.min(255, Math.round(r * 0.95 + 14))}, ${Math.min(255, Math.round(g * 0.95 + 10))}, ${Math.min(255, Math.round(b * 0.95 + 8))})`;
      const mid = `rgb(${Math.round(r * 0.45)}, ${Math.round(g * 0.45)}, ${Math.round(b * 0.45)})`;
      const deep = `rgb(${Math.round(r * 0.16)}, ${Math.round(g * 0.16)}, ${Math.round(b * 0.16)})`;
      element.style.background = `radial-gradient(ellipse 74% 82% at 50% 48%, ${hi} 0%, ${mid} 52%, ${deep} 100%)`;
    }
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
    ctx.clearRect(0, 0, width, height);

    const energy = readAudioEnergy(t);
    const wakeGain = cfg.hover !== 'none' ? pointer.smooth : 0;
    const rippleActive = rippleState.age < 2.6;
    const visibility = Math.max(phaseIntensity, wakeGain * 0.9, rippleActive ? 0.95 : 0);
    if (visibility < 0.015) return;

    const mode = cfg.mode;
    const ramp = resolveSilkRamp(mode, cfg.charset);
    const step = clamp(
      cfg.density ?? (mode === 'dots' ? 5.2 : mode === 'dither' ? 4.4 : mode === 'braille' ? 7.6 : 8.6),
      3.5,
      18,
    );

    // Measure photo bounding box inside container so silk mesh hugs the exact rendered image
    const hostRect = element.getBoundingClientRect();
    const img = getImg();
    const imgRect = img && img.offsetWidth > 4 ? img.getBoundingClientRect() : hostRect;
    const fx0 = Math.max(0, imgRect.left - hostRect.left);
    const fy0 = Math.max(0, imgRect.top - hostRect.top);
    const fW = Math.max(1, Math.min(width, imgRect.width || width));
    const fH = Math.max(1, Math.min(height, imgRect.height || height));

    const cols = Math.floor(fW / step);
    const rows = Math.floor(fH / step);
    const customTint = cfg.tint !== 'auto' && cfg.tint !== 'pearl' ? parseHexColor(cfg.tint) : null;
    const useContent = cfg.contentAware && content !== null;

    if (mode === 'ascii' || mode === 'braille' || mode === 'blocks') {
      const fontSize = Math.round(step * (mode === 'braille' ? 1.15 : 1.05));
      ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    const aspect = width / Math.max(1, height);
    const pulseBoost = 1 + energy * 0.55;

    for (let r = 0; r <= rows; r++) {
      const v = rows > 0 ? r / rows : 0;
      const baseY = fy0 + v * fH;

      for (let c = 0; c <= cols; c++) {
        const u = cols > 0 ? c / cols : 0;
        const baseX = fx0 + u * fW;

        // Soft elliptical feather edge mask
        let edgeMask = 1;
        if (cfg.feather) {
          const nx = (u - 0.5) * 2.04;
          const ny = (v - 0.5) * 2.06;
          const rad2 = nx * nx + ny * ny;
          if (rad2 > 1.06) continue;
          edgeMask = Math.max(0, 1 - Math.pow(rad2, 2.2));
        }

        // Content-aware field lookup (luminance, Sobel edge, directional gradient, local RGB)
        let luma = 0.45, edgeMag = 0, gx = 0, gy = 0;
        let pr = 255, pg = 250, pb = 243;
        if (useContent && content) {
          const sx = Math.min(content.width - 1, Math.max(0, Math.floor(u * (content.width - 1))));
          const sy = Math.min(content.height - 1, Math.max(0, Math.floor(v * (content.height - 1))));
          const si = sy * content.width + sx;
          luma = content.luma[si];
          edgeMag = content.edge[si];
          gx = content.gradX[si];
          gy = content.gradY[si];
          pr = content.rgb[si * 3];
          pg = content.rgb[si * 3 + 1];
          pb = content.rgb[si * 3 + 2];
        }

        // 3D travelling silk cloth waves + content-aware contour hugging along Sobel tangents
        const w1 = Math.sin(u * 5.6 - v * 3.1 + t * 1.15 + luma * (useContent ? 1.4 : 0));
        const w2 = Math.cos(u * 3.3 + v * 6.0 - t * 0.88 - edgeMag * (useContent ? 1.2 : 0));
        const w3 = Math.sin(u * 4.4 + v * 4.1 + w1 * 1.35 - t * 0.72);

        // Tangent deflection bends the silk ribbon along the subject's real sculptural contours
        const contourDx = useContent ? (-gy * 11 + gx * 4) * edgeMag : 0;
        const contourDy = useContent ? (gx * 11 + gy * 4) * edgeMag : 0;

        let dx = ((w1 * 17 + w2 * 11) * pulseBoost + contourDx) * edgeMask;
        let dy = ((w2 * 15 - w1 * 11 + w3 * 6) * pulseBoost + contourDy) * edgeMask;

        // Pointer silk wake
        let ptrBoost = 0;
        if (cfg.hover !== 'none' && wakeGain > 0.01) {
          const px = baseX / width - pointer.x;
          const py = baseY / height - pointer.y;
          const pDist = Math.hypot(px * aspect, py);
          ptrBoost = Math.exp(-pDist * pDist * 14) * wakeGain;
          if (ptrBoost > 0.01) {
            const push = cfg.hover === 'ripple' ? 38 : 26;
            dx += px * ptrBoost * push;
            dy += py * ptrBoost * push;
          }
        }

        // Click expanding shockwave ring
        let ringBoost = 0;
        if (rippleActive) {
          const rx = baseX / width - rippleState.x;
          const ry = baseY / height - rippleState.y;
          const rDist = Math.hypot(rx * aspect, ry);
          const front = rippleState.age * 0.62;
          ringBoost = Math.exp(-Math.pow((rDist - front) * 9, 2)) * Math.max(0, 1 - rippleState.age / 2.5);
          if (ringBoost > 0.01) {
            dx += (rx / (rDist + 0.02)) * ringBoost * 18;
            dy += (ry / (rDist + 0.02)) * ringBoost * 18;
          }
        }

        // Caustic wave ribbon envelope: peaks shimmer across contours & shadows, dissolve cleanly in troughs
        const ribA = 0.5 + 0.5 * Math.sin((u * 4.1 + v * 2.5 + w1 * 0.72) * Math.PI - t * 1.2);
        const ribB = 0.5 + 0.5 * Math.cos((u * 2.7 - v * 3.8 + w2 * 0.62) * Math.PI + t * 0.92);
        const rawCrest = Math.pow(Math.max(ribA * 0.78 + ribB * 0.42 - 0.24, 0), 1.6);

        // Content-aware modulation: accentuate subject edges & rich chiaroscuro shadows while letting bright highlights breathe
        const subjectWeight = useContent
          ? clamp(0.42 + edgeMag * 0.95 + (1 - luma) * 0.48, 0.28, 1.38)
          : 1;

        const baseCrest = rawCrest * phaseIntensity * subjectWeight;
        const alpha = clamp01((baseCrest + ptrBoost * 0.72 + ringBoost * 0.9 + energy * rawCrest * 0.35) * edgeMask);
        if (alpha < 0.05) continue;

        // Content-aware luminous tint: blend crisp warm pearl with underlying local pixel RGB
        let tr = 255, tg = 250, tb = 243;
        if (customTint) {
          [tr, tg, tb] = customTint;
        } else if (cfg.tint === 'auto' && useContent) {
          // Lift local pixel color toward luminous pearl so dots glow delicately on dark regions and harmonize on color
          tr = Math.min(255, Math.round(pr * 0.34 + 255 * 0.66));
          tg = Math.min(255, Math.round(pg * 0.34 + 250 * 0.66));
          tb = Math.min(255, Math.round(pb * 0.34 + 243 * 0.66));
        }

        const x = baseX + dx;
        const y = baseY + dy;

        if (mode === 'dots') {
          const radius = 0.58 + rawCrest * 0.68 + edgeMag * 0.36 + ringBoost * 0.65;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        } else if (mode === 'dither') {
          // Content-aware 64-level ordered Bayer 8x8 veil: quantizes underlying luminance + crest energy into crisp print dots
          const threshold = BAYER8[(r & 7) * 8 + (c & 7)];
          const signal = clamp01((useContent ? luma * 0.72 + edgeMag * 0.45 : 0.55) * 0.8 + alpha * 0.45);
          if (signal <= threshold) continue;
          const size = Math.max(1.2, step * (0.34 + rawCrest * 0.26));
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.95, alpha * 1.15).toFixed(3)})`;
          ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size);
        } else {
          // Content-aware ASCII / Braille / Block characters riding the 3D silk contours
          const tone = useContent ? clamp01(luma * 0.58 + edgeMag * 0.42 + rawCrest * 0.28) : clamp01(alpha);
          const idx = Math.min(ramp.length - 1, Math.max(1, Math.floor(tone * ramp.length)));
          const glyph = ramp[idx];
          if (!glyph || glyph === ' ') continue;
          ctx.fillStyle = `rgba(${tr},${tg},${tb},${Math.min(0.95, alpha * 1.05).toFixed(3)})`;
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
    targetIntensity = next === 'generating' ? 1.35 : next === 'refining' ? 1 : 0;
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

  const replay = (durationMs = 2400): Promise<void> => {
    clearReplay();
    return new Promise(resolve => {
      if (destroyed) { resolve(); return; }
      setState('generating');
      ripple(0.5, 0.46);
      const t1 = setTimeout(() => {
        if (destroyed) return;
        setState('refining');
        ripple(0.5, 0.46);
      }, Math.round(durationMs * 0.42));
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
      canvas.remove();
      element.style.position = savedPos;
      element.style.overflow = savedOverflow;
      element.style.background = savedBg;
      delete element.dataset.veilState;
      const img = getImg();
      if (img) {
        img.style.webkitMaskImage = '';
        img.style.maskImage = '';
        img.style.filter = '';
        img.style.transition = '';
      }
      if (audioCtx) void audioCtx.close().catch(() => {});
    },
  };
}
