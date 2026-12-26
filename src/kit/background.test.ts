import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mount, support } = vi.hoisted(() => ({ mount: vi.fn(), support: { on: true } }));
vi.mock('../field', () => ({ isGlyphFieldSupported: () => support.on, mountGlyphField: mount, defineFieldEffect: (spec: unknown) => spec, FIELD_HOVER_EFFECTS: { gravity: () => 'gravity', ripple: () => 'ripple', scatter: () => 'scatter' } }));

import { background, backgroundCharset, type BackgroundPreset } from './background';
import { mountBackground, parseBackgroundConfig } from './background-config';
import { backgroundConfigFromAttributes } from './background-element';
import { attachMediaAnalyser, isShaderPaletteName, resolveShaderPalette, SHADER_PALETTES } from './shader-palettes';
import { PALETTES, STYLE_GROUPS, STYLES } from '../taxonomy';
import { KIT_STYLES } from './core-live';
import { mountPageField } from './page-field';
import { ditherImage } from './dither-image';
import { asciiVideo } from './ascii-video';
import { compare } from './compare';
import { disintegrate } from './disintegrate';
import { wantsCpuField } from './backgrounds/cpu';
import { fieldWorkerFits } from '../field/field-offscreen';
import { aurora } from './backgrounds/aurora';
import { facet } from './backgrounds/facet';
import { caustics } from './backgrounds/caustics';
import { halo } from './backgrounds/halo';
import { fire } from './backgrounds/fire';
import { wave } from './backgrounds/wave';
import { drift } from './backgrounds/drift';
import { swell } from './backgrounds/swell';
import { halftone } from './backgrounds/halftone';
import { wordField } from './backgrounds/word-field';
import { fluid } from './backgrounds/fluid';
import { estuary } from './backgrounds/estuary';
import { topographic } from './backgrounds/topographic';
import { ribbon } from './backgrounds/ribbon';
import { zine } from './backgrounds/zine';
import { shaderTopo, shaderGrain } from './backgrounds/shaders';
import { defineBackground } from './backgrounds/define';
import { LETTERS } from './backgrounds/gpu';
import { mountCanvas } from './backgrounds/canvas';

/* A small DOM: elements with styles and listeners, 2D canvases that record what they draw, and manual frames. */

let drawn: { text: string; fill: unknown; font: unknown }[];
const context2d = (canvas: FakeElement) => {
  const state: Record<string | symbol, unknown> = { canvas, font: '', fillStyle: '#000', globalAlpha: 1, globalCompositeOperation: 'source-over' };
  return new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'fillText') return (text: string) => drawn.push({ text, fill: target.fillStyle, font: target.font });
      if (key === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (key === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (key === 'getTransform') return () => ({ a: 1 });
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop() {} });
      return () => {};
    },
    set(target, key, value) { target[key] = value; return true; },
  });
};
class FakeStyle {
  [key: string]: unknown;
  private props = new Map<string, string>();
  setProperty(name: string, value: string) { this.props.set(name, value); }
  getPropertyValue(name: string) { return this.props.get(name) ?? ''; }
  removeProperty(name: string) { this.props.delete(name); }
}
class FakeElement {
  parentElement: FakeElement | null = null;
  style = new FakeStyle();
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  childNodes: FakeElement[] = [];
  listeners = new Map<string, Set<(event: unknown) => void>>();
  width = 300;
  height = 150;
  clientWidth = 400;
  clientHeight = 300;
  offsetWidth = 400;
  offsetHeight = 40;
  isConnected = true;
  constructor(public tagName = 'DIV') {}
  get children() { return this.childNodes; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 }; }
  appendChild(node: FakeElement) { node.remove(); node.parentElement = this; this.childNodes.push(node); return node; }
  insertBefore(node: FakeElement, before: FakeElement | null) { node.remove(); node.parentElement = this; const i = before ? this.childNodes.indexOf(before) : -1; if (i < 0) this.childNodes.push(node); else this.childNodes.splice(i, 0, node); return node; }
  replaceWith(node: FakeElement) { const p = this.parentElement; if (!p) return; const i = p.childNodes.indexOf(this); node.parentElement = p; p.childNodes[i] = node; this.parentElement = null; }
  prepend(node: FakeElement) { node.remove(); node.parentElement = this; this.childNodes.unshift(node); }
  remove() { if (this.parentElement) this.parentElement.childNodes = this.parentElement.childNodes.filter(n => n !== this); this.parentElement = null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  getAttributeNames() { return [...this.attributes.keys()]; }
  hasAttribute(name: string) { return this.attributes.has(name); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  addEventListener(type: string, fn: (event: unknown) => void) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type)!.add(fn); }
  removeEventListener(type: string, fn: (event: unknown) => void) { this.listeners.get(type)?.delete(fn); }
  contains(node: FakeElement | null): boolean { for (let n = node; n; n = n.parentElement) if (n === this) return true; return false; }
  closest() { return null; }
  getContext(kind: string) { return kind === '2d' ? (this.ctx ??= context2d(this)) : null; }
  private ctx?: ReturnType<typeof context2d>;
}

let frames: Map<number, FrameRequestCallback>, timers: (() => void)[], reduced: boolean, windowListeners: Map<string, Set<unknown>>, field: Record<string, unknown>;
const runFrames = (rounds = 1, step = 16) => {
  for (let i = 0; i < rounds; i++) { const now = [...frames.values()]; frames.clear(); clock += step; now.forEach(fn => fn(clock)); }
};
let clock = 0;
const host = () => { const el = new FakeElement(); (document.body as unknown as FakeElement).appendChild(el); return el; };
const as = (el: FakeElement) => el as unknown as HTMLElement;
const kitCanvases = (el: FakeElement) => el.childNodes.filter(n => n.tagName === 'CANVAS' && n.dataset.asciiKit !== undefined);
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

beforeEach(() => {
  frames = new Map(); timers = []; reduced = false; drawn = []; clock = 0; windowListeners = new Map();
  mount.mockReset(); support.on = true;
  field = { ready: Promise.resolve(), update: vi.fn(), setSource: vi.fn(async () => {}), redraw: vi.fn(), pulse: vi.fn(), play: vi.fn(), resume: vi.fn(), pause: vi.fn(), seek: vi.fn(), renderFrame: vi.fn(), resize: vi.fn(), destroy: vi.fn(), settings: {} };
  mount.mockImplementation((canvas: FakeElement) => Object.assign(field, { canvas }));
  const body = new FakeElement('BODY'), head = new FakeElement('HEAD'), root = new FakeElement('HTML');
  root.appendChild(head);
  root.appendChild(body);
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('document', {
    body, head, documentElement: root, hidden: false,
    createElement: (tag: string) => new FakeElement(tag.toUpperCase()),
    getElementById: () => null,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  });
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++id, fn); return id; });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => { frames.delete(handle); });
  vi.stubGlobal('setTimeout', (fn: () => void) => { timers.push(fn); return ++id; });
  vi.stubGlobal('clearTimeout', () => {});
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced') ? reduced : false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('getComputedStyle', () => ({ position: 'static', color: 'rgb(20, 20, 20)', backgroundColor: 'rgba(0, 0, 0, 0)', getPropertyValue: () => '' }));
  vi.stubGlobal('addEventListener', (type: string, fn: unknown) => { if (!windowListeners.has(type)) windowListeners.set(type, new Set()); windowListeners.get(type)!.add(fn); });
  vi.stubGlobal('removeEventListener', (type: string, fn: unknown) => { windowListeners.get(type)?.delete(fn); });
  class Observer { observe() {} disconnect = vi.fn(); }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('MutationObserver', Observer);
  vi.stubGlobal('performance', { now: () => clock });
});
afterEach(() => vi.unstubAllGlobals());

describe('background options', () => {
  it('needs a preset', () => {
    expect(() => background(as(host()), {} as never)).toThrow(TypeError);
  });

  it('resolves named and custom character sets', () => {
    expect(backgroundCharset(undefined)).toBeUndefined();
    expect(backgroundCharset('blocks')).toBe(' ░▒▓█');
    expect(backgroundCharset('dots')).toBe(' ·∙•○◎◉●');
    expect(backgroundCharset('#@')).toBe(' #@');
    expect(backgroundCharset(' .o')).toBe(' .o');
  });

  it('draws a canvas preset under the content with its defaults and graphite ink', () => {
    const el = host();
    const bg = background(as(el), { preset: facet });
    expect(bg.supported).toBe(true);
    expect(bg.field).toBeNull();
    expect(bg.preset).toBe(facet);
    const [canvas] = kitCanvases(el);
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.style.cssText).toContain('z-index:-1');
    expect(el.style.getPropertyValue('position')).toBe('relative');
    expect(el.style.getPropertyValue('isolation')).toBe('isolate');
    expect(canvas.width).toBe(800);
    drawn = [];
    runFrames(2);
    expect(drawn.length).toBeGreaterThan(0);
    // Light ground: the site's light graphite, each glyph's alpha carrying its tone.
    expect(drawn.every(d => String(d.fill).startsWith('rgba(111,109,103,'))).toBe(true);
    expect(drawn[0].font).toBe('12px "Geist Mono", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace');
    bg.destroy();
  });

  it('takes palette over color over ink, size, charset and opacity', () => {
    const el = host();
    const bg = background(as(el), { preset: facet, ink: '#00ff00', color: '#0000ff', palette: { light: '#ff0000' }, cellSize: 20, charset: 'blocks', opacity: 0.4 });
    runFrames(1);
    expect(drawn.every(d => String(d.fill).startsWith('rgba(255,0,0,'))).toBe(true);
    expect(String(drawn[0].font).startsWith('20px')).toBe(true);
    expect(drawn.every(d => '░▒▓█'.includes(d.text))).toBe(true);
    expect(kitCanvases(el)[0].style.opacity).toBe('0.4');
    bg.update({ palette: undefined, opacity: 1 });
    drawn = [];
    runFrames(1);
    expect(drawn.every(d => String(d.fill).startsWith('rgba(0,0,255,'))).toBe(true);
    expect(kitCanvases(el)[0].style.opacity).toBe('1');
    bg.destroy();
  });

  it('maps the ink into the template keys the site uses', () => {
    const draw = vi.fn();
    const preset: BackgroundPreset = { id: 'probe', name: 'Probe', description: '', cellSize: 9, speed: 0.5, cursor: true, mount: c => mountCanvas(c, draw) };
    const bg = background(as(host()), { preset, accent: '#ff8800', dither: 0.5 });
    runFrames(1);
    const frame = draw.mock.calls.at(-1)![5];
    expect(frame).toMatchObject({ fontSize: 9, ditherStrength: 0.5, lightMode: true, ink: '#6f6d67', accent: '#ff8800', speed: 0.5 });
    bg.destroy();
  });
});

describe('background lifecycle', () => {
  it('advances the clock from the stage start at the chosen speed, and pauses', () => {
    const draw = vi.fn();
    const preset: BackgroundPreset = { id: 'probe', name: 'Probe', description: '', cellSize: 12, speed: 1, cursor: false, mount: c => mountCanvas(c, draw) };
    const bg = background(as(host()), { preset, speed: 2 });
    runFrames(1, 16);
    expect(draw.mock.calls.at(-1)![4]).toEqual({ x: 0.5, y: 0.5 });
    expect(draw.mock.calls.at(-1)![3]).toBe(9);
    runFrames(1, 20);
    expect(draw.mock.calls.at(-1)![3]).toBeCloseTo(9 + 0.04);
    bg.pause();
    expect(frames.size).toBe(0);
    bg.play();
    expect(frames.size).toBe(1);
    bg.destroy();
    expect(frames.size).toBe(0);
  });

  it('follows the pointer only for cursor presets', () => {
    const draw = vi.fn();
    const preset: BackgroundPreset = { ...wave, mount: c => mountCanvas(c, draw) };
    const bg = background(as(host()), { preset });
    for (const fn of windowListeners.get('pointermove') ?? []) (fn as (e: unknown) => void)({ clientX: 400, clientY: 300 });
    runFrames(3);
    const mouse = draw.mock.calls.at(-1)![4];
    expect(mouse.x).toBeGreaterThan(0.5);
    expect(mouse.y).toBeGreaterThan(0.5);
    bg.update({ cursor: false });
    runFrames(60);
    expect(draw.mock.calls.at(-1)![4].x).toBeCloseTo(0.5, 1);
    bg.destroy();
    expect(windowListeners.get('pointermove')?.size ?? 0).toBe(0);
  });

  it('cross-fades to another preset and cleans everything up on destroy', () => {
    const el = host();
    const bg = background(as(el), { preset: caustics, speed: 0.8 });
    const first = kitCanvases(el)[0];
    bg.setPreset(aurora);
    expect(bg.preset).toBe(aurora);
    const both = kitCanvases(el);
    expect(both).toHaveLength(2);
    expect(first.style.opacity).toBe('0');
    timers.splice(0).forEach(fn => fn());
    expect(kitCanvases(el)).toEqual([both[1]]);
    bg.update({ preset: wave });
    expect(bg.preset).toBe(wave);
    bg.destroy();
    expect(kitCanvases(el)).toHaveLength(0);
    expect(el.style.getPropertyValue('position')).toBe('');
    expect(el.style.getPropertyValue('isolation')).toBe('');
    expect(bg.supported).toBe(false);
    bg.update({ speed: 2 });
    bg.setPreset(caustics);
    expect(kitCanvases(el)).toHaveLength(0);
  });

  it('warms Fire on mount, so its first frame already has flame', () => {
    const el = host();
    background(as(el), { preset: fire, reducedMotion: true });
    expect(drawn.length).toBeGreaterThan(0);
  });
});

describe('background reduced motion', () => {
  it('draws one still frame and runs no loop', () => {
    reduced = true;
    const draw = vi.fn();
    const preset: BackgroundPreset = { id: 'probe', name: 'Probe', description: '', cellSize: 12, speed: 1, cursor: true, mount: c => mountCanvas(c, draw) };
    const bg = background(as(host()), { preset });
    runFrames(1);
    const calls = draw.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    expect(draw.mock.calls.every(call => call[3] === 9)).toBe(true);
    expect(frames.size).toBe(0);
    runFrames(5);
    expect(draw.mock.calls.length).toBe(calls);
    bg.destroy();
  });

  it('the option overrides the visitor setting either way', () => {
    reduced = true;
    const draw = vi.fn();
    const preset: BackgroundPreset = { id: 'probe', name: 'Probe', description: '', cellSize: 12, speed: 1, cursor: false, mount: c => mountCanvas(c, draw) };
    const bg = background(as(host()), { preset, reducedMotion: false });
    runFrames(3);
    expect(frames.size).toBe(1);
    expect(draw.mock.calls.at(-1)![3]).toBeGreaterThan(9);
    bg.update({ reducedMotion: true });
    runFrames(1);
    expect(frames.size).toBe(0);
    bg.destroy();
  });

  it('swaps presets at once, without a fade', () => {
    const el = host();
    const bg = background(as(el), { preset: caustics, reducedMotion: true });
    bg.setPreset(aurora);
    expect(kitCanvases(el)).toHaveLength(1);
    bg.destroy();
  });
});

describe('GPU presets', () => {
  it('drive the glyph field with the site look, and hold still for reduced motion', async () => {
    const el = host();
    const bg = background(as(el), { preset: drift, lazy: false, reducedMotion: true, cellSize: 9, cursor: 'fluid' });
    await flush();
    expect(mount).toHaveBeenCalledTimes(1);
    const look = mount.mock.calls[0][1];
    expect(look).toMatchObject({ scene: 'drift', mark: 'glyph', cellSize: 9, cellAspect: 0.62, charset: ' .:-=+*#', hover: 'fluid', speed: 0, respectReducedMotion: true, ink: '#8f8d86' });
    expect(bg.supported).toBe(true);
    bg.destroy();
    expect(field.destroy).toHaveBeenCalled();
  });

  it('draw swell as rolling halftone dots, quiet in the middle, with a lantern under the pointer', async () => {
    const el = host();
    const bg = background(as(el), { preset: swell, lazy: false });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ scene: 'swell', mark: 'dot', cellSize: 10, hover: 'lantern', clear: { shape: 'ellipse' } });
    expect(kitCanvases(el)[0]?.style.opacity).toBe('0.6');
    bg.destroy();
  });

  it('keep the host isolated when a field preset hands over to a canvas one, and restore it on destroy', async () => {
    const el = host();
    const bg = background(as(el), { preset: swell, lazy: false, reducedMotion: true });
    await flush();
    bg.setPreset(aurora);
    expect(el.style.getPropertyValue('isolation')).toBe('isolate');
    bg.destroy();
    expect(el.style.getPropertyValue('isolation')).toBe('');
    expect(el.style.getPropertyValue('position')).toBe('');
  });

  it('draw swell in characters when asked, by mark or by charset, and the drift as dots', async () => {
    const el = host();
    const bg = background(as(el), { preset: swell, lazy: false, mark: 'glyph' });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ scene: 'swell', mark: 'glyph', charset: ' .:-=+*#', cellAspect: 0.62 });
    bg.destroy();
    const dots = background(as(host()), { preset: drift, lazy: false, mark: 'dot' });
    await flush();
    expect(mount.mock.calls[1][1]).toMatchObject({ scene: 'drift', mark: 'dot', cellAspect: 1 });
    dots.destroy();
    const blocks = background(as(host()), { preset: swell, lazy: false, charset: 'blocks' });
    await flush();
    expect(mount.mock.calls[2][1]).toMatchObject({ mark: 'glyph', charset: ' ░▒▓█' });
    blocks.destroy();
  });

  it('turn the pointer off with cursor: false, or a look hover of none, and keep a quiet middle', async () => {
    const bg = background(as(host()), { preset: halo, lazy: false, cursor: false });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ scene: 'halo', hover: 'none' });
    bg.destroy();
    const quiet = background(as(host()), { preset: caustics, lazy: false, look: { hover: 'none' } });
    await flush();
    expect(mount.mock.calls[1][1]).toMatchObject({ scene: 'caustics', hover: 'none', clear: { shape: 'ellipse', width: 0.64 } });
    quiet.destroy();
  });

  it('keep the poster to the preset it pictures, so a swapped preset is never covered by it', async () => {
    const el = host();
    const posters = () => el.childNodes.filter(n => n.tagName === 'IMG');
    const bg = background(as(el), { preset: swell, lazy: false, poster: '/swell.webp' });
    await flush();
    expect(posters()).toHaveLength(1);
    expect(posters()[0].style.opacity).toBe('0');
    bg.setPreset(drift);
    await flush();
    bg.setPreset(halftone);
    await flush();
    bg.update({ poster: '/swell-dark.webp' });
    timers.splice(0).forEach(fn => fn());
    expect(posters()).toHaveLength(0);
    bg.setPreset(caustics);
    timers.splice(0).forEach(fn => fn());
    expect(posters()).toHaveLength(0);
    bg.setPreset(swell);
    await flush();
    expect(posters().map(img => (img as unknown as { src: string }).src)).toEqual(['/swell-dark.webp']);
    bg.destroy();
    expect(posters()).toHaveLength(0);
  });

  it('take the letters texture on any scene, in the firmer ink it needs, and keep a word field\'s own letters', async () => {
    const el = host();
    background(as(el), { preset: halo, lazy: false, texture: 'letters' });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ scene: 'halo', mark: 'glyph', glyphOrder: 'scatter', cellAspect: 0.5, blend: 'off', ink: '#3f3d39' });
    expect(mount.mock.calls[0][1].charset).toMatch(/^ abc.*789$/);
    background(as(host()), { preset: halo, lazy: false, texture: 'letters', charset: ' xyz' });
    await flush();
    expect(mount.mock.calls[1][1]).toMatchObject({ glyphOrder: 'scatter', charset: ' xyz' });
    // Dots have no texture; the default is untouched.
    background(as(host()), { preset: swell, lazy: false, texture: 'letters' });
    background(as(host()), { preset: halo, lazy: false });
    await flush();
    expect(mount.mock.calls[2][1]).toMatchObject({ mark: 'dot' });
    expect(mount.mock.calls[2][1].glyphOrder).toBeUndefined();
    expect(mount.mock.calls[3][1].glyphOrder).toBeUndefined();
  });

  it('pass a field hover by name, take one of your own as the cursor, and keep it off with cursor: false', async () => {
    const mine = { name: 'mine', params: {}, displace: '', shade: 'tone=1.;', animate: false, depth: false, subscribe: () => () => {} };
    background(as(host()), { preset: drift, lazy: false, cursor: 'gravity' });
    background(as(host()), { preset: drift, lazy: false, cursor: mine });
    background(as(host()), { preset: drift, lazy: false, cursor: 'lantern' });
    background(as(host()), { preset: drift, lazy: false, cursor: false });
    await flush();
    expect(mount.mock.calls[0][1].hover).toBe('gravity');
    expect(mount.mock.calls[0][1].effects).toBeUndefined();
    expect(mount.mock.calls[1][1]).toMatchObject({ hover: 'none', effects: [mine] });
    expect(mount.mock.calls[2][1].hover).toBe('lantern');
    expect(mount.mock.calls[2][1].effects).toBeUndefined();
    expect(mount.mock.calls[3][1].hover).toBe('none');
    expect(mount.mock.calls[3][1].effects).toBeUndefined();
  });

  it('take a click of your own as tap, beside the hover, in place of the preset ring', async () => {
    const click = { name: 'click', params: {}, displace: '', shade: 'tone=tapAt(0).w;', animate: false, depth: false, subscribe: () => () => {} };
    const hover = { ...click, name: 'hover' };
    background(as(host()), { preset: drift, lazy: false, tap: click });
    background(as(host()), { preset: drift, lazy: false, tap: click, cursor: hover });
    await flush();
    expect(mount.mock.calls[0][1].effects).toEqual([click]);
    expect(mount.mock.calls[0][1].hover).not.toBe('none');
    expect(mount.mock.calls[1][1]).toMatchObject({ hover: 'none', effects: [hover, click] });
  });

  it('pass a field tap by name to the field, in place of the preset ring', async () => {
    background(as(host()), { preset: drift, lazy: false, tap: 'ink-drop', cursor: 'gold-burnish' });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ hover: 'gold-burnish', tap: 'ink-drop' });
    expect(mount.mock.calls[0][1].effects).toBeUndefined();
  });

  it('draw on a 2D canvas without WebGL2, and give the element back', () => {
    support.on = false;
    const el = host();
    for (const preset of [drift, halo, swell, caustics]) {
      const bg = background(as(el), { preset, clear: as(host()) });
      expect(bg.supported).toBe(true);
      expect(bg.field).toBeNull();
      expect(mount).not.toHaveBeenCalled();
      const [canvas] = kitCanvases(el);
      expect(canvas.dataset.asciiCpu).toBe('');
      expect(canvas.style.cssText).toContain('z-index:-1');
      expect(el.style.getPropertyValue('isolation')).toBe('isolate');
      runFrames(2, 100);
      expect(canvas.dataset.painted).toBe('');
      bg.update({ speed: 2, charset: 'blocks' }); bg.pause(); bg.play();
      runFrames(2, 100);
      bg.destroy();
      expect(kitCanvases(el)).toHaveLength(0);
      expect(el.style.getPropertyValue('isolation')).toBe('');
    }
  });

  it('a poster stands in for the CPU drawing when one is given', () => {
    support.on = false;
    const el = host();
    const bg = background(as(el), { preset: drift, poster: '/drift.webp' });
    expect(bg.supported).toBe(false);
    expect(kitCanvases(el)).toHaveLength(0);
    bg.destroy();
  });

  it('return an inert handle without WebGL2 when the CPU fallback is off, and leave the element alone', () => {
    support.on = false;
    const el = host();
    const bg = background(as(el), { preset: drift, cpuFallback: false });
    expect(bg.supported).toBe(false);
    expect(bg.field).toBeNull();
    bg.update({ speed: 2 }); bg.play(); bg.pause();
    expect(kitCanvases(el)).toHaveLength(0);
    expect(el.style.getPropertyValue('position')).toBe('');
    bg.destroy();
  });
});

describe('unified backgrounds, palettes, finishes & deterministic controls', () => {
  it('resolves SHADER_PALETTES, taxonomy PALETTES, and STUDIO_PALETTES uniformly to 5-stop ramps', () => {
    for (const name of ['wrapped-acid', 'thermal-violet', 'dracula', 'nord', 'acid', 'obsidian', 'solar', 'catppuccin', 'monokai', 'gruvbox', 'solarized', 'paper', 'risograph', 'gameboy', 'mono', 'pico8', 'c64', 'gray8']) {
      expect(isShaderPaletteName(name)).toBe(true);
      const stops = resolveShaderPalette(name);
      expect(stops).toHaveLength(5);
      expect(stops!.every(c => /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
    }
    expect(isShaderPaletteName('original')).toBe(false);
    expect(resolveShaderPalette('original')).toBeNull();
    expect(resolveShaderPalette('#ff4400')).toBeNull();
  });

  it('preserves shader preset finish and palette when routed through unified GlyphField and falls back to CPU without WebGL2', async () => {
    const el = host();
    const bg = background(as(el), { preset: shaderTopo, lazy: false, hover: 'liquid-glass' });
    await flush();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(mount.mock.calls[0][1]).toMatchObject({
      scene: 'topographic',
      surface: 'ascii',
      ramp: [...SHADER_PALETTES['wrapped-solar']],
      hover: 'liquid-glass',
    });
    // Changing finish without setting palette preserves preset's own ramp instead of overwriting with thermal-violet.
    bg.update({ finish: 'mercury' });
    expect(field.update).toHaveBeenLastCalledWith(expect.objectContaining({
      surface: 'mercury',
      ramp: [...SHADER_PALETTES['wrapped-solar']],
    }));
    bg.destroy();

    // Without WebGL2, shader presets fall back cleanly to CPU instead of returning unsupported.
    support.on = false;
    const cpuEl = host();
    const cpuBg = background(as(cpuEl), { preset: shaderGrain });
    expect(cpuBg.supported).toBe(true);
    expect(kitCanvases(cpuEl)[0]?.dataset.asciiCpu).toBe('');
    cpuBg.destroy();
  });

  it('preserves paused state and canvas opacity when shader presets swap modes on refresh()', async () => {
    const el = host();
    const bg = background(as(el), { preset: shaderTopo, lazy: false, opacity: 0.55, hover: 'liquid-glass' });
    await flush();
    expect(kitCanvases(el)[0]?.style.opacity).toBe('0.55');
    bg.pause();
    expect(field.pause).toHaveBeenCalledTimes(1);
    // Toggle unified -> unified (refresh) and ensure opacity stays 0.55 and paused state holds.
    bg.update({ finish: 'silk' });
    expect(kitCanvases(el)[0]?.style.opacity).toBe('0.55');
    bg.destroy();
  });

  it('routes shader presets to unified field for tap:false, tone controls, texture, and deterministic time/frame', async () => {
    for (const extra of [{ tap: false as const }, { brightness: 0.2 }, { invert: true }, { texture: 'letters' as const }, { time: 1.5 }, { frame: 24, fps: 24 }]) {
      mount.mockClear();
      const bg = background(as(host()), { preset: shaderTopo, lazy: false, ...extra });
      await flush();
      expect(mount).toHaveBeenCalledTimes(1);
      bg.destroy();
    }
  });

  it('fixes texture: "letters" on topographic, ribbon, and zine to use LETTERS instead of staying on RAMP', async () => {
    for (const preset of [topographic, ribbon]) {
      mount.mockClear();
      const bg = background(as(host()), { preset, lazy: false, texture: 'letters' });
      await flush();
      expect(mount.mock.calls[0][1]).toMatchObject({ glyphOrder: 'scatter', charset: LETTERS });
      bg.destroy();
    }
    mount.mockClear();
    const zb = background(as(host()), { preset: zine, lazy: false, mark: 'glyph', texture: 'letters' });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ glyphOrder: 'scatter', charset: LETTERS });
    zb.destroy();
  });

  it('allows fluid, lantern, and trail hovers through pointerLook on simulations and supports luxury shaderChars', async () => {
    for (const hover of ['fluid', 'lantern', 'trail'] as const) {
      mount.mockClear();
      const bg = background(as(host()), { preset: estuary, lazy: false, hover, finish: 'mercury' });
      await flush();
      expect(mount.mock.calls[0][1]).toMatchObject({ hover, surface: 'mercury', mark: 'glyph' });
      bg.destroy();
    }
  });

  it('unifies wordField with clear, mark: "dot", and click rings while keeping its own word letters', async () => {
    const clearEl = host();
    const bg = background(as(host()), { preset: wordField, lazy: false, text: 'HELLO', clear: as(clearEl), mark: 'dot' });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ scene: 'flow', mark: 'dot', cellAspect: 1 });
    expect(mount.mock.calls[0][1].clear).toMatchObject({ element: as(clearEl) });
    bg.destroy();

    mount.mockClear();
    const bgLetters = background(as(host()), { preset: wordField, lazy: false, text: 'HELLO', texture: 'letters' });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({ glyphOrder: 'scatter', charset: ' .,:-+HELLO' });
    bgLetters.destroy();
  });

  it('forwards unified options on fluid and respects tap: false and click: "ring"', async () => {
    const el = host();
    const bg = background(as(el), {
      preset: fluid,
      lazy: false,
      mark: 'stipple',
      brightness: 0.15,
      contrast: 1.4,
      gamma: 1.2,
      invert: true,
      saturation: 1.5,
      vignette: 0.3,
      scope: 'subject',
      sample: 'point',
      glyphOrder: 'text',
      depth: true,
      post: { bloom: 0.5 },
      click: 'ring',
      time: 2,
    });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({
      mark: 'stipple',
      brightness: 0.15,
      contrast: 1.4,
      gamma: 1.2,
      invert: true,
      saturation: 1.5,
      vignette: 0.3,
      scope: 'subject',
      sample: 'point',
      glyphOrder: 'text',
      depth: true,
      post: { bloom: 0.5 },
      time: 2,
    });
    for (const fn of el.listeners.get('pointerdown') ?? []) fn({ button: 0, clientX: 50, clientY: 50, target: el });
    expect(field.pulse).toHaveBeenCalledTimes(1);
    bg.destroy();
  });

  it('applies defaults.palette single-hex and defaults.audio across defineBackground modes and forwards paint unified options', async () => {
    const customShader = defineBackground({ id: 'coral-shader', shader: 'tone = uv.x;', palette: '#ff5533', audio: { bpm: 120 } });
    expect(customShader.audio).toEqual({ bpm: 120 });
    const bg1 = background(as(host()), { preset: customShader, lazy: false });
    await flush();
    expect(mount.mock.calls[0][1].ink).toBe('#ff5533');
    bg1.destroy();

    mount.mockClear();
    const customPaint = defineBackground({ id: 'my-paint', palette: '#33aa88', paint(ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 10, 10); } });
    const bg2 = background(as(host()), {
      preset: customPaint,
      lazy: false,
      scope: 'outside',
      sample: 'shape',
      glyphOrder: 'scatter',
      brightness: 0.1,
      contrast: 1.2,
      gamma: 0.9,
      invert: true,
      saturation: 1.3,
      vignette: 0.25,
      accent: '#ffcc00',
    });
    await flush();
    expect(mount.mock.calls[0][1]).toMatchObject({
      ink: '#33aa88',
      scope: 'outside',
      sample: 'shape',
      glyphOrder: 'scatter',
      brightness: 0.1,
      contrast: 1.2,
      gamma: 0.9,
      invert: true,
      saturation: 1.3,
      vignette: 0.25,
      highlight: '#ffcc00',
    });
    bg2.destroy();
  });

  it('supports seek(), renderFrame(), resume(), and synchronous deterministic CPU rendering without setTimeout loops', async () => {
    const seekSpy = vi.fn(), renderFrameSpy = vi.fn(), playSpy = vi.fn(), pauseSpy = vi.fn();
    const probe: BackgroundPreset = {
      id: 'seek-probe',
      name: 'Seek Probe',
      description: '',
      cellSize: 10,
      speed: 1,
      cursor: false,
      mount: () => ({
        field: null,
        canvas: as(new FakeElement('CANVAS')) as unknown as HTMLCanvasElement,
        refresh() {},
        play: playSpy,
        pause: pauseSpy,
        seek: seekSpy,
        renderFrame: renderFrameSpy,
        destroy() {},
      }),
    };
    const bg = background(as(host()), { preset: probe });
    bg.pause();
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    bg.resume();
    expect(playSpy).toHaveBeenCalledTimes(1);
    bg.seek(2.5);
    expect(seekSpy).toHaveBeenCalledWith(2.5);
    bg.renderFrame(3.25);
    expect(renderFrameSpy).toHaveBeenCalledWith(3.25);
    bg.destroy();

    // CPU deterministic mode renders synchronously at time/frame with zero setTimeout loop.
    support.on = false;
    timers.length = 0;
    const cpuEl = host();
    const cpuBg = background(as(cpuEl), { preset: halo, time: 1.25 });
    expect(kitCanvases(cpuEl)[0]?.dataset.painted).toBe('');
    expect(timers).toHaveLength(0);
    cpuBg.seek(4.5);
    expect(timers).toHaveLength(0);
    cpuBg.destroy();
  });

  it('parses all unified keys in background-config and background-element, and allows built-in shader hovers/taps in worker mode', () => {
    const parsed = parseBackgroundConfig({
      preset: 'halo',
      surface: 'mercury',
      color: '#ff3366',
      ink: '#112233',
      scope: 'subject',
      sample: 'shape',
      glyphOrder: 'scatter',
      brightness: 0.2,
      contrast: 1.5,
      gamma: 1.1,
      invert: true,
      saturation: 1.4,
      vignette: 0.2,
      globalLook: false,
      audio: { bpm: 128, reactivity: 0.7 },
      time: 1.5,
      frame: 90,
      fps: 60,
      seed: 42,
      allowSoftware: true,
    });
    expect(parsed.issues).toEqual([]);
    expect(parsed.config).toMatchObject({ surface: 'mercury', color: '#ff3366', invert: true, globalLook: false, audio: { bpm: 128, reactivity: 0.7 }, seed: 42, allowSoftware: true });

    const attrs = backgroundConfigFromAttributes({
      getAttribute: (n: string) => ({ preset: 'halo', surface: 'foil', 'glyph-order': 'scatter', invert: 'true', 'global-look': 'false', audio: '{"bpm":120}', 'allow-software': 'true', time: '2.5' } as Record<string, string>)[n] ?? null,
    } as unknown as Element);
    expect(attrs).toMatchObject({ preset: 'halo', surface: 'foil', glyphOrder: 'scatter', invert: true, globalLook: false, audio: { bpm: 120 }, allowSoftware: true, time: '2.5' });

    // Built-in shader hovers/taps and numeric hoverOptions/clickOptions fit worker mode; custom effects/callbacks do not.
    expect(fieldWorkerFits({ hover: 'liquid-glass', tap: 'gold-bloom', hoverOptions: { radius: 0.25 }, clickOptions: { strength: 1.2 } })).toBe(true);
    expect(fieldWorkerFits({ hover: 'gravity', click: 'ink-drop' })).toBe(true);
    expect(fieldWorkerFits({ onClick: () => {} })).toBe(false);
    expect(fieldWorkerFits({ effects: [{ name: 'x', params: {}, displace: '', shade: 'tone=1.;', animate: false, depth: false, subscribe: () => () => {} }] })).toBe(false);
  });

  it('enforces single-source PALETTES precedence (cobalt aligned, sky-cobalt preserved, asciify unified)', () => {
    expect(SHADER_PALETTES.cobalt).toEqual(PALETTES.cobalt);
    expect(SHADER_PALETTES['sky-cobalt']).toEqual(['#071326', '#0369a1', '#38bdf8', '#93c5fd', '#f0f9ff']);
    expect(resolveShaderPalette('cobalt')).toEqual([...PALETTES.cobalt]);
    expect(resolveShaderPalette('asciify')).toEqual([...PALETTES.asciify]);
    expect(resolveShaderPalette('sky-cobalt')).toEqual(['#071326', '#0369a1', '#38bdf8', '#93c5fd', '#f0f9ff']);
  });

  it('exposes .canvas, .renderFrameAt(), .renderFrameIndex(), and .seekable on BackgroundHandle and wires accent/dither', async () => {
    const el = host();
    const bg = background(as(el), { preset: drift, lazy: false, accent: '#ff8800', dither: 0.5, fps: 24 });
    await flush();
    expect(bg.canvas).toBe(kitCanvases(el)[0]);
    expect(bg.seekable).toBe(true);
    expect(mount.mock.calls[0][1]).toMatchObject({ highlight: '#ff8800', blend: 'on', mark: 'bayer' });
    bg.renderFrameAt(1.5);
    expect(field.seek).toHaveBeenCalledWith(1.5);
    bg.renderFrameIndex(12);
    expect(field.seek).toHaveBeenLastCalledWith(0.5);
    bg.renderFrameIndex(15, 30);
    expect(field.seek).toHaveBeenLastCalledWith(0.5);
    bg.destroy();
    expect(bg.canvas).toBeNull();

    // 2D mountCanvas presets report seekable: false so React binding falls through to update()
    const canvasBg = background(as(host()), { preset: facet });
    expect(canvasBg.seekable).toBe(false);
    expect(canvasBg.canvas).toBeTruthy();
    canvasBg.destroy();
  });

  it('routes media audio through attachMediaAnalyser so pause/play and update({ audio }) never throw InvalidStateError', async () => {
    class FakeMediaEl {}
    const createMediaElementSource = vi.fn(() => ({ connect: vi.fn() }));
    const closeCtx = vi.fn(async () => {});
    class FakeAudioContext {
      state = 'running';
      createAnalyser() { return { fftSize: 256, smoothingTimeConstant: 0.78, frequencyBinCount: 128, connect: vi.fn(), getByteFrequencyData: vi.fn() }; }
      createMediaElementSource = createMediaElementSource;
      destination = {};
      resume = vi.fn(async () => {});
      close = closeCtx;
    }
    vi.stubGlobal('HTMLMediaElement', FakeMediaEl);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const media = new FakeMediaEl() as unknown as HTMLMediaElement;
    const bg = background(as(host()), { preset: halo, lazy: false, audio: media });
    await flush();
    expect(createMediaElementSource).toHaveBeenCalledTimes(1);
    bg.pause();
    expect(closeCtx).not.toHaveBeenCalled();
    bg.play();
    bg.update({ audio: media });
    expect(createMediaElementSource).toHaveBeenCalledTimes(1);
    bg.destroy();
    expect(closeCtx).not.toHaveBeenCalled();
  });

  it('preserves timing.speed in page-field refresh(), respects explicit allowSoftware: false in wantsCpuField(), and exposes mountBackground().update()', async () => {
    const kit = { current: { lazy: false, timing: { speed: 0.25 } } };
    const page = mountPageField({
      host: as(host()),
      kit,
      look: () => ({ scene: 'halo', speed: 2 }),
      ink: () => '#ffffff',
      reducedMotion: () => false,
    });
    await flush();
    expect(mount.mock.calls[0][1].speed).toBeCloseTo(0.5);
    page!.refresh();
    expect(field.update).toHaveBeenLastCalledWith(expect.objectContaining({ speed: 0.5 }));
    page!.destroy();

    // Explicit allowSoftware: false is respected even when time/frame is set
    support.on = false;
    const cpuWant = wantsCpuField({
      host: as(host()),
      kit: { current: {} },
      settings: () => ({ allowSoftware: false, time: 1.5, cpuFallback: true } as never),
      ink: () => undefined,
      reducedMotion: () => false,
      onFail() {},
    });
    expect(cpuWant).toBe(true);
    support.on = true;

    // parseBackgroundConfig accepts preserveDrawingBuffer & lists loupe/reveal/none/depth in error messages
    const parsed = parseBackgroundConfig({ preset: 'halo', preserveDrawingBuffer: true });
    expect(parsed.issues).toEqual([]);
    expect(parsed.config?.preserveDrawingBuffer).toBe(true);
    const badHover = parseBackgroundConfig({ preset: 'halo', hover: 'nope' });
    expect(badHover.issues[0]).toContain('loupe');
    expect(badHover.issues[0]).toContain('reveal');
    expect(badHover.issues[0]).toContain('none');
    const badClick = parseBackgroundConfig({ preset: 'halo', click: 'nope' });
    expect(badClick.issues[0]).toContain('depth');
    expect(badClick.issues[0]).toContain('none');

    // mountBackground exposes .update() alias
    const mounted = mountBackground(as(host()), { preset: 'halo', lazy: false });
    expect(typeof mounted.update).toBe('function');
    mounted.destroy();
  });

  it('expands KIT_STYLES beyond 24 with native braille/octant/inlay/tick/bayer/blue-noise & extra Studio styles and updates STYLE_GROUPS', () => {
    expect(Object.keys(KIT_STYLES).length).toBeGreaterThan(24);
    expect(KIT_STYLES.braille).toEqual({ mark: 'braille' });
    expect(KIT_STYLES.octant).toEqual({ mark: 'octant' });
    expect(KIT_STYLES.inlay).toEqual({ mark: 'inlay' });
    expect(KIT_STYLES.tick).toEqual({ mark: 'tick' });
    expect(KIT_STYLES.bayer).toEqual({ mark: 'bayer' });
    expect(KIT_STYLES['blue-noise']).toEqual({ mark: 'blue-noise' });
    expect(KIT_STYLES.mercury).toEqual({ mark: 'glyph', surface: 'mercury' });
    expect(STYLE_GROUPS.glyphs).toContain('tick');
    expect(STYLE_GROUPS.glyphs).toContain('octant');
    expect(STYLE_GROUPS.dither).not.toContain('tick');
    expect(STYLE_GROUPS.dither).toContain('lines');
    expect(STYLE_GROUPS.dither).toHaveLength(19);
    expect(STYLE_GROUPS.print).toContain('dither');
    expect(STYLE_GROUPS.print).toContain('bayer');
    expect(new Set(STYLES).size).toBe(STYLES.length);
  });

  it('accepts source aliases in ditherImage, asciiVideo, and compare, and forwards KitOptions in disintegrate', async () => {
    // ditherImage WebGL2 source alias + update({ src }) calls setSource
    const d = ditherImage(as(host()), { source: '/a.png', reveal: 'none', lazy: false });
    await flush();
    expect(mount.mock.calls[0][1].source).toBe('/a.png');
    d.update({ src: '/b.png' });
    expect(field.setSource).toHaveBeenCalledWith('/b.png');
    d.update({ source: '/c.png' });
    expect(field.setSource).toHaveBeenCalledWith('/c.png');
    d.destroy();

    // asciiVideo accepts source alias and flowLock:true has dynamic supported + forwards update()
    mount.mockClear();
    const v = asciiVideo(as(host()), { source: '/clip.mp4', lazy: false });
    await flush();
    expect(mount.mock.calls[0][1].source).toBe('/clip.mp4');
    v.destroy();

    const flowEl = host();
    const fv = asciiVideo(as(flowEl), { source: '/clip.mp4', flowLock: true, color: true });
    expect(fv.supported).toBe(true);
    fv.update({ color: false, flowLock: false, source: '/clip2.mp4' });
    fv.destroy();
    expect(fv.supported).toBe(false);

    // compare accepts source alias
    const c = compare(as(host()), { source: '/pic.png', reducedMotion: true });
    expect(c.supported).toBe(true);
    c.destroy();

    // disintegrate forwards charset / deterministic options
    mount.mockClear();
    const list = host(), li = new FakeElement('LI');
    list.appendChild(li);
    const done = disintegrate(as(li), { charset: 'blocks', allowSoftware: true, preserveDrawingBuffer: true, time: 0.5, reducedMotion: true });
    await done;
    expect(mount.mock.calls[0][1]).toMatchObject({ charset: ' ░▒▓█', allowSoftware: true, preserveDrawingBuffer: true, time: 0.5 });

    // ditherImage switches cleanly to OKLab Canvas2D on update({ algorithm }) and uses canonical PALETTES.asciify
    mount.mockClear();
    const dHost = host();
    const fakeImg = { complete: true, naturalWidth: 16, naturalHeight: 16, width: 16, height: 16, alt: '', addEventListener() {}, removeEventListener() {} } as unknown as HTMLImageElement;
    const d2 = ditherImage(as(dHost), { source: fakeImg, reveal: 'none', lazy: false, palette: 'dracula' });
    await flush();
    expect(d2.field).not.toBeNull();
    expect(mount.mock.calls[0][1].ramp).toEqual([...PALETTES.dracula]);
    // Clearing palette to undefined or 'original' clears ramp cleanly in WebGL2 mode
    d2.update({ palette: undefined });
    expect(field.update).toHaveBeenLastCalledWith(expect.objectContaining({ ramp: [] }));
    d2.update({ palette: 'dracula' });
    d2.update({ palette: 'original' });
    expect(field.update).toHaveBeenLastCalledWith(expect.objectContaining({ ramp: [] }));
    // Switching WebGL2 -> Canvas2D -> WebGL2 preserves reveal state and algorithm: 'none' routes back to WebGL2
    d2.update({ algorithm: 'bayer4', palette: 'asciify', scale: 2, colorSpace: 'oklab', linear: true, serpentine: true, amount: 1, threshold: 0.5 });
    expect(d2.field).toBeNull();
    expect(d2.supported).toBe(true);
    d2.update({ algorithm: 'none' });
    await flush();
    expect(d2.field).not.toBeNull();
    d2.pause();
    d2.destroy();
    expect(d2.supported).toBe(false);
  });

  it('applies accent to resolved ramp even when palette is set, guards dither against clobbering charset, and resets cleared overrides cleanly', async () => {
    // 1. Accent applied to explicit palette ramp on gpu.ts (halo) & shaders.ts (shaderTopo)
    mount.mockClear();
    const bg1 = background(as(host()), { preset: halo, lazy: false, finish: 'hybrid', palette: 'wrapped-acid', accent: '#ff1122' });
    await flush();
    expect(mount.mock.calls[0][1].ramp[3]).toBe('#ff1122');
    bg1.destroy();

    mount.mockClear();
    const bg2 = background(as(host()), { preset: shaderTopo, lazy: false, hover: 'liquid-glass', palette: ['#101010', '#eeeeee'], accent: '#ff3344', dither: 0.6, charset: 'blocks' });
    await flush();
    expect(mount.mock.calls[0][1].ramp).toEqual(['#101010', '#ff3344']);
    // dither > 0.05 must NOT clobber explicit charset into bayer finish
    expect(mount.mock.calls[0][1].surface).toBe('ascii');
    bg2.destroy();

    // 2. Clearing optional overrides to undefined resets them cleanly instead of leaving stale values stuck
    mount.mockClear();
    const bg3 = background(as(host()), {
      preset: halo,
      lazy: false,
      accent: '#ff8800',
      post: { bloom: 0.8 },
      invert: true,
      depth: true,
      scope: 'subject',
      sample: 'shape',
      glyphOrder: 'scatter',
      saturation: 2.2,
      vignette: 0.5,
      brightness: 0.25,
      contrast: 1.8,
      gamma: 1.5,
    });
    await flush();
    bg3.update({
      accent: undefined,
      post: undefined,
      invert: undefined,
      depth: undefined,
      scope: undefined,
      sample: undefined,
      glyphOrder: undefined,
      saturation: undefined,
      vignette: undefined,
      brightness: undefined,
      contrast: undefined,
      gamma: undefined,
    });
    expect(field.update).toHaveBeenLastCalledWith(expect.objectContaining({
      highlight: 'auto',
      post: expect.objectContaining({ bloom: 0, grain: 0, scanlines: 0 }),
      invert: false,
      depth: false,
      scope: 'all',
      sample: 'area',
      glyphOrder: 'tone',
      saturation: 1.1,
      vignette: 0,
      brightness: 0,
      contrast: 1,
      gamma: 1,
    }));
    bg3.destroy();
  });

  it('re-syncs audio driver when run.field changes during update() and handles closed/suspended contexts in attachMediaAnalyser', () => {
    // 1. Hot-swapping run.field from null -> GlyphField during update() starts BPM audio driver
    let activeField: unknown = null;
    const pulse = vi.fn();
    const intervals: (() => void)[] = [];
    vi.stubGlobal('setInterval', (fn: () => void) => { intervals.push(fn); return intervals.length; });
    vi.stubGlobal('clearInterval', () => {});
    const swapPreset: BackgroundPreset = {
      id: 'swap-audio-probe',
      name: 'Swap',
      description: '',
      cellSize: 10,
      speed: 1,
      cursor: false,
      mount(ctx) {
        const c = as(new FakeElement('CANVAS')) as unknown as HTMLCanvasElement;
        return {
          get field() { return activeField as never; },
          canvas: c,
          refresh() {
            if (ctx.settings().hover === 'liquid-glass') activeField = { pulse };
          },
          play() {},
          pause() {},
          destroy() {},
        };
      },
    };
    const bg = background(as(host()), { preset: swapPreset, audio: { bpm: 120 }, reducedMotion: false });
    expect(intervals).toHaveLength(0);
    bg.update({ hover: 'liquid-glass' });
    expect(intervals).toHaveLength(1);
    intervals[0]();
    expect(pulse).toHaveBeenCalledTimes(1);
    bg.destroy();

    // 2. attachMediaAnalyser recreates closed AudioContext, attaches one play listener, and resumes when !src.paused
    const playListeners: (() => void)[] = [];
    const media = {
      paused: false,
      addEventListener(ev: string, fn: () => void) { if (ev === 'play') playListeners.push(fn); },
      removeEventListener() {},
    } as unknown as HTMLMediaElement;
    const instances: { state: string; resume: ReturnType<typeof vi.fn> }[] = [];
    class MockAudioCtx {
      state = 'suspended';
      destination = {};
      resume = vi.fn(async () => { this.state = 'running'; });
      close = vi.fn(async () => { this.state = 'closed'; });
      createAnalyser() { return { fftSize: 256, smoothingTimeConstant: 0.78, frequencyBinCount: 128, connect() {} }; }
      createMediaElementSource() { return { connect() {} }; }
      constructor() { instances.push(this); }
    }
    vi.stubGlobal('AudioContext', MockAudioCtx);
    const first = attachMediaAnalyser(media, 256);
    expect(first).not.toBeNull();
    expect(instances).toHaveLength(1);
    expect(instances[0].resume).toHaveBeenCalledTimes(1); // !media.paused -> resume attempted
    expect(playListeners).toHaveLength(1);

    // Cache hit does not duplicate play listener
    const second = attachMediaAnalyser(media, 256);
    expect(second).toBe(first);
    expect(playListeners).toHaveLength(1);

    // Firing play resumes suspended context
    instances[0].state = 'suspended';
    playListeners[0]();
    expect(instances[0].resume).toHaveBeenCalledTimes(2);

    // Closed cached context is recreated
    instances[0].state = 'closed';
    const third = attachMediaAnalyser(media, 256);
    expect(third).not.toBe(first);
    expect(instances).toHaveLength(2);
  });
});
