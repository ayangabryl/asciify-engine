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
  astroBackgroundAttrs,
  astroComponentAttrs,
  astroFieldAttrs,
  astroHeroAttrs,
  createAsciifyBinding,
  hydrateAsciifyAstro,
  initAsciifyAstro,
  isAstroPersisted,
  mountAsciifyAstro,
  mountAstroBackground,
  mountAstroField,
  mountAstroHero,
  onAstroPageLoad,
  preloadBackground,
  registerAsciifyElements,
} from './astro';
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

class FakeElement {
  tagName: string;
  style = new FakeStyle();
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  parentNode: FakeElement | FakeDocument | null = null;
  childNodes: FakeElement[] = [];
  ownerDocument: FakeDocument | null = null;
  isConnected = false;

  constructor(tag = 'div', ownerDoc: FakeDocument | null = null) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = ownerDoc;
  }

  get parentElement(): FakeElement | null {
    return this.parentNode instanceof FakeElement ? this.parentNode : null;
  }

  get children() {
    return this.childNodes;
  }

  get firstChild() {
    return this.childNodes[0] ?? null;
  }

  private propagateConnection(connected: boolean, doc: FakeDocument | null) {
    this.isConnected = connected;
    if (doc) this.ownerDocument = doc;
    for (const child of this.childNodes) {
      child.propagateConnection(connected, doc);
    }
  }

  appendChild(el: FakeElement) {
    el.remove();
    el.parentNode = this;
    this.childNodes.push(el);
    el.propagateConnection(this.isConnected, this.ownerDocument);
    return el;
  }

  prepend(el: FakeElement) {
    el.remove();
    el.parentNode = this;
    this.childNodes.unshift(el);
    el.propagateConnection(this.isConnected, this.ownerDocument);
  }

  insertBefore(el: FakeElement, before: FakeElement | null) {
    el.remove();
    el.parentNode = this;
    const i = before ? this.childNodes.indexOf(before) : -1;
    if (i < 0) this.childNodes.push(el);
    else this.childNodes.splice(i, 0, el);
    el.propagateConnection(this.isConnected, this.ownerDocument);
    return el;
  }

  removeChild(el: FakeElement) {
    el.remove();
    return el;
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this);
      this.parentNode = null;
      this.propagateConnection(false, this.ownerDocument);
    }
  }

  setAttribute(name: string, val: string) {
    this.attrs.set(name, String(val));
  }

  applyAttrs(record: Record<string, string>) {
    for (const [k, v] of Object.entries(record)) {
      this.setAttribute(k, v);
      if (k === 'style') {
        for (const decl of v.split(';')) {
          const [prop, value] = decl.split(':').map(s => s?.trim());
          if (prop && value) this.style.setProperty(prop, value);
        }
      }
    }
    return this;
  }

  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }

  hasAttribute(name: string) {
    return this.attrs.has(name);
  }

  removeAttribute(name: string) {
    this.attrs.delete(name);
  }

  matchesSingle(part: string): boolean {
    const trimmed = part.trim();
    const tagAttr = /^([a-z0-9-]+)?\[([a-z0-9-]+)\]$/i.exec(trimmed);
    if (tagAttr) {
      const [, tag, attr] = tagAttr;
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      return this.hasAttribute(attr);
    }
    if (trimmed.startsWith('.')) {
      return (this.getAttribute('class') ?? '').split(/\s+/).includes(trimmed.slice(1));
    }
    return this.tagName === trimmed.toUpperCase();
  }

  matches(selector: string): boolean {
    return selector.split(',').some(part => this.matchesSingle(part));
  }

  closest(selector: string): FakeElement | null {
    let cur: FakeElement | null = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const visit = (node: FakeElement) => {
      for (const child of node.childNodes) {
        if (child.matches(selector)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }
}

class FakeDocument {
  nodeType = 9;
  readyState: 'loading' | 'interactive' | 'complete' = 'complete';
  childNodes: FakeElement[] = [];
  body: FakeElement;
  private listeners = new Map<string, Set<EventListener>>();

  constructor() {
    this.body = new FakeElement('body', this);
    this.body.parentNode = this;
    this.body.isConnected = true;
    this.childNodes.push(this.body);
  }

  createElement(tag: string) {
    return new FakeElement(tag, this);
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const visit = (nodes: FakeElement[]) => {
      for (const node of nodes) {
        if (node.matches(selector)) out.push(node);
        visit(node.childNodes);
      }
    };
    visit(this.childNodes);
    return out;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  addEventListener(type: string, fn: EventListener) {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn);
  }

  removeEventListener(type: string, fn: EventListener) {
    this.listeners.get(type)?.delete(fn);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  dispatchEvent(type: string) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      fn({ type } as Event);
    }
  }
}

function makeBgHandle(id = 'mock') {
  return {
    supported: true,
    field: null,
    canvas: null,
    seekable: true,
    preset: { id, name: id, description: '', cellSize: 10, speed: 1, cursor: true, mount: () => null } as BackgroundPreset,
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

function makeCustomPreset(id: string): BackgroundPreset {
  return {
    id,
    name: id,
    description: `Custom ${id}`,
    cellSize: 10,
    speed: 1,
    cursor: true,
    mount: () => null,
  };
}

describe('asciify-engine/astro', () => {
  beforeEach(() => {
    bgMock.mockReset();
    fieldMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('SSR frontmatter attribute helpers emit clean data attributes, omit empty options, and safely strip non-serializable values', () => {
    vi.stubGlobal('document', undefined);

    // 1. Minimal background attrs omit data-ascii-options
    expect(astroBackgroundAttrs({ preset: 'shaderArcs' })).toEqual({
      'data-ascii-background': 'shaderArcs',
    });

    // 2. Background attrs serialize options and strip functions, symbols, circular refs, DOM-like nodes, NaN
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    const bgAttrs = astroBackgroundAttrs({
      preset: 'myCustomPreset',
      finish: 'hybrid',
      palette: ['#000000', '#f3ba32'],
      hover: 'liquid-glass',
      click: 'gold-bloom',
      speed: 1.5,
      frame: 12,
      fps: 30,
      seed: 4,
      onClick: (() => {}) as never,
      clear: ({ nodeType: 1 } as unknown as HTMLElement),
      ...({ sym: Symbol('x'), badNum: Number.NaN, circ: circular } as Record<string, unknown>),
    });
    expect(bgAttrs['data-ascii-background']).toBe('myCustomPreset');
    expect(JSON.parse(bgAttrs['data-ascii-options'])).toEqual({
      finish: 'hybrid',
      palette: ['#000000', '#f3ba32'],
      hover: 'liquid-glass',
      click: 'gold-bloom',
      speed: 1.5,
      frame: 12,
      fps: 30,
      seed: 4,
      circ: { a: 1 },
    });

    // 3. Hero attrs default to halo + stacking context style, omit data-ascii-options when empty
    expect(astroHeroAttrs()).toEqual({
      'data-ascii-hero': 'halo',
      style: 'position:relative;isolation:isolate;overflow:hidden;',
    });

    const heroAttrs = astroHeroAttrs({
      preset: 'shaderPrism',
      finish: 'silk',
      autoClear: true,
      clearSelector: '.hero-copy',
    });
    expect(heroAttrs['data-ascii-hero']).toBe('shaderPrism');
    expect(heroAttrs.style).toBe('position:relative;isolation:isolate;overflow:hidden;');
    expect(JSON.parse(heroAttrs['data-ascii-options'])).toEqual({
      finish: 'silk',
      autoClear: true,
      clearSelector: '.hero-copy',
    });

    // 4. Field attrs omit data-ascii-options when empty and serialize full typed options
    expect(astroFieldAttrs()).toEqual({ 'data-ascii-field': '' });

    const fieldAttrs = astroFieldAttrs({
      scene: 'swell',
      finish: 'mercury',
      palette: 'aurora',
      mark: 'braille',
      charset: 'blocks',
      hover: 'fluid',
      click: 'ring',
      speed: 1.2,
      cellSize: 10,
      opacity: 0.9,
      dither: 0.4,
      depth: true,
      post: { bloom: 0.5 },
      frame: 0,
      fps: 60,
      time: 0.25,
      seed: 9,
      allowSoftware: true,
      preserveDrawingBuffer: true,
    });
    expect(fieldAttrs['data-ascii-field']).toBe('');
    expect(JSON.parse(fieldAttrs['data-ascii-options'])).toMatchObject({
      scene: 'swell',
      finish: 'mercury',
      palette: 'aurora',
      mark: 'braille',
      charset: 'blocks',
      hover: 'fluid',
      click: 'ring',
      speed: 1.2,
      cellSize: 10,
      opacity: 0.9,
      dither: 0.4,
      depth: true,
      post: { bloom: 0.5 },
      frame: 0,
      fps: 60,
      time: 0.25,
      seed: 9,
      allowSoftware: true,
      preserveDrawingBuffer: true,
    });

    // 4b. Component attrs helper for declarative kit hydration
    expect(astroComponentAttrs('odometer')).toEqual({ 'data-ascii-component': 'odometer' });
    const compAttrs = astroComponentAttrs('odometer', { value: 4200, duration: 600 });
    expect(compAttrs['data-ascii-component']).toBe('odometer');
    expect(JSON.parse(compAttrs['data-ascii-options'])).toEqual({ value: 4200, duration: 600 });

    // 5. Runtime helpers are 100% SSR-safe when document is undefined
    const emptySession = hydrateAsciifyAstro();
    expect(emptySession.count).toBe(0);
    expect(emptySession.controllers.size).toBe(0);
    emptySession.destroy();

    const stopInit = initAsciifyAstro();
    expect(typeof stopInit).toBe('function');
    stopInit();

    const setupSpy = vi.fn();
    const stopPageLoad = onAstroPageLoad(setupSpy);
    expect(setupSpy).not.toHaveBeenCalled();
    stopPageLoad();
  });

  it('isAstroPersisted detects data-astro-transition-persist on self or ancestor (with or without closest)', () => {
    const doc = new FakeDocument();
    const outer = doc.createElement('div');
    outer.setAttribute('data-astro-transition-persist', 'hero-shell');
    const inner = doc.createElement('section');
    outer.appendChild(inner);
    const plain = doc.createElement('div');

    expect(isAstroPersisted(outer as unknown as Element)).toBe(true);
    expect(isAstroPersisted(inner as unknown as Element)).toBe(true);
    expect(isAstroPersisted(plain as unknown as Element)).toBe(false);
    expect(isAstroPersisted(null)).toBe(false);

    // Fallback parent traversal when closest() is absent
    const mockParent = { hasAttribute: (n: string) => n === 'data-astro-transition-persist', parentElement: null };
    const mockChild = { hasAttribute: () => false, parentElement: mockParent };
    expect(isAstroPersisted(mockChild as unknown as Element)).toBe(true);
  });

  it('hydrateAsciifyAstro mounts backgrounds, heroes, canvas & container fields, custom presets, convenience attrs, handles invalid JSON, and prevents double-mounting', async () => {
    await preloadBackground('halo');
    await preloadBackground('shaderArcs');
    const doc = new FakeDocument();
    vi.stubGlobal('document', doc);

    const bgHandle1 = makeBgHandle('customBrand');
    const heroHandle = makeBgHandle('halo');
    const bgHandle2 = makeBgHandle('shaderArcs');
    const fieldHandle1 = makeFieldHandle();
    const fieldHandle2 = makeFieldHandle();

    bgMock
      .mockReturnValueOnce(heroHandle)
      .mockReturnValueOnce(bgHandle1)
      .mockReturnValueOnce(bgHandle2);
    fieldMock
      .mockReturnValueOnce(fieldHandle1)
      .mockReturnValueOnce(fieldHandle2);

    const customBrand = makeCustomPreset('customBrand');

    // 1. Hero with autoClear foreground child + convenience attrs
    const heroEl = doc.createElement('section');
    heroEl.setAttribute('data-ascii-hero', 'halo');
    heroEl.setAttribute('data-ascii-finish', 'silk');
    heroEl.setAttribute('data-ascii-auto-clear', 'true');
    heroEl.setAttribute('data-ascii-clear-selector', '.copy');
    const copyEl = doc.createElement('div');
    copyEl.setAttribute('class', 'copy');
    heroEl.appendChild(copyEl);
    doc.body.appendChild(heroEl);

    // 2. Background using custom preset from options.presets + typed astroBackgroundAttrs
    const bgEl1 = doc.createElement('div').applyAttrs(
      astroBackgroundAttrs({ preset: 'customBrand', finish: 'hybrid', speed: 1.5, frame: 5, fps: 30 }),
    );
    doc.body.appendChild(bgEl1);

    // 3. Background with invalid JSON in data-ascii-options + valid convenience attributes
    const bgEl2 = doc.createElement('div');
    bgEl2.setAttribute('data-ascii-background', 'shaderArcs');
    bgEl2.setAttribute('data-ascii-options', '{broken json');
    bgEl2.setAttribute('data-ascii-finish', 'mercury');
    bgEl2.setAttribute('data-ascii-palette', '["#000000","#ffffff"]');
    bgEl2.setAttribute('data-ascii-mark', 'braille');
    bgEl2.setAttribute('data-ascii-charset', 'blocks');
    bgEl2.setAttribute('data-ascii-hover', 'liquid-glass');
    bgEl2.setAttribute('data-ascii-click', 'gold-bloom');
    bgEl2.setAttribute('data-ascii-speed', '1.8');
    bgEl2.setAttribute('data-ascii-clear-padding', '14');
    bgEl2.setAttribute('data-ascii-clear-softness', '32');
    bgEl2.setAttribute('data-ascii-clear-strength', '0.85');
    bgEl2.setAttribute('data-ascii-cpu-fallback', 'false');
    bgEl2.setAttribute('data-ascii-global-look', 'true');
    bgEl2.setAttribute('data-ascii-audio', '{"bpm":120}');
    bgEl2.setAttribute('data-ascii-look', '{"backdrop":0.2}');
    bgEl2.setAttribute('data-ascii-texture', 'letters');
    bgEl2.setAttribute('data-ascii-cell-size', '12');
    bgEl2.setAttribute('data-ascii-frame', '4');
    bgEl2.setAttribute('data-ascii-fps', '60');
    bgEl2.setAttribute('data-ascii-time', '0.5');
    bgEl2.setAttribute('data-ascii-seed', '11');
    bgEl2.setAttribute('data-ascii-allow-software', 'true');
    bgEl2.setAttribute('data-ascii-preserve-drawing-buffer', 'true');
    doc.body.appendChild(bgEl2);

    // 4. Direct <canvas data-ascii-field> with expanded convenience attributes
    const canvasFieldEl = doc.createElement('canvas').applyAttrs(
      astroFieldAttrs({ scene: 'swell', finish: 'hybrid', palette: 'aurora', hover: 'lantern' }),
    );
    canvasFieldEl.setAttribute('data-ascii-dot-scale', '0.75');
    canvasFieldEl.setAttribute('data-ascii-mark-angle', '45');
    canvasFieldEl.setAttribute('data-ascii-cell-aspect', '0.6');
    canvasFieldEl.setAttribute('data-ascii-font', 'Geist Mono');
    canvasFieldEl.setAttribute('data-ascii-font-weight', '600');
    canvasFieldEl.setAttribute('data-ascii-glyph-scale', '0.9');
    canvasFieldEl.setAttribute('data-ascii-levels', 'auto');
    canvasFieldEl.setAttribute('data-ascii-blend', 'on');
    canvasFieldEl.setAttribute('data-ascii-shade', '0.3');
    canvasFieldEl.setAttribute('data-ascii-backdrop', '0.15');
    canvasFieldEl.setAttribute('data-ascii-background', '#000000');
    canvasFieldEl.setAttribute('data-ascii-ramp', '["#000","#fff"]');
    canvasFieldEl.setAttribute('data-ascii-calibrate-charset', 'true');
    canvasFieldEl.setAttribute('data-ascii-respect-reduced-motion', 'false');
    canvasFieldEl.setAttribute('data-ascii-max-pixel-ratio', '2');
    doc.body.appendChild(canvasFieldEl);

    // 5. Container <div data-ascii-field> (creates internal owned full-bleed <canvas>)
    const divFieldEl = doc.createElement('div').applyAttrs(
      astroFieldAttrs({ scene: 'orb', mark: 'octant' }),
    );
    doc.body.appendChild(divFieldEl);

    const onMount = vi.fn();
    const onError = vi.fn();

    const session = hydrateAsciifyAstro(doc as unknown as Document, {
      presets: { customBrand },
      onMount,
      onError,
    });

    expect(session.count).toBe(5);
    expect(bgMock).toHaveBeenCalledTimes(3);
    expect(fieldMock).toHaveBeenCalledTimes(2);
    expect(onMount).toHaveBeenCalledTimes(5);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][1]).toBe(bgEl2);

    // Verify Hero got autoClear target
    expect(bgMock.mock.calls[0][0]).toBe(heroEl);
    expect(bgMock.mock.calls[0][1]).toMatchObject({ finish: 'silk', clear: copyEl });

    // Verify Custom preset object resolved (not string name)
    expect(bgMock.mock.calls[1][0]).toBe(bgEl1);
    expect(bgMock.mock.calls[1][1]).toMatchObject({
      preset: customBrand,
      finish: 'hybrid',
      speed: 1.5,
      frame: 5,
      fps: 30,
    });

    // Verify invalid JSON fell back to {} while expanded convenience attrs still parsed cleanly
    expect(bgMock.mock.calls[2][0]).toBe(bgEl2);
    expect(bgMock.mock.calls[2][1]).toMatchObject({
      finish: 'mercury',
      palette: ['#000000', '#ffffff'],
      mark: 'braille',
      charset: 'blocks',
      hover: 'liquid-glass',
      click: 'gold-bloom',
      speed: 1.8,
      clearPadding: 14,
      clearSoftness: 32,
      clearStrength: 0.85,
      cpuFallback: false,
      globalLook: true,
      audio: { bpm: 120 },
      look: { backdrop: 0.2 },
      texture: 'letters',
      cellSize: 12,
      frame: 4,
      fps: 60,
      time: 0.5,
      seed: 11,
      allowSoftware: true,
      preserveDrawingBuffer: true,
    });

    // Verify direct <canvas> mounted without child canvas and parsed expanded field convenience attrs
    expect(fieldMock.mock.calls[0][0]).toBe(canvasFieldEl);
    expect(canvasFieldEl.childNodes).toHaveLength(0);
    expect(fieldMock.mock.calls[0][1]).toMatchObject({
      scene: 'swell',
      finish: 'hybrid',
      hover: 'lantern',
      dotScale: 0.75,
      markAngle: 45,
      cellAspect: 0.6,
      font: 'Geist Mono',
      fontWeight: 600,
      glyphScale: 0.9,
      levels: 'auto',
      blend: 'on',
      shade: 0.3,
      backdrop: 0.15,
      background: '#000000',
      ramp: ['#000', '#fff'],
      calibrateCharset: true,
      respectReducedMotion: false,
      maxPixelRatio: 2,
    });

    // Verify container <div> created an internal full-bleed <canvas> and set position: relative
    expect(divFieldEl.style.position).toBe('relative');
    expect(divFieldEl.childNodes).toHaveLength(1);
    expect(divFieldEl.childNodes[0].tagName).toBe('CANVAS');
    expect(fieldMock.mock.calls[1][0]).toBe(divFieldEl.childNodes[0]);

    // Calling hydrateAsciifyAstro() a second time MUST NOT double-mount active elements!
    const secondSession = hydrateAsciifyAstro(doc as unknown as Document, { presets: { customBrand } });
    expect(secondSession.count).toBe(0);
    expect(bgMock).toHaveBeenCalledTimes(3);
    expect(fieldMock).toHaveBeenCalledTimes(2);

    // Destroy cleans up handles, removes owned canvas, restores inline position, and does NOT re-fire onMount
    session.destroy();
    expect(session.count).toBe(0);
    expect(heroHandle.destroy).toHaveBeenCalledTimes(1);
    expect(bgHandle1.destroy).toHaveBeenCalledTimes(1);
    expect(bgHandle2.destroy).toHaveBeenCalledTimes(1);
    expect(fieldHandle1.destroy).toHaveBeenCalledTimes(1);
    expect(fieldHandle2.destroy).toHaveBeenCalledTimes(1);
    expect(divFieldEl.childNodes).toHaveLength(0);
    expect(divFieldEl.style.position).toBe('');
    expect(onMount).toHaveBeenCalledTimes(5);
  });

  it('initAsciifyAstro is idempotent per Document, preserves transition:persist across View Transitions swaps, tears down normal & dropped elements, and cleans up listeners', async () => {
    await preloadBackground('halo');
    const doc = new FakeDocument();
    vi.stubGlobal('document', doc);

    const registry = new Map<string, CustomElementConstructor>();
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('customElements', {
      define: vi.fn((name: string, ctor: CustomElementConstructor) => registry.set(name, ctor)),
      get: (name: string) => registry.get(name),
    });

    const normalHandle = makeBgHandle('normal');
    const persistedHandle = makeBgHandle('persisted');
    const page2FieldHandle = makeFieldHandle();
    const customPresetHandle = makeBgHandle('brandWave');

    bgMock
      .mockReturnValueOnce(persistedHandle)
      .mockReturnValueOnce(normalHandle)
      .mockReturnValueOnce(customPresetHandle);
    fieldMock.mockReturnValueOnce(page2FieldHandle);

    // Page 1: one transition:persist hero + one normal background
    const persistedHero = doc.createElement('section').applyAttrs(astroHeroAttrs({ preset: 'halo' }));
    persistedHero.setAttribute('data-astro-transition-persist', 'main-hero');
    const normalBg = doc.createElement('div').applyAttrs(astroBackgroundAttrs({ preset: 'halo' }));
    doc.body.appendChild(persistedHero);
    doc.body.appendChild(normalBg);

    // Call initAsciifyAstro 5 times (simulating 5 components/layouts calling it!)
    const brandWave = makeCustomPreset('brandWave');
    const stop1 = initAsciifyAstro();
    const stop2 = initAsciifyAstro({ presets: { brandWave } });
    const stop3 = initAsciifyAstro({ registerElements: true });
    const stop4 = initAsciifyAstro();
    const stop5 = initAsciifyAstro();

    // Strictly ONE listener pair on document despite 5 registrations!
    expect(doc.listenerCount('astro:before-swap')).toBe(1);
    expect(doc.listenerCount('astro:page-load')).toBe(1);
    expect(bgMock).toHaveBeenCalledTimes(2);
    expect(registry.has('ascii-background')).toBe(true);
    expect(registry.has('ascii-hero')).toBe(true);
    expect(registry.has('ascii-field')).toBe(true);

    // Astro initial page-load fires right after boot -> zero double-mount!
    doc.dispatchEvent('astro:page-load');
    expect(bgMock).toHaveBeenCalledTimes(2);

    // Navigate Page 1 -> Page 2: astro:before-swap destroys normalBg, keeps persistedHero alive!
    doc.dispatchEvent('astro:before-swap');
    expect(normalHandle.destroy).toHaveBeenCalledTimes(1);
    expect(persistedHandle.destroy).not.toHaveBeenCalled();

    // DOM swaps to Page 2: remove normalBg, keep persistedHero, add Page 2 field + custom preset background
    normalBg.remove();
    const page2Canvas = doc.createElement('canvas').applyAttrs(astroFieldAttrs({ scene: 'caustics' }));
    const page2CustomBg = doc.createElement('div').applyAttrs(astroBackgroundAttrs({ preset: 'brandWave' }));
    doc.body.appendChild(page2Canvas);
    doc.body.appendChild(page2CustomBg);

    // astro:page-load mounts Page 2 elements using merged presets while NEVER double-mounting persistedHero!
    doc.dispatchEvent('astro:page-load');
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(bgMock).toHaveBeenCalledTimes(3);
    expect(bgMock.mock.calls[2][1].preset).toBe(brandWave);
    expect(persistedHandle.destroy).not.toHaveBeenCalled();

    // Navigate Page 2 -> Page 3 where persistedHero is dropped from DOM!
    doc.dispatchEvent('astro:before-swap');
    expect(page2FieldHandle.destroy).toHaveBeenCalledTimes(1);
    expect(customPresetHandle.destroy).toHaveBeenCalledTimes(1);
    expect(persistedHandle.destroy).not.toHaveBeenCalled();

    page2Canvas.remove();
    page2CustomBg.remove();
    persistedHero.remove(); // Page 3 does not contain the persisted hero

    // astro:page-load prunes the disconnected persistedHero with zero WebGL2 leak!
    doc.dispatchEvent('astro:page-load');
    expect(persistedHandle.destroy).toHaveBeenCalledTimes(1);

    // Unsubscribing callers 1..4 keeps listeners active until last caller (5) unsubscribes
    stop1();
    stop2();
    stop3();
    stop4();
    expect(doc.listenerCount('astro:before-swap')).toBe(1);
    expect(doc.listenerCount('astro:page-load')).toBe(1);

    stop5();
    expect(doc.listenerCount('astro:before-swap')).toBe(0);
    expect(doc.listenerCount('astro:page-load')).toBe(0);
  });

  it('initAsciifyAstro defers hydration until DOMContentLoaded when document.readyState === "loading"', async () => {
    await preloadBackground('halo');
    const doc = new FakeDocument();
    doc.readyState = 'loading';
    vi.stubGlobal('document', doc);

    const handle = makeBgHandle();
    bgMock.mockReturnValue(handle);

    const bgEl = doc.createElement('div').applyAttrs(astroBackgroundAttrs({ preset: 'halo' }));
    doc.body.appendChild(bgEl);

    const stop = initAsciifyAstro();
    expect(bgMock).not.toHaveBeenCalled();
    expect(doc.listenerCount('DOMContentLoaded')).toBe(1);

    doc.readyState = 'interactive';
    doc.dispatchEvent('DOMContentLoaded');
    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount('DOMContentLoaded')).toBe(0);

    stop();
    expect(handle.destroy).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount('astro:before-swap')).toBe(0);
    expect(doc.listenerCount('astro:page-load')).toBe(0);
  });

  it('onAstroPageLoad handles loading state, astro:before-swap cleanup, astro:page-load re-run, and full unsubscribe', () => {
    const doc = new FakeDocument();
    doc.readyState = 'loading';
    vi.stubGlobal('document', doc);

    const cleanups: ReturnType<typeof vi.fn>[] = [];
    const setup = vi.fn(() => {
      const cleanup = vi.fn();
      cleanups.push(cleanup);
      return cleanup;
    });

    const stop = onAstroPageLoad(setup);
    expect(setup).not.toHaveBeenCalled();

    doc.readyState = 'complete';
    doc.dispatchEvent('DOMContentLoaded');
    expect(setup).toHaveBeenCalledTimes(1);
    expect(setup).toHaveBeenLastCalledWith(doc);

    // Swap tears down first setup cleanly
    doc.dispatchEvent('astro:before-swap');
    expect(cleanups[0]).toHaveBeenCalledTimes(1);

    // Next page-load runs setup again
    doc.dispatchEvent('astro:page-load');
    expect(setup).toHaveBeenCalledTimes(2);
    expect(cleanups[1]).not.toHaveBeenCalled();

    // Unsubscribe runs active cleanup and removes all listeners
    stop();
    expect(cleanups[1]).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount('astro:before-swap')).toBe(0);
    expect(doc.listenerCount('astro:page-load')).toBe(0);
    expect(doc.listenerCount('DOMContentLoaded')).toBe(0);

    // Subsequent events do nothing
    doc.dispatchEvent('astro:page-load');
    expect(setup).toHaveBeenCalledTimes(2);
  });

  it('imperative View-Transitions-safe mounts auto-destroy on astro:before-swap, respect persist/autoDestroyOnSwap, and clean up listeners on manual destroy', async () => {
    await preloadBackground('halo');
    const doc = new FakeDocument();
    vi.stubGlobal('document', doc);

    // 1. mountAstroBackground: auto-destroys on astro:before-swap and strips lifecycle flags
    const bgHandle = makeBgHandle();
    bgMock.mockReturnValueOnce(bgHandle);
    const bgEl = doc.createElement('div');
    doc.body.appendChild(bgEl);

    const bgCtrl = mountAstroBackground(bgEl as unknown as HTMLElement, {
      preset: 'halo',
      finish: 'hybrid',
      frame: 0,
      fps: 30,
    });
    expect(bgCtrl.handle).toBe(bgHandle);
    expect(bgMock.mock.calls[0][1]).not.toHaveProperty('autoDestroyOnSwap');
    expect(bgMock.mock.calls[0][1]).not.toHaveProperty('persist');
    expect(doc.listenerCount('astro:before-swap')).toBe(1);

    bgCtrl.seek(1.5);
    expect(bgHandle.seek).toHaveBeenCalledWith(1.5);
    bgCtrl.renderFrame(2.0);
    expect(bgHandle.renderFrame).toHaveBeenCalledWith(2.0);

    doc.dispatchEvent('astro:before-swap');
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount('astro:before-swap')).toBe(0);

    // 2. mountAstroHero with persist: true survives astro:before-swap without attaching listener
    const heroHandle = makeBgHandle();
    bgMock.mockReturnValueOnce(heroHandle);
    const heroEl = doc.createElement('section');
    doc.body.appendChild(heroEl);

    const heroCtrl = mountAstroHero(heroEl as unknown as HTMLElement, { preset: 'halo', persist: true });
    expect(doc.listenerCount('astro:before-swap')).toBe(0);
    doc.dispatchEvent('astro:before-swap');
    expect(heroHandle.destroy).not.toHaveBeenCalled();
    heroCtrl.destroy();
    expect(heroHandle.destroy).toHaveBeenCalledTimes(1);

    // 3. mountAstroField removes its astro:before-swap listener cleanly on manual destroy
    const fHandle = makeFieldHandle();
    fieldMock.mockReturnValueOnce(fHandle);
    const canvas = doc.createElement('canvas');
    doc.body.appendChild(canvas);

    const fieldCtrl = mountAstroField(canvas as unknown as HTMLCanvasElement, { scene: 'swell' });
    expect(doc.listenerCount('astro:before-swap')).toBe(1);
    fieldCtrl.destroy();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount('astro:before-swap')).toBe(0);

    // 4. mountAsciifyAstro with custom kit mount respects data-astro-transition-persist and autoDestroyOnSwap
    const kitHandle1 = { update: vi.fn(), seek: vi.fn(), renderFrame: vi.fn(), destroy: vi.fn() };
    const kitMount = vi.fn(() => kitHandle1);
    const kitEl1 = doc.createElement('div');
    doc.body.appendChild(kitEl1);

    const kitCtrl1 = mountAsciifyAstro(kitEl1 as unknown as HTMLElement, kitMount, { value: 42 });
    expect(kitCtrl1.handle).toBe(kitHandle1);
    expect(doc.listenerCount('astro:before-swap')).toBe(1);
    doc.dispatchEvent('astro:before-swap');
    expect(kitHandle1.destroy).toHaveBeenCalledTimes(1);
    expect(doc.listenerCount('astro:before-swap')).toBe(0);

    // With autoDestroyOnSwap: false -> stays alive across swap
    const kitHandle2 = { update: vi.fn(), destroy: vi.fn() };
    const kitEl2 = doc.createElement('div');
    doc.body.appendChild(kitEl2);
    const kitCtrl2 = mountAsciifyAstro(kitEl2 as unknown as HTMLElement, () => kitHandle2, {
      value: 99,
      autoDestroyOnSwap: false,
    });
    expect(doc.listenerCount('astro:before-swap')).toBe(0);
    doc.dispatchEvent('astro:before-swap');
    expect(kitHandle2.destroy).not.toHaveBeenCalled();
    kitCtrl2.destroy();
    expect(kitHandle2.destroy).toHaveBeenCalledTimes(1);

    // Re-exports check
    expect(typeof registerAsciifyElements).toBe('function');
    expect(typeof preloadBackground).toBe('function');
    expect(typeof createAsciifyBinding).toBe('function');

    // 5. Declarative [data-ascii-component] hydration via astroComponentAttrs + initAsciifyAstro({ components })
    const odoHandle = { update: vi.fn(), destroy: vi.fn() };
    const odometerMount = vi.fn((_el: HTMLElement, _opts: Record<string, unknown>) => odoHandle);
    const odoEl = doc.createElement('span').applyAttrs(astroComponentAttrs('odometer', { value: 4200 }));
    doc.body.appendChild(odoEl);
    const stopComp = initAsciifyAstro({ root: doc as unknown as Document, components: { odometer: odometerMount } });
    expect(odometerMount).toHaveBeenCalledTimes(1);
    expect(odometerMount.mock.calls[0][0]).toBe(odoEl);
    expect(odometerMount.mock.calls[0][1]).toEqual({ value: 4200 });
    doc.dispatchEvent('astro:before-swap');
    expect(odoHandle.destroy).toHaveBeenCalledTimes(1);
    stopComp();
  });
});
