import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKGROUND_IDS, loadBackground, mountBackground, parseBackgroundConfig } from './background-config';
import { backgroundConfigFromAttributes } from './background-element';
import { defineBackground } from './backgrounds/define';
import type { BackgroundContext, BackgroundPreset, BackgroundSettings } from './background';

describe('parseBackgroundConfig', () => {
  it('passes a clean config through unchanged', () => {
    const config = {
      preset: 'halo', palette: { light: '#5b4bd1', dark: '#8f80ff' }, accent: '--brand', speed: 0.8, cellSize: 12, charset: ' .:acme', font: '"IBM Plex Mono", monospace',
      fontWeight: 500, cursor: 'lantern', tap: 'ring', mark: 'glyph', opacity: 0.8, dither: 0.2, text: 'ACME', clear: 'h1', clearShape: 'text', clearPadding: 4,
      clearSoftness: 24, clearStrength: 0.9, poster: '/hero.webp', lazy: false, reducedMotion: true, look: { mark: 'stipple', lantern: { radius: 0.3 } },
    };
    expect(parseBackgroundConfig(config)).toEqual({ config, issues: [] });
    expect(parseBackgroundConfig(JSON.stringify(config))).toEqual({ config, issues: [] });
  });

  it('never throws, and has no config without a preset', () => {
    for (const input of [undefined, null, 4, 'not json', '[]', [], {}, { preset: '' }, { preset: 7 }, new Date()]) {
      const parsed = parseBackgroundConfig(input);
      expect(parsed.config).toBeNull();
      expect(parsed.issues).toHaveLength(1);
    }
  });

  it('drops what is wrong and says so', () => {
    const { config, issues } = parseBackgroundConfig({
      preset: ' drift ', speed: 'fast', cellSize: 400, opacity: '0.5', cursor: 'wiggle', mark: 'square', palette: 12, clear: 5, lazy: 'yes', colour: 'red',
      charset: 'x'.repeat(401), look: { hover: 'trail', onError: () => {}, source: { nested: [1, () => 2] } },
    });
    expect(config).toEqual({ preset: 'drift', cellSize: 96, opacity: 0.5, look: { hover: 'trail' } });
    expect(issues.join('\n')).toMatch(/`speed` must be a number/);
    expect(issues.join('\n')).toMatch(/`cellSize` was 400; it was brought into 3–96/);
    expect(issues.join('\n')).toMatch(/`colour` is not a background option/);
    expect(issues.join('\n')).toMatch(/`look.onError` is not plain JSON/);
    expect(issues.join('\n')).toMatch(/`look.source` is not plain JSON/);
    const sneaky = parseBackgroundConfig('{"preset":"drift","look":{"__proto__":{"polluted":true},"hover":"trail","deep":{"constructor":1}}}');
    expect(sneaky.config).toEqual({ preset: 'drift', look: { hover: 'trail' } });
    expect(sneaky.issues).toHaveLength(2);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('keeps a charset as written, spaces and all', () => {
    expect(parseBackgroundConfig({ preset: 'drift', charset: '  .:' }).config?.charset).toBe('  .:');
    expect(parseBackgroundConfig({ preset: 'drift', clear: false, palette: { dark: '#fff', light: 3 } }).config).toEqual({ preset: 'drift', clear: false, palette: { dark: '#fff' } });
  });
});

describe('the built-in presets', () => {
  it('load by id, each with its own id, name and description', async () => {
    expect(BACKGROUND_IDS).toEqual(['swell', 'drift', 'halo', 'caustics', 'contour', 'ripple', 'mesh', 'interference', 'constellation', 'cascade', 'wordField', 'fluid', 'estuary', 'capillary', 'shockwave', 'topographic', 'ribbon', 'zine', 'shaderRibbon', 'shaderTopo', 'shaderZine', 'shaderGrain', 'shaderArcs', 'shaderThermal', 'shaderPrism']);
    const presets = await Promise.all(BACKGROUND_IDS.map(loadBackground));
    for (const [i, preset] of presets.entries()) {
      expect(typeof preset.mount).toBe('function');
      expect(preset.name).toBeTruthy();
      expect(preset.description).toBeTruthy();
      if (BACKGROUND_IDS[i] !== 'wordField') expect(preset.id).toBe(BACKGROUND_IDS[i]);
    }
    expect(await loadBackground('field')).toBe(presets[BACKGROUND_IDS.indexOf('wordField')]);
    await expect(loadBackground('toString')).rejects.toThrow(/No background preset is called "toString"/);
  });
});

describe('backgroundConfigFromAttributes', () => {
  const element = (attributes: Record<string, string>) => ({ getAttribute: (name: string) => attributes[name] ?? null }) as unknown as Element;
  it('reads kebab-case attributes over a JSON config', () => {
    expect(backgroundConfigFromAttributes(element({
      config: '{"preset":"swell","speed":2,"mark":"dot"}', preset: 'halo', 'cell-size': '12', charset: '01', cursor: 'false', lazy: '', 'reduced-motion': 'false',
      clear: 'h1', 'clear-shape': 'text', 'palette-dark': '#fff', palette: '#111', look: '{"mark":"stipple"}',
    }))).toEqual({
      preset: 'halo', speed: 2, mark: 'dot', cellSize: '12', charset: '01', cursor: false, lazy: true, reducedMotion: false, clear: 'h1', clearShape: 'text',
      palette: { light: '#111', dark: '#fff' }, look: { mark: 'stipple' },
    });
    expect(parseBackgroundConfig(backgroundConfigFromAttributes(element({ preset: 'halo', 'cell-size': '12', charset: '01', cursor: 'trail', clear: 'false' }))))
      .toEqual({ config: { preset: 'halo', cellSize: 12, charset: '01', cursor: 'trail', clear: false }, issues: [] });
  });
});

/* A preset that records what it was mounted with, and an element with just the styles `background()` touches. */
const fakePreset = (id: string) => {
  const runs: { context: BackgroundContext; refreshed: number; destroyed: boolean; paused: boolean }[] = [];
  const preset: BackgroundPreset = {
    id, name: id, description: id, cellSize: 11, speed: 1, cursor: true,
    mount(context) {
      const run = { context, refreshed: 0, destroyed: false, paused: false };
      runs.push(run);
      return {
        field: null, canvas: { style: {}, offsetWidth: 0 } as unknown as HTMLCanvasElement,
        refresh() { run.refreshed++; }, play() { run.paused = false; }, pause() { run.paused = true; }, destroy() { run.destroyed = true; },
      };
    },
  };
  return { preset, runs, settings: (): BackgroundSettings => runs.at(-1)!.context.settings() };
};
const host = () => {
  const props = new Map<string, string>();
  const found = { tagName: 'H1' };
  const el = {
    style: { getPropertyValue: (name: string) => props.get(name) ?? '', setProperty: (name: string, value: string) => { props.set(name, value); }, removeProperty: (name: string) => { props.delete(name); } },
    querySelector: (selector: string) => { if (selector === '!!') throw new Error('bad selector'); return selector === 'h1' ? found : null; },
  };
  return { el: el as unknown as HTMLElement, found };
};

describe('mountBackground', () => {
  beforeEach(() => { vi.stubGlobal('document', { querySelector: () => null }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('mounts your own preset from a config and maps the options', async () => {
    const mine = fakePreset('mine'), { el, found } = host();
    const mounted = mountBackground(el, { preset: 'mine', speed: 2, cellSize: 14, charset: 'blocks', font: 'Plex', fontWeight: 600, clear: 'h1', palette: { dark: '#fff' }, look: { mark: 'stipple' } }, { presets: { mine: mine.preset } });
    expect(mounted.handle).toBeNull();
    expect(await mounted.ready).toBe(true);
    const s = mine.settings();
    expect(s).toMatchObject({ speed: 2, cellSize: 14, clear: found, look: { mark: 'stipple', font: 'Plex', fontWeight: 600 } });
    expect(mine.runs[0].context.ink(true)).toBe('#fff');
    expect(mine.runs[0].context.ink(false)).toBeUndefined();
    expect(mounted.handle?.preset).toBe(mine.preset);
    expect(mounted.config).toEqual({ preset: 'mine', speed: 2, cellSize: 14, charset: 'blocks', font: 'Plex', fontWeight: 600, clear: 'h1', palette: { dark: '#fff' }, look: { mark: 'stipple' } });
    expect(mounted.issues).toEqual([]);
  });

  it('set() replaces the whole config: keys left out return to the defaults', async () => {
    const mine = fakePreset('mine'), { el } = host();
    const mounted = mountBackground(el, { preset: 'mine', speed: 3, look: { mark: 'stipple', contrast: 2 }, font: 'Plex' }, { presets: { mine: mine.preset } });
    await mounted.ready;
    expect(await mounted.set('{"preset":"mine","cellSize":20,"look":{"contrast":1.5}}')).toBe(true);
    expect(mine.runs).toHaveLength(1);
    expect(mine.runs[0].refreshed).toBe(1);
    const s = mine.settings();
    expect(s.speed).toBe(1);
    expect(s.cellSize).toBe(20);
    expect(s.look).toEqual({ contrast: 1.5 });
  });

  it('swaps presets, loading a function source once it is named', async () => {
    const a = fakePreset('a'), b = fakePreset('b'), { el } = host();
    const load = vi.fn(async () => b.preset);
    const mounted = mountBackground(el, { preset: 'a' }, { presets: { a: a.preset, b: load } });
    await mounted.ready;
    expect(load).not.toHaveBeenCalled();
    expect(await mounted.set({ preset: 'b', reducedMotion: true })).toBe(true);
    expect(load).toHaveBeenCalledOnce();
    expect(mounted.handle?.preset).toBe(b.preset);
    expect(a.runs[0].destroyed).toBe(true);
    mounted.destroy();
    expect(b.runs[0].destroyed).toBe(true);
    expect(mounted.handle).toBeNull();
    expect(await mounted.set({ preset: 'a' })).toBe(false);
  });

  it('reports problems and leaves the element alone', async () => {
    const mine = fakePreset('mine'), { el } = host(), onIssues = vi.fn();
    const mounted = mountBackground(el, { preset: 'nope' }, { presets: { mine: mine.preset }, onIssues });
    expect(await mounted.ready).toBe(false);
    expect(mounted.handle).toBeNull();
    expect(mounted.issues[0]).toMatch(/No background preset is called "nope"/);
    expect(onIssues).toHaveBeenCalledOnce();
    expect(await mounted.set({ preset: 'mine', clear: '.missing', speed: 9 })).toBe(true);
    expect(mounted.issues).toEqual(['`speed` was 9; it was brought into 0–5.', '`clear` matched nothing for ".missing"; the preset\'s own quiet zone is used.']);
    expect(mine.settings().clear).toBe(false);
    expect(await mounted.set({ preset: 'mine', clear: '!!' })).toBe(true);
    expect(await mounted.set('nope')).toBe(true);
    expect(mounted.config).toEqual({ preset: 'mine', clear: '!!' });
  });

  it('only the latest config lands when several are set at once', async () => {
    const a = fakePreset('a'), b = fakePreset('b'), { el } = host();
    const mounted = mountBackground(el, { preset: 'a' }, { presets: { a: async () => { await new Promise(r => setTimeout(r, 20)); return a.preset; }, b: b.preset } });
    const first = mounted.ready;
    const second = mounted.set({ preset: 'b' });
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    await new Promise(r => setTimeout(r, 30));
    expect(a.runs).toHaveLength(0);
    expect(mounted.handle?.preset).toBe(b.preset);
  });

  it('keeps pause across loading, and does nothing without a DOM', async () => {
    const mine = fakePreset('mine'), { el } = host();
    const mounted = mountBackground(el, { preset: 'mine' }, { presets: { mine: mine.preset } });
    mounted.pause();
    await mounted.ready;
    expect(mine.runs[0].paused).toBe(true);
    vi.unstubAllGlobals();
    const server = mountBackground(el, { preset: 'mine' }, { presets: { mine: mine.preset } });
    expect(await server.ready).toBe(false);
    expect(mine.runs).toHaveLength(1);
  });
});

describe('defineBackground with a simulation', () => {
  it('makes an interactive preset from your own simulation', () => {
    const preset = defineBackground({ id: 'sparks', simulation: () => ({ resize() {}, step: () => false, render() {} }) });
    expect(preset).toMatchObject({ id: 'sparks', name: 'sparks', cellSize: 10, speed: 1, cursor: true });
    expect(typeof preset.mount).toBe('function');
    expect(() => defineBackground({ id: 'bad', simulation: {} as never })).toThrow(/simulation/);
  });
  it('takes texture in a config', () => {
    expect(parseBackgroundConfig({ preset: 'halo', texture: 'letters', tap: 'ring' })).toEqual({ config: { preset: 'halo', texture: 'letters', tap: 'ring' }, issues: [] });
    expect(parseBackgroundConfig({ preset: 'halo', texture: 'wool' }).issues).toEqual(['`texture` must be one of ramp, letters; it was ignored.']);
    expect(parseBackgroundConfig({ preset: 'halo', tap: false }).config).toEqual({ preset: 'halo', tap: false });
    expect(parseBackgroundConfig({ preset: 'halo', cursor: 'gravity' }).config).toEqual({ preset: 'halo', cursor: 'gravity' });
    expect(parseBackgroundConfig({ preset: 'halo', cursor: 'wobble' }).issues[0]).toMatch(/`cursor` must be true, false or one of trail, fluid, lantern, gravity, ripple, scatter/);
    expect(parseBackgroundConfig({ preset: 'halo', tap: 'wave' }).issues).toEqual(['`tap` must be false or one of ring, surface, depth, none, liquid-glass, gold-bloom, ink-drop, silk-sweep, glyph-decode; it was ignored.']);
    // The field's shader hovers and taps by name, so a JSON config or the element can ask for them.
    expect(parseBackgroundConfig({ preset: 'halo', cursor: 'gold-burnish', tap: 'gold-bloom' })).toEqual({ config: { preset: 'halo', cursor: 'gold-burnish', tap: 'gold-bloom' }, issues: [] });
  });
});

describe('defineBackground', () => {
  it('makes a preset with defaults, and asks for an id and a charset', () => {
    const preset = defineBackground({ id: 'brandWave', scene: 'swell', charset: ' .:acme', cellSize: 12 });
    expect(preset).toMatchObject({ id: 'brandWave', name: 'brandWave', cellSize: 12, speed: 1, cursor: true });
    expect(typeof preset.mount).toBe('function');
    expect(() => defineBackground({ id: '', charset: ' .' })).toThrow(TypeError);
    expect(() => defineBackground({ id: 'x' } as never)).toThrow(TypeError);
  });
});
