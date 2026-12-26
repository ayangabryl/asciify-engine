import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountCellProgram } from './program';

describe('mountCellProgram upgrades', () => {
  let frames: Map<number, FrameRequestCallback>;
  let resizeCb: ResizeObserverCallback | null;
  let intersectionCb: IntersectionObserverCallback | null;
  let mutationCb: MutationCallback | null;
  let fillRects: { fillStyle: string; w: number; h: number }[];
  let fillTexts: { text: string; fillStyle: string }[];
  let themeAttr: string;
  let schemeLight: boolean;
  let disconnectCounts: { resize: number; intersection: number; mutation: number };

  const makeCanvas = (width = 320, height = 160) => {
    let rect = { left: 0, top: 0, width, height };
    const ctxState: Record<string | symbol, unknown> = {
      fillStyle: '#000',
      font: '',
      textBaseline: 'middle',
      textAlign: 'center',
    };
    const ctx = new Proxy(ctxState, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === 'fillRect') return (_x: number, _y: number, w: number, h: number) => fillRects.push({ fillStyle: String(target.fillStyle), w, h });
        if (key === 'fillText') return (text: string) => fillTexts.push({ text, fillStyle: String(target.fillStyle) });
        return () => {};
      },
      set(target, key, value) {
        target[key] = value;
        return true;
      },
    });
    const listeners = new Map<string, Set<unknown>>();
    return {
      width,
      height,
      clientWidth: width,
      clientHeight: height,
      parentElement: null,
      setRect(w: number, h: number) {
        rect = { left: 0, top: 0, width: w, height: h };
        this.clientWidth = w;
        this.clientHeight = h;
      },
      getBoundingClientRect: () => rect,
      getContext: (type: string) => (type === '2d' ? ctx : null),
      addEventListener: (t: string, fn: unknown) => {
        if (!listeners.has(t)) listeners.set(t, new Set());
        listeners.get(t)!.add(fn);
      },
      removeEventListener: (t: string, fn: unknown) => listeners.get(t)?.delete(fn),
      listeners,
    };
  };

  beforeEach(() => {
    frames = new Map();
    resizeCb = null;
    intersectionCb = null;
    mutationCb = null;
    fillRects = [];
    fillTexts = [];
    themeAttr = '';
    schemeLight = false;
    disconnectCounts = { resize: 0, intersection: 0, mutation: 0 };

    let nextId = 0;
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      frames.set(++nextId, fn);
      return nextId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      frames.delete(id);
    });
    vi.stubGlobal('devicePixelRatio', 1);
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('light') ? schemeLight : q.includes('dark') ? !schemeLight : false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('getComputedStyle', () => ({ backgroundColor: 'rgba(0, 0, 0, 0)', color: '' }));
    vi.stubGlobal('document', {
      hidden: false,
      documentElement: {
        getAttribute: (name: string) => (name === 'data-theme' ? themeAttr : null),
        classList: { contains: () => false },
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: ResizeObserverCallback) { resizeCb = cb; }
      observe() {}
      disconnect() { disconnectCounts.resize++; }
    });
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: IntersectionObserverCallback) { intersectionCb = cb; }
      observe() {}
      disconnect() { disconnectCounts.intersection++; }
    });
    vi.stubGlobal('MutationObserver', class {
      constructor(cb: MutationCallback) { mutationCb = cb; }
      observe() {}
      disconnect() { disconnectCounts.mutation++; }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('supports ResizeObserver repaint, IntersectionObserver off-screen pause/resume, seek/renderFrame, and theme-aware defaults', () => {
    themeAttr = 'light';
    const canvas = makeCanvas(240, 120);
    const seenTimes: number[] = [];
    const handle = mountCellProgram(
      canvas as unknown as HTMLCanvasElement,
      (_coord, ctx) => {
        if (seenTimes.at(-1) !== ctx.time) seenTimes.push(ctx.time);
        return '#';
      },
      { fps: 30, cellSize: 12 },
    );

    // Theme-aware light defaults picked automatically
    expect(fillRects[0]?.fillStyle).toBe('#f6f5f1');
    expect(fillTexts[0]?.fillStyle).toBe('#1d1d1b');
    expect(frames.size).toBe(1);

    // Theme flips to dark -> live re-paint picks dark defaults
    themeAttr = 'dark';
    fillRects = [];
    fillTexts = [];
    mutationCb?.([], {} as MutationObserver);
    expect(fillRects[0]?.fillStyle).toBe('#0c0d10');
    expect(fillTexts[0]?.fillStyle).toBe('#e8e6df');

    // ResizeObserver updates backing dimensions & grid size immediately
    canvas.setRect(480, 240);
    resizeCb?.([], {} as ResizeObserver);
    expect(canvas.width).toBe(480);
    expect(canvas.height).toBe(240);

    // IntersectionObserver pauses rAF when scrolled off-screen and resumes on re-entry
    intersectionCb?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(frames.size).toBe(0);
    intersectionCb?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(frames.size).toBe(1);

    // seek(seconds) pauses rAF and renders exact deterministic time & frame synchronously
    const f1 = handle.seek(2.5);
    expect(handle.paused).toBe(true);
    expect(frames.size).toBe(0);
    expect(seenTimes.at(-1)).toBeCloseTo(2.5, 6);
    expect(f1.cols).toBeGreaterThan(20);

    // renderFrame(seconds) jumps & paints deterministically; renderFrame() repaints current time
    const f2 = handle.renderFrame(4.0);
    expect(seenTimes.at(-1)).toBeCloseTo(4.0, 6);
    expect(f2.rows).toBeGreaterThan(8);

    // Cleanup disconnects all observers and removes all canvas listeners
    handle.destroy();
    expect(disconnectCounts).toEqual({ resize: 1, intersection: 1, mutation: 1 });
    for (const set of canvas.listeners.values()) expect(set.size).toBe(0);
  });
});
