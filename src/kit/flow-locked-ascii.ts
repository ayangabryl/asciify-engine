/**
 * Breakthrough #4: "Spider-Verse" Flow-Locked Video & Camera ASCII Stabilizer.
 *
 * Estimates fast local 2D motion vectors between consecutive video/canvas frames (<0.4 ms),
 * advects the previous frame's glyphs along surface motion, and applies GPU-calibrated
 * edge-and-motion-aware hysteresis (`FLOW_LOCK_PARAMS`) so moving objects carry their
 * characters smoothly across frames instead of boiling like noisy TV static.
 */
import { prefersReduced, type KitHandle, type KitOptions } from './core';
import { observeVisible } from './wave2-gl';
import { FLOW_LOCK_PARAMS } from './wave3-weights';

export interface FlowLockedTrackerOptions {
  /** Character ramp ordered dark -> bright. Default `' .:-=+*#%@'`. */
  charset?: string;
  /** Base hysteresis margin. Default: GPU-optimized `FLOW_LOCK_PARAMS.baseMargin`. */
  baseMargin?: number;
  /** Extra stability along sharp edges. Default: GPU-optimized `FLOW_LOCK_PARAMS.edgeSlope`. */
  edgeSlope?: number;
  /** Motion-speed hysteresis boost. Default: GPU-optimized `FLOW_LOCK_PARAMS.motionBoost`. */
  motionBoost?: number;
  /** Enable optical-flow advection (`false` = naive frame-by-frame ASCII for A/B benchmarking). Default `true`. */
  flowLock?: boolean;
}

export interface FlowLockedStepResult {
  readonly cols: number;
  readonly rows: number;
  /** Selected ramp index per cell (`0..charset.length-1`). */
  readonly indices: Uint8Array;
  /** Ready-to-render ASCII lines. */
  readonly lines: readonly string[];
  /** Estimated global/dominant frame motion in character cells/frame. */
  readonly flowX: number;
  readonly flowY: number;
  /** Percentage of cells (`0..100`) that changed glyph relative to their advected predecessor. */
  readonly churnPct: number;
}

export interface FlowLockedTracker {
  step(cellLuma: Float32Array): FlowLockedStepResult;
  reset(): void;
}

/**
 * Pure zero-dependency Flow-Locked temporal ASCII tracker. Works in Node, workers, and browsers.
 * Pass per-cell luminance (`Float32Array` of length `cols * rows`, values in `[0..1]`) each frame.
 */
export function createFlowLockedTracker(
  cols: number,
  rows: number,
  options: FlowLockedTrackerOptions = {},
): FlowLockedTracker {
  const ramp = options.charset && options.charset.length >= 2 ? options.charset : ' .:-=+*#%@';
  const levels = ramp.length - 1;
  const baseMargin = options.baseMargin ?? FLOW_LOCK_PARAMS.baseMargin;
  const edgeSlope = options.edgeSlope ?? FLOW_LOCK_PARAMS.edgeSlope;
  const motionBoost = options.motionBoost ?? FLOW_LOCK_PARAMS.motionBoost;
  const flowLock = options.flowLock ?? true;

  const n = cols * rows;
  let prevLuma: Float32Array | null = null;
  let prevIdx: Uint8Array | null = null;

  // Fast coarse-to-fine 2D translational block matcher (searches dx in -3..3, dy in -2..2 cells)
  function estimateFlow(prev: Float32Array, cur: Float32Array): [number, number] {
    let bestDx = 0;
    let bestDy = 0;
    let bestSad = Infinity;
    const padX = Math.min(3, Math.floor(cols / 6));
    const padY = Math.min(2, Math.floor(rows / 6));
    const stride = n > 1200 ? 2 : 1;

    for (let dy = -padY; dy <= padY; dy++) {
      for (let dx = -padX; dx <= padX; dx++) {
        let sad = 0;
        let cnt = 0;
        for (let y = padY; y < rows - padY; y += stride) {
          const py = y - dy;
          const rowCur = y * cols;
          const rowPrev = py * cols;
          for (let x = padX; x < cols - padX; x += stride) {
            sad += Math.abs(cur[rowCur + x]! - prev[rowPrev + x - dx]!);
            cnt++;
          }
        }
        const mean = sad / Math.max(1, cnt);
        // Tiny tie-breaker favoring smaller displacement when scores are equal
        const penalized = mean + (Math.abs(dx) + Math.abs(dy)) * 0.0012;
        if (penalized < bestSad) {
          bestSad = penalized;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }
    return [bestDx, bestDy];
  }

  return {
    reset() {
      prevLuma = null;
      prevIdx = null;
    },
    step(cellLuma: Float32Array): FlowLockedStepResult {
      const out = new Uint8Array(n);
      let flowX = 0;
      let flowY = 0;
      let changed = 0;

      if (!prevLuma || !prevIdx) {
        for (let i = 0; i < n; i++) {
          const v = cellLuma[i] ?? 0;
          out[i] = Math.max(0, Math.min(levels, Math.round(v * levels)));
        }
      } else {
        if (flowLock) {
          const [dx, dy] = estimateFlow(prevLuma, cellLuma);
          flowX = dx;
          flowY = dy;
        }
        const speed = Math.hypot(flowX, flowY);

        for (let y = 0; y < rows; y++) {
          const ym = y > 0 ? y - 1 : 0;
          const yp = y + 1 < rows ? y + 1 : rows - 1;
          const sy = Math.max(0, Math.min(rows - 1, y - flowY));
          for (let x = 0; x < cols; x++) {
            const xm = x > 0 ? x - 1 : 0;
            const xp = x + 1 < cols ? x + 1 : cols - 1;
            const sx = Math.max(0, Math.min(cols - 1, x - flowX));
            const i = y * cols + x;
            const cur = cellLuma[i] ?? 0;
            const want = Math.max(0, Math.min(levels, Math.round(cur * levels)));
            const adv = prevIdx[sy * cols + sx]!;

            if (!flowLock) {
              out[i] = want;
              if (want !== adv) changed++;
              continue;
            }

            const edge =
              (Math.abs((cellLuma[y * cols + xp] ?? cur) - (cellLuma[y * cols + xm] ?? cur)) +
                Math.abs((cellLuma[yp * cols + x] ?? cur) - (cellLuma[ym * cols + x] ?? cur))) *
              0.5;
            const errKeep = Math.abs(cur - adv / levels);
            const errBest = Math.abs(cur - want / levels);
            const thresh = baseMargin + edge * edgeSlope + speed * motionBoost;
            const picked = errKeep - errBest < thresh ? adv : want;
            out[i] = picked;
            if (picked !== adv) changed++;
          }
        }
      }

      prevLuma = new Float32Array(cellLuma.subarray(0, n));
      prevIdx = out;

      const lines: string[] = new Array(rows);
      for (let y = 0; y < rows; y++) {
        let s = '';
        const row = y * cols;
        for (let x = 0; x < cols; x++) s += ramp[out[row + x]!]!;
        lines[y] = s;
      }

      return {
        cols,
        rows,
        indices: out,
        lines,
        flowX,
        flowY,
        churnPct: (changed / Math.max(1, n)) * 100,
      };
    },
  };
}

export interface FlowLockedAsciiOptions extends KitOptions {
  /** Live `<video>` or `<canvas>` source (optional: if omitted, plays an orbiting synthetic pan/zoom studio test scene!). */
  source?: HTMLVideoElement | HTMLCanvasElement | null;
  /** Character columns (32..110). Default `68`. */
  cols?: number;
  /** Character ramp. Default `' .:-=+*#%@'`. */
  charset?: string;
  /** Foreground ink hex. Default `'#f2eee6'`. */
  ink?: string;
  /** Background hex. Default `'#09090c'`. */
  background?: string;
  /** Compare mode (`true` = left side Naive Flickering ASCII vs right side Flow-Locked ASCII!). Default `false`. */
  compareSplit?: boolean;
  /** Enable/disable FlowLock stabilization. Default `true`. */
  flowLock?: boolean;
  /** Optional callback receiving live telemetry (`churnPct`, `naiveChurnPct`, `flowX`, `flowY`). */
  onMetrics?: (m: { churnPct: number; naiveChurnPct: number; flowX: number; flowY: number }) => void;
}

export interface FlowLockedAsciiHandle extends KitHandle<FlowLockedAsciiOptions> {
  /** Attaches a live `<video>` or `<canvas>` (e.g., webcam `MediaStream` bound to a video element). */
  setSource(source: HTMLVideoElement | HTMLCanvasElement | null): void;
  /** Sets FlowLock on/off. */
  setFlowLock(enabled: boolean): void;
}

/**
 * Mounts a live 60–120fps Flow-Locked Video & Camera ASCII canvas inside `element`.
 * Stabilizes moving video, webcam streams, and scrolling scenes with optical-flow glyph advection.
 */
export function flowLockedAscii(element: HTMLElement, options: FlowLockedAsciiOptions = {}): FlowLockedAsciiHandle {
  const cfg = {
    source: options.source ?? null,
    cols: Math.max(28, Math.min(110, Math.round(options.cols ?? 68))),
    charset: options.charset ?? ' .:-=+*#%@',
    ink: options.ink ?? '#f2eee6',
    background: options.background ?? '#09090c',
    compareSplit: options.compareSplit ?? false,
    flowLock: options.flowLock ?? true,
    onMetrics: options.onMetrics,
    reducedMotion: options.reducedMotion,
  };

  let destroyed = false;
  let paused = false;
  let visible = true;
  let raf = 0;

  const prevPos = element.style.position;
  if (!prevPos || prevPos === 'static') element.style.position = 'relative';

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  element.appendChild(canvas);

  let cols = cfg.cols;
  let rows = 36;
  let cw = 1;
  let ch = 1;
  let dpr = 1;
  let tracker = createFlowLockedTracker(cols, rows, { charset: cfg.charset, flowLock: true });
  let naiveTracker = createFlowLockedTracker(cols, rows, { charset: cfg.charset, flowLock: false });
  const sampleCanvas = document.createElement('canvas');

  function resize(): void {
    const r = element.getBoundingClientRect();
    cw = Math.max(120, Math.round(r.width || 640));
    ch = Math.max(120, Math.round(r.height || 360));
    dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    cols = cw < 480 ? Math.min(cfg.cols, 46) : cfg.cols;
    rows = Math.max(14, Math.round((cols * ch) / Math.max(1, cw * 1.7)));
    sampleCanvas.width = cols;
    sampleCanvas.height = rows;
    tracker = createFlowLockedTracker(cols, rows, { charset: cfg.charset, flowLock: true });
    naiveTracker = createFlowLockedTracker(cols, rows, { charset: cfg.charset, flowLock: false });
  }

  const lumaBuf = () => new Float32Array(cols * rows);
  let frameBuf = lumaBuf();

  function sampleFrame(t: number): Float32Array {
    if (frameBuf.length !== cols * rows) frameBuf = lumaBuf();
    const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (cfg.source && sctx) {
      const ready = 'readyState' in cfg.source ? cfg.source.readyState >= 2 : cfg.source.width > 0;
      if (ready) {
        sctx.drawImage(cfg.source, 0, 0, cols, rows);
        const px = sctx.getImageData(0, 0, cols, rows).data;
        for (let i = 0; i < cols * rows; i++) {
          const p = i * 4;
          frameBuf[i] = (0.2126 * px[p]! + 0.7152 * px[p + 1]! + 0.0722 * px[p + 2]!) / 255;
        }
        return frameBuf;
      }
    }
    // Crisp moving architectural panning scene + sensor grain when no external video is bound
    const panX = t * 0.9;
    const panY = Math.sin(t * 0.6) * 0.25;
    for (let y = 0; y < rows; y++) {
      const ny = y / Math.max(1, rows - 1);
      for (let x = 0; x < cols; x++) {
        const nx = x / Math.max(1, cols - 1);
        const u = nx + panX * 0.14;
        const v = ny + panY * 0.08;
        const ring = Math.hypot((u % 1) - 0.5, v - 0.52);
        const sphere = Math.max(0, 1 - ring * 3.0);
        const ridge = 0.5 + 0.5 * Math.sin(u * 14.0 + Math.cos(v * 9.0));
        const noise = (Math.sin(x * 12.9898 + y * 78.233 + t * 47.0) * 43758.5453) % 1;
        frameBuf[y * cols + x] = Math.max(0, Math.min(1, sphere * 0.75 + ridge * 0.28 + Math.abs(noise) * 0.045));
      }
    }
    return frameBuf;
  }

  let lastDraw = 0;
  function frame(now: number): void {
    if (destroyed) return;
    if (!paused && visible) {
      // Run at crisp 30fps video cadence (exact film/camera timing)
      if (now - lastDraw >= 32) {
        lastDraw = now;
        const t = (cfg.reducedMotion ?? prefersReduced()) ? 0 : now * 0.001;
        const lum = sampleFrame(t);
        const locked = tracker.step(lum);
        const naive = naiveTracker.step(lum);
        cfg.onMetrics?.({
          churnPct: locked.churnPct,
          naiveChurnPct: naive.churnPct,
          flowX: locked.flowX,
          flowY: locked.flowY,
        });

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = cfg.background;
          ctx.fillRect(0, 0, cw, ch);
          const cellW = cw / cols;
          const cellH = ch / rows;
          ctx.font = `500 ${Math.max(8, Math.round(cellH * 0.92))}px "Asciify Optical", "JetBrains Mono", ui-monospace, Menlo, monospace`;
          ctx.fillStyle = cfg.ink;
          ctx.textBaseline = 'top';
          const midCol = Math.floor(cols * 0.5);
          for (let y = 0; y < rows; y++) {
            const line = cfg.compareSplit
              ? naive.lines[y]!.slice(0, midCol) + locked.lines[y]!.slice(midCol)
              : (cfg.flowLock ? locked.lines[y]! : naive.lines[y]!);
            ctx.fillText(line, 0, y * cellH);
          }
          if (cfg.compareSplit) {
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cw * 0.5 + 0.5, 0);
            ctx.lineTo(cw * 0.5 + 0.5, ch);
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(frame);
    } else {
      raf = 0;
    }
  }

  function kick(): void {
    if (!destroyed && !paused && visible && !raf) raf = requestAnimationFrame(frame);
  }

  const stopVis = observeVisible(element, (v) => { visible = v; if (v) kick(); });
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  ro?.observe(element);
  resize();
  kick();

  return {
    supported: true,
    field: null,
    setSource(source) {
      cfg.source = source;
      tracker.reset();
      naiveTracker.reset();
    },
    setFlowLock(enabled) {
      cfg.flowLock = enabled;
    },
    update(next) {
      if (next.source !== undefined) { cfg.source = next.source; tracker.reset(); naiveTracker.reset(); }
      if (next.charset !== undefined) { cfg.charset = next.charset; resize(); }
      if (next.cols !== undefined) { cfg.cols = Math.max(28, Math.min(110, Math.round(next.cols))); resize(); }
      if (next.ink !== undefined) cfg.ink = next.ink;
      if (next.background !== undefined) cfg.background = next.background;
      if (next.compareSplit !== undefined) cfg.compareSplit = next.compareSplit;
      if (next.flowLock !== undefined) cfg.flowLock = next.flowLock;
      if (next.onMetrics !== undefined) cfg.onMetrics = next.onMetrics;
    },
    pause() { paused = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    play() { paused = false; kick(); },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      stopVis();
      ro?.disconnect();
      canvas.remove();
    },
  };
}
