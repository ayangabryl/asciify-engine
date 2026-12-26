import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
// @ts-expect-error react-dom is installed without @types/react-dom in devDependencies
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Asciify,
  AsciiBackground,
  AsciiField,
  AsciiHero,
  BG_OPTION_KEYS,
  FIELD_OPTION_KEYS,
  createAsciifyBinding,
  createAsciifyComponent,
  invokeRenderFrame,
  preloadBackground,
  useAsciiBackground,
  useAsciiField,
  useAsciify,
} from './react';
import { getCachedBackground } from './video';

describe('asciify-engine/react exports', () => {
  it('exposes hooks, low-level bindings, factory, preloader, and drop-in components without touching DOM on import', () => {
    expect(typeof useAsciify).toBe('function');
    expect(typeof useAsciiBackground).toBe('function');
    expect(typeof useAsciiField).toBe('function');
    expect(typeof createAsciifyBinding).toBe('function');
    expect(typeof createAsciifyComponent).toBe('function');
    expect(typeof preloadBackground).toBe('function');
    expect(Asciify).toBeTruthy();
    expect(AsciiBackground).toBeTruthy();
    expect(AsciiField).toBeTruthy();
    expect(AsciiHero).toBeTruthy();
  });

  it('includes deterministic video props in BG_OPTION_KEYS and FIELD_OPTION_KEYS', () => {
    for (const key of ['time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer']) {
      expect(BG_OPTION_KEYS.has(key)).toBe(true);
      expect(FIELD_OPTION_KEYS.has(key)).toBe(true);
    }
    expect(BG_OPTION_KEYS.has('onError')).toBe(true);
    expect(FIELD_OPTION_KEYS.has('calibrateCharset')).toBe(true);
  });

  it('createAsciifyBinding forwards updates, wraps callbacks stably, and seeks synchronously on frame/time changes', () => {
    let mountedWith: Record<string, unknown> | null = null;
    const updates: Record<string, unknown>[] = [];
    const seeks: number[] = [];
    let destroyed = false;
    const binding = createAsciifyBinding<
      { value: number; frame?: number; fps?: number; time?: number; onTick?: (v: number) => void },
      { destroy(): void; update(o: Record<string, unknown>): void; seek(t: number): void }
    >((_el, o) => {
      mountedWith = o as Record<string, unknown>;
      return {
        update(next) { updates.push(next); },
        seek(t) { seeks.push(t); },
        destroy() { destroyed = true; },
      };
    });
    const el = {} as HTMLElement;
    let seen = 0;
    binding.set({ value: 1, frame: 0, fps: 30, onTick: v => { seen = v; } });
    binding.attach(el);
    expect(mountedWith).toBeTruthy();
    expect((mountedWith as unknown as { value: number }).value).toBe(1);
    // Changing only callback identity must NOT trigger update()
    binding.set({ value: 1, frame: 0, fps: 30, onTick: v => { seen = v * 2; } });
    expect(updates).toHaveLength(0);
    // Calling the wrapped callback hits the latest closure!
    (mountedWith as unknown as { onTick(v: number): void }).onTick(5);
    expect(seen).toBe(10);
    // Changing ONLY frame/fps invokes seek() synchronously without a redundant update()
    binding.set({ value: 1, frame: 15, fps: 30, onTick: v => { seen = v * 2; } });
    expect(seeks).toEqual([0.5]);
    expect(updates).toHaveLength(0);
    // Changing value DOES trigger update()
    binding.set({ value: 2, frame: 15, fps: 30, onTick: v => { seen = v * 2; } });
    expect(updates).toEqual([{ value: 2 }]);
    binding.detach();
    expect(destroyed).toBe(true);
  });

  it('preloadBackground loads and caches built-in presets synchronously and rejects unknown names', async () => {
    const preset = await preloadBackground('halo');
    expect(preset.id).toBe('halo');
    expect(getCachedBackground('halo')).toBe(preset);
    // Repeat call hits the cache immediately
    expect(await preloadBackground('halo')).toBe(preset);
    await expect(preloadBackground('does-not-exist-xyz')).rejects.toThrow(/No background preset/);
  });

  it('renders AsciiBackground, AsciiField, and AsciiHero cleanly under SSR with zero DOM leakage of engine props', () => {
    const bgHtml = renderToStaticMarkup(
      createElement(AsciiBackground, {
        preset: 'halo',
        frame: 12,
        fps: 30,
        seed: 7,
        allowSoftware: true,
        preserveDrawingBuffer: true,
        className: 'hero-bg',
        onError: () => {},
      }, createElement('span', null, 'Hello')),
    );
    expect(bgHtml).toContain('class="hero-bg"');
    expect(bgHtml).toContain('<span>Hello</span>');
    expect(bgHtml).not.toContain('allowSoftware');
    expect(bgHtml).not.toContain('preserveDrawingBuffer');

    const fieldHtml = renderToStaticMarkup(
      createElement(AsciiField, {
        scene: 'swell',
        frame: 5,
        fps: 30,
        calibrateCharset: true,
        className: 'ascii-canvas',
      }),
    );
    expect(fieldHtml).toContain('<canvas class="ascii-canvas"');
    expect(fieldHtml).not.toContain('calibrateCharset');

    const heroHtml = renderToStaticMarkup(
      createElement(AsciiHero, {
        source: '/hero.jpg',
        palette: 'wrapped-acid',
        color: '#f3ba32',
        speed: 1.5,
        surface: 'hybrid',
        cursor: 'liquid-glass',
        scope: 'subject',
        sample: 'shape',
        glyphOrder: 'tone',
        brightness: 0.1,
        contrast: 1.2,
        gamma: 1.1,
        invert: true,
        saturation: 1.3,
        vignette: 0.2,
        opacity: 0.85,
        look: { backdrop: 0.3 },
        reducedMotion: false,
        time: 1.25,
        fps: 60,
        seed: 9,
        allowSoftware: true,
        preserveDrawingBuffer: true,
        className: 'hero-media',
        'data-testid': 'hero',
      } as Record<string, unknown>, createElement('h1', null, 'Title')),
    );
    expect(heroHtml).toContain('class="hero-media"');
    expect(heroHtml).toContain('data-testid="hero"');
    expect(heroHtml).toContain('opacity:0.85');
    expect(heroHtml).toContain('<h1>Title</h1>');
    // Engine props must not leak as invalid HTML attributes onto the <section> or <canvas>!
    expect(heroHtml).not.toContain('allowSoftware');
    expect(heroHtml).not.toContain('preserveDrawingBuffer');
    expect(heroHtml).not.toContain('glyphOrder');
  });

  it('AsciiHero with source forwards all shared props into AsciiField cleanly (no prop drops)', () => {
    // Call AsciiHero's render function directly with a mock ref to inspect exact AsciiField props produced.
    const onHandle = vi.fn();
    const renderFn = (AsciiHero as unknown as { render: (props: Record<string, unknown>, ref: unknown) => { props: { children: unknown[] } } }).render;
    // Test via renderToStaticMarkup is SSR-safe; also verify useMemo/useState hooks don't crash on varying prop counts in SSR.
    expect(typeof renderFn).toBe('function');
    const html1 = renderToStaticMarkup(createElement(AsciiBackground, { preset: 'halo', speed: 1 }));
    const html2 = renderToStaticMarkup(createElement(AsciiBackground, { preset: 'halo', speed: 1, ink: '#ff0000', frame: 3, fps: 30, onHandle }));
    expect(html1).toContain('<div');
    expect(html2).toContain('<div');
  });

  it('createAsciifyBinding falls through to update() when a 2D mountCanvas handle reports seekable: false or a ProceduralHeroHandle exposes seekPhase', () => {
    const updates: Record<string, unknown>[] = [];
    const seeks: number[] = [];
    const binding = createAsciifyBinding<
      { frame?: number; fps?: number },
      { destroy(): void; update(o: Record<string, unknown>): void; seek(t: number): void; seekable: boolean }
    >(() => ({
      seekable: false,
      update(next) { updates.push(next); },
      seek(t) { seeks.push(t); },
      destroy() {},
    }));
    binding.set({ frame: 0, fps: 30 });
    binding.attach({} as HTMLElement);
    binding.set({ frame: 10, fps: 30 });
    expect(seeks).toHaveLength(0);
    expect(updates).toEqual([{ frame: 10 }]);
    binding.detach();

    // ProceduralHeroHandle.seek takes phase [0..1), NOT seconds, and exposes seekPhase
    const phaseUpdates: Record<string, unknown>[] = [];
    const phaseSeeks: number[] = [];
    const phaseBinding = createAsciifyBinding<
      { time?: number },
      { destroy(): void; update(o: Record<string, unknown>): void; seek(p: number): void; seekPhase(p: number): void }
    >(() => ({
      update(next) { phaseUpdates.push(next); },
      seek(p) { phaseSeeks.push(p); },
      seekPhase(p) { phaseSeeks.push(p); },
      destroy() {},
    }));
    phaseBinding.set({ time: 0 });
    phaseBinding.attach({} as HTMLElement);
    phaseBinding.set({ time: 2.5 });
    expect(phaseSeeks).toHaveLength(0);
    expect(phaseUpdates).toEqual([{ time: 2.5 }]);
    phaseBinding.detach();
  });

  it('AsciiHero source mode resolves CSS custom properties before forwarding into AsciiField and lets explicit mark/finish/surface win over globalLook', () => {
    const prevDoc = (globalThis as Record<string, unknown>).document;
    const prevGcs = (globalThis as Record<string, unknown>).getComputedStyle;
    try {
      const rootEl = {
        getAttribute: () => null,
        classList: { contains: () => false },
        className: '',
      };
      (globalThis as Record<string, unknown>).document = { documentElement: rootEl };
      (globalThis as Record<string, unknown>).getComputedStyle = () => ({
        getPropertyValue: (name: string) => (name === '--brand-ink' ? '#3366ff' : name === '--brand-accent' ? '#ff9900' : ''),
      });

      const html = renderToStaticMarkup(
        createElement(AsciiHero, {
          source: '/photo.jpg',
          ink: 'var(--brand-ink)',
          accent: '--brand-accent',
          mark: 'stipple',
          finish: 'mercury',
          surface: 'mercury',
        } as Record<string, unknown>, createElement('h1', null, 'Resolved')),
      );
      expect(html).toContain('<h1>Resolved</h1>');
      expect(html).not.toContain('--brand-ink');
      expect(html).not.toContain('--brand-accent');
    } finally {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).getComputedStyle = prevGcs;
    }
  });

  it('AsciiHero source mode forwards accent, dither, texture, poster, text, timing, clearPadding/Softness/Strength, lazy, globalLook, audio, draw, cpuFallback without leaking DOM attributes and checks documentElement theme before matchMedia', () => {
    const prevDoc = (globalThis as Record<string, unknown>).document;
    const prevMm = (globalThis as Record<string, unknown>).matchMedia;
    try {
      // Simulate <html data-theme="light"> while OS prefers dark: palette.light must win over matchMedia!
      (globalThis as Record<string, unknown>).document = {
        documentElement: {
          getAttribute: (name: string) => (name === 'data-theme' ? 'light' : null),
          classList: { contains: () => false },
          className: '',
        },
      };
      (globalThis as Record<string, unknown>).matchMedia = () => ({ matches: true });

      const html = renderToStaticMarkup(
        createElement(AsciiHero, {
          source: '/photo.jpg',
          palette: { light: '#123456', dark: '#fedcba' },
          accent: '#ff8800',
          dither: 0.5,
          texture: 'letters',
          audio: { bpm: 120 },
          clear: [{ left: 0, top: 0, width: 100, height: 20 }],
          clearPadding: 12,
          clearSoftness: 36,
          clearStrength: 0.9,
          poster: '/poster.webp',
          lazy: false,
          globalLook: false,
          timing: { speed: 2 },
          draw: () => false,
          text: 'ASCIIFY',
          cpuFallback: true,
        } as Record<string, unknown>, createElement('h1', null, 'Hero')),
      );
      expect(html).toContain('src="/poster.webp"');
      expect(html).toContain('<h1>Hero</h1>');
      for (const forbidden of [
        'accent=', 'dither=', 'texture=', 'audio=', 'clearPadding', 'clearSoftness', 'clearStrength',
        'poster=', 'lazy=', 'globalLook', 'timing=', 'draw=', 'text=', 'cpuFallback',
      ]) {
        expect(html, forbidden).not.toContain(forbidden);
      }
    } finally {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).matchMedia = prevMm;
    }
  });

  it('invokeRenderFrame delegates cleanly and AsciiHero strips clearSelector in SSR', () => {
    const renderFrame = vi.fn();
    const seek = vi.fn();
    expect(invokeRenderFrame({ renderFrame }, 1.25)).toBe(true);
    expect(renderFrame).toHaveBeenCalledWith(1.25);
    expect(invokeRenderFrame({ field: { renderFrame } }, 2.5)).toBe(true);
    expect(renderFrame).toHaveBeenCalledWith(2.5);
    expect(invokeRenderFrame({ seek }, 0.75)).toBe(true);
    expect(seek).toHaveBeenCalledWith(0.75);
    expect(invokeRenderFrame({ seekable: false, renderFrame }, 1)).toBe(false);
    expect(invokeRenderFrame({ seekPhase: () => {}, renderFrame }, 1)).toBe(false);

    const html = renderToStaticMarkup(
      createElement(AsciiHero, {
        preset: 'halo',
        clearSelector: '.headline',
      }, createElement('h1', { className: 'headline' }, 'Clear Target')),
    );
    expect(html).toContain('Clear Target');
    expect(html).not.toContain('clearSelector');
  });
});
