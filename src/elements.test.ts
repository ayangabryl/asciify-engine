import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { bgMock, fieldMock } = vi.hoisted(() => ({
  bgMock: vi.fn(),
  fieldMock: vi.fn(),
}));

vi.mock('./backgrounds', async importOriginal => {
  const actual = await importOriginal<typeof import('./backgrounds')>();
  return {
    ...actual,
    background: bgMock,
  };
});

vi.mock('./field', async importOriginal => {
  const actual = await importOriginal<typeof import('./field')>();
  return {
    ...actual,
    mountGlyphField: fieldMock,
  };
});

import {
  BG_OBSERVED_ATTRIBUTES,
  FIELD_OBSERVED_ATTRIBUTES,
  HERO_OBSERVED_ATTRIBUTES,
  defineAsciifyBackground,
  defineAsciifyField,
  parseElementAttribute,
  preloadBackground,
  registerAsciifyElements,
  type AsciiBackgroundElement,
  type AsciiFieldElement,
  type AsciiHeroElement,
} from './elements';
import type { BackgroundPreset } from './backgrounds';

class FakeStyle {
  [key: string]: unknown;
  private props = new Map<string, string>();
  setProperty(name: string, val: string) {
    this.props.set(name, String(val));
    this[name] = String(val);
  }
  getPropertyValue(name: string) {
    return this.props.get(name) ?? (typeof this[name] === 'string' ? (this[name] as string) : '');
  }
  removeProperty(name: string) {
    this.props.delete(name);
    this[name] = '';
  }
}

class FakeHTMLElement {
  tagName: string;
  style = new FakeStyle();
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  parentNode: FakeHTMLElement | null = null;
  childNodes: FakeHTMLElement[] = [];
  events: Array<{ type: string; bubbles?: boolean; composed?: boolean; detail?: unknown }> = [];
  private listeners = new Map<string, Set<(e: unknown) => void>>();

  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
  }
  get children() {
    return this.childNodes;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  appendChild(el: FakeHTMLElement) {
    el.remove();
    el.parentNode = this;
    this.childNodes.push(el);
    return el;
  }
  prepend(el: FakeHTMLElement) {
    el.remove();
    el.parentNode = this;
    this.childNodes.unshift(el);
  }
  insertBefore(el: FakeHTMLElement, before: FakeHTMLElement | null) {
    el.remove();
    el.parentNode = this;
    const i = before ? this.childNodes.indexOf(before) : -1;
    if (i < 0) this.childNodes.push(el);
    else this.childNodes.splice(i, 0, el);
    return el;
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this);
      this.parentNode = null;
    }
  }
  setAttribute(name: string, val: string) {
    const oldVal = this.attrs.get(name) ?? null;
    const nextVal = String(val);
    this.attrs.set(name, nextVal);
    const ctor = this.constructor as { observedAttributes?: string[] };
    const cb = (this as unknown as { attributeChangedCallback?: (n: string, o: string | null, v: string | null) => void }).attributeChangedCallback;
    if (cb && ctor.observedAttributes?.includes(name)) cb.call(this, name, oldVal, nextVal);
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  hasAttribute(name: string) {
    return this.attrs.has(name);
  }
  removeAttribute(name: string) {
    const oldVal = this.attrs.get(name) ?? null;
    this.attrs.delete(name);
    const ctor = this.constructor as { observedAttributes?: string[] };
    const cb = (this as unknown as { attributeChangedCallback?: (n: string, o: string | null, v: string | null) => void }).attributeChangedCallback;
    if (cb && ctor.observedAttributes?.includes(name)) cb.call(this, name, oldVal, null);
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn);
  }
  dispatchEvent(ev: { type: string; bubbles?: boolean; composed?: boolean; detail?: unknown }) {
    this.events.push(ev);
    for (const fn of this.listeners.get(ev.type) ?? []) fn(ev);
    if (ev.bubbles && this.parentNode) this.parentNode.dispatchEvent(ev);
    return true;
  }
  querySelector(selector: string): FakeHTMLElement | null {
    const cls = selector.startsWith('.') ? selector.slice(1) : null;
    for (const child of this.childNodes) {
      if (cls && (child.getAttribute('class') ?? '').split(/\s+/).includes(cls)) return child;
      if (!cls && child.tagName === selector.toUpperCase()) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
}

function makeBgHandle() {
  return {
    supported: true,
    field: null,
    canvas: null,
    seekable: true,
    preset: { id: 'mock', name: 'Mock', description: '', cellSize: 10, speed: 1, cursor: true, mount: () => null } as BackgroundPreset,
    update: vi.fn(),
    play: vi.fn(),
    resume: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    renderFrame: vi.fn(),
    renderFrameAt: vi.fn(),
    renderFrameIndex: vi.fn(),
    setPreset: vi.fn(),
    destroy: vi.fn(),
  };
}

function makeFieldHandle() {
  return {
    canvas: null as unknown as HTMLCanvasElement,
    ready: Promise.resolve(),
    update: vi.fn(),
    setSource: vi.fn(async () => {}),
    pointer: vi.fn(),
    redraw: vi.fn(),
    pulse: vi.fn(),
    play: vi.fn(),
    resume: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    renderFrame: vi.fn(),
    resize: vi.fn(),
    destroy: vi.fn(),
    settings: {},
  };
}

describe('asciify-engine/elements', () => {
  beforeEach(() => {
    bgMock.mockReset();
    fieldMock.mockReset();
    vi.stubGlobal('document', {
      createElement: (tag: string) => new FakeHTMLElement(tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('re-exports preloadBackground, defineAsciifyBackground, defineAsciifyField, and observed attribute lists', () => {
    expect(typeof registerAsciifyElements).toBe('function');
    expect(typeof preloadBackground).toBe('function');
    expect(typeof defineAsciifyBackground).toBe('function');
    expect(typeof defineAsciifyField).toBe('function');
    expect(typeof parseElementAttribute).toBe('function');
    for (const attr of [
      'hover-options', 'click-options', 'post', 'audio', 'look', 'texture', 'clear',
      'clear-padding', 'clear-softness', 'clear-strength', 'cpu-fallback', 'global-look',
      'depth', 'palette', 'scope', 'sample', 'glyph-order', 'preserve-drawing-buffer', 'allow-software',
    ]) {
      expect(BG_OBSERVED_ATTRIBUTES).toContain(attr);
      expect(HERO_OBSERVED_ATTRIBUTES).toContain(attr);
    }
    for (const attr of [
      'ramp', 'palette', 'dot-scale', 'mark-angle', 'cell-aspect', 'font', 'calibrate-charset',
      'hover-options', 'click-options', 'post', 'clear', 'depth', 'scope', 'sample', 'glyph-order',
      'preserve-drawing-buffer', 'allow-software',
    ]) {
      expect(FIELD_OBSERVED_ATTRIBUTES).toContain(attr);
    }
  });

  it('parseElementAttribute handles numbers, booleans, JSON objects/arrays, audio, clear, and invalid JSON cleanly', () => {
    expect(parseElementAttribute('hover-options', '{"radius":0.3,"strength":0.8}')).toEqual({
      key: 'hoverOptions',
      value: { radius: 0.3, strength: 0.8 },
    });
    expect(parseElementAttribute('click-options', '{"strength":1.2}')).toEqual({
      key: 'clickOptions',
      value: { strength: 1.2 },
    });
    expect(parseElementAttribute('post', '{"bloom":0.4,"grain":0.1}')).toEqual({
      key: 'post',
      value: { bloom: 0.4, grain: 0.1 },
    });
    expect(parseElementAttribute('look', '{"backdrop":0.25,"blend":"on"}')).toEqual({
      key: 'look',
      value: { backdrop: 0.25, blend: 'on' },
    });
    expect(parseElementAttribute('ramp', '["#000000","#f3ba32"]')).toEqual({
      key: 'ramp',
      value: ['#000000', '#f3ba32'],
    });
    expect(parseElementAttribute('palette', '{"light":"#111","dark":"#eee"}')).toEqual({
      key: 'palette',
      value: { light: '#111', dark: '#eee' },
    });
    expect(parseElementAttribute('audio', '{"bpm":128}')).toEqual({
      key: 'audio',
      value: { bpm: 128 },
    });
    expect(parseElementAttribute('audio', 'false')).toEqual({ key: 'audio', value: false });
    expect(parseElementAttribute('clear', 'false')).toEqual({ key: 'clear', value: false });
    expect(parseElementAttribute('clear', '.headline')).toEqual({ key: 'clear', value: '.headline' });
    expect(parseElementAttribute('clear', '{"x":0.1,"y":0.2}')).toEqual({ key: 'clear', value: { x: 0.1, y: 0.2 } });
    expect(parseElementAttribute('clear-padding', '16')).toEqual({ key: 'clearPadding', value: 16 });
    expect(parseElementAttribute('clear-softness', '32')).toEqual({ key: 'clearSoftness', value: 32 });
    expect(parseElementAttribute('clear-strength', '0.9')).toEqual({ key: 'clearStrength', value: 0.9 });
    expect(parseElementAttribute('cpu-fallback', 'false')).toEqual({ key: 'cpuFallback', value: false });
    expect(parseElementAttribute('global-look', '')).toEqual({ key: 'globalLook', value: true });
    expect(parseElementAttribute('depth', 'true')).toEqual({ key: 'depth', value: true });
    expect(parseElementAttribute('texture', 'letters')).toEqual({ key: 'texture', value: 'letters' });
    expect(parseElementAttribute('scope', 'subject')).toEqual({ key: 'scope', value: 'subject' });
    expect(parseElementAttribute('sample', 'shape')).toEqual({ key: 'sample', value: 'shape' });
    expect(parseElementAttribute('glyph-order', 'scatter')).toEqual({ key: 'glyphOrder', value: 'scatter' });
    expect(parseElementAttribute('dot-scale', '0.75')).toEqual({ key: 'dotScale', value: 0.75 });
    expect(parseElementAttribute('mark-angle', '45')).toEqual({ key: 'markAngle', value: 45 });
    expect(parseElementAttribute('cell-aspect', '0.62')).toEqual({ key: 'cellAspect', value: 0.62 });
    expect(parseElementAttribute('font', 'Geist Mono')).toEqual({ key: 'font', value: 'Geist Mono' });
    expect(parseElementAttribute('calibrate-charset', 'true')).toEqual({ key: 'calibrateCharset', value: true });
    expect(parseElementAttribute('preserve-drawing-buffer', '')).toEqual({ key: 'preserveDrawingBuffer', value: true });
    expect(parseElementAttribute('allow-software', 'true')).toEqual({ key: 'allowSoftware', value: true });
    // Corrupt JSON does not throw
    expect(parseElementAttribute('post', '{bad json')).toEqual({ key: 'post', value: undefined });
    expect(parseElementAttribute('palette', '{bad json')).toEqual({ key: 'palette', value: '{bad json' });
  });

  it('exposes all 9 live properties, ready Promise, and bubbling asciify-ready event on <ascii-background>, <ascii-hero>, and <ascii-field>', async () => {
    await preloadBackground('halo');
    const bgHandle = makeBgHandle();
    const fieldHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fieldHandle);

    const registry = new Map<string, CustomElementConstructor>();
    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    vi.stubGlobal('customElements', {
      define: vi.fn((name: string, ctor: CustomElementConstructor) => registry.set(name, ctor)),
      get: (name: string) => registry.get(name),
    });

    expect(registerAsciifyElements()).toBe(true);

    // 1. <ascii-background>
    const parent = new FakeHTMLElement('main');
    const bubbled: unknown[] = [];
    parent.addEventListener('asciify-ready', ev => bubbled.push(ev));

    const BgCtor = registry.get('ascii-background') as unknown as new () => AsciiBackgroundElement & FakeHTMLElement & { connectedCallback(): void; disconnectedCallback(): void };
    const bgEl = new BgCtor();
    parent.appendChild(bgEl);
    bgEl.attrs.set('preset', 'halo');
    bgEl.attrs.set('post', '{"bloom":0.5}');
    bgEl.attrs.set('hover-options', '{"radius":0.25}');
    bgEl.connectedCallback();

    const resolvedBg = await bgEl.ready;
    expect(resolvedBg).toBe(bgHandle);
    expect(bubbled).toHaveLength(1);
    expect((bubbled[0] as { type: string; bubbles: boolean; detail: { handle: unknown } }).type).toBe('asciify-ready');
    expect((bubbled[0] as { bubbles: boolean }).bubbles).toBe(true);
    expect((bubbled[0] as { detail: { handle: unknown } }).detail.handle).toBe(bgHandle);
    expect(bgMock.mock.calls[0][1]).toMatchObject({
      post: { bloom: 0.5 },
      hoverOptions: { radius: 0.25 },
    });

    // Verify all 9 previously missing live properties read & write reactively!
    const liveTests: Array<[keyof AsciiBackgroundElement, unknown]> = [
      ['scope', 'subject'],
      ['sample', 'shape'],
      ['glyphOrder', 'scatter'],
      ['brightness', 0.15],
      ['contrast', 1.25],
      ['gamma', 1.1],
      ['invert', true],
      ['saturation', 1.4],
      ['vignette', 0.3],
    ];
    for (const [prop, val] of liveTests) {
      (bgEl as unknown as Record<string, unknown>)[prop] = val;
      expect((bgEl as unknown as Record<string, unknown>)[prop]).toBe(val);
      expect(bgHandle.update).toHaveBeenCalledWith({ [prop]: val });
    }
    bgEl.disconnectedCallback();

    // 2. <ascii-hero>
    const HeroCtor = registry.get('ascii-hero') as unknown as new () => AsciiHeroElement & FakeHTMLElement & { connectedCallback(): void; disconnectedCallback(): void };
    const heroEl = new HeroCtor();
    heroEl.attrs.set('preset', 'halo');
    heroEl.connectedCallback();
    expect(await heroEl.ready).toBe(bgHandle);
    heroEl.scope = 'outside';
    heroEl.vignette = 0.4;
    expect(heroEl.scope).toBe('outside');
    expect(heroEl.vignette).toBe(0.4);
    heroEl.disconnectedCallback();

    // 3. <ascii-field>
    const FieldCtor = registry.get('ascii-field') as unknown as new () => AsciiFieldElement & FakeHTMLElement & { connectedCallback(): void; disconnectedCallback(): void };
    const fieldEl = new FieldCtor();
    fieldEl.attrs.set('scene', 'swell');
    fieldEl.attrs.set('dot-scale', '0.8');
    fieldEl.attrs.set('mark-angle', '30');
    fieldEl.attrs.set('cell-aspect', '0.6');
    fieldEl.attrs.set('font', 'monospace');
    fieldEl.attrs.set('calibrate-charset', 'true');
    fieldEl.attrs.set('ramp', '["#111","#fff"]');
    fieldEl.connectedCallback();

    expect(await fieldEl.ready).toBe(fieldHandle);
    expect(fieldMock.mock.calls[0][1]).toMatchObject({
      scene: 'swell',
      dotScale: 0.8,
      markAngle: 30,
      cellAspect: 0.6,
      font: 'monospace',
      calibrateCharset: true,
      ramp: ['#111', '#fff'],
    });
    fieldEl.brightness = 0.2;
    fieldEl.glyphOrder = 'text';
    expect(fieldHandle.update).toHaveBeenCalledWith({ brightness: 0.2 });
    expect(fieldHandle.update).toHaveBeenCalledWith({ glyphOrder: 'text' });
    fieldEl.disconnectedCallback();
  });

  it('asciify-engine/elements/auto auto-defines when customElements exists and is a safe no-op in SSR', async () => {
    // 1. SSR (customElements undefined): importing does not throw
    vi.resetModules();
    vi.stubGlobal('customElements', undefined);
    const ssrMod = await import('./elements-auto');
    expect(typeof ssrMod.registerAsciifyElements).toBe('function');
    expect(typeof ssrMod.preloadBackground).toBe('function');

    // 2. Browser: importing auto-registers all 3 elements immediately
    vi.resetModules();
    const registry = new Map<string, CustomElementConstructor>();
    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    vi.stubGlobal('customElements', {
      define: vi.fn((name: string, ctor: CustomElementConstructor) => registry.set(name, ctor)),
      get: (name: string) => registry.get(name),
    });
    await import('./elements-auto');
    expect(registry.has('ascii-background')).toBe(true);
    expect(registry.has('ascii-hero')).toBe(true);
    expect(registry.has('ascii-field')).toBe(true);
  });
});
