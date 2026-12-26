import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { bgMock, fieldMock, MiniElement, resetBody } = vi.hoisted(() => {
  class MiniStyle {
    [key: string]: unknown;
    private map = new Map<string, string>();
    setProperty(name: string, val: string) {
      this.map.set(name, String(val));
      this[name] = String(val);
    }
    getPropertyValue(name: string) {
      return this.map.get(name) ?? (typeof this[name] === 'string' ? (this[name] as string) : '');
    }
    removeProperty(name: string) {
      this.map.delete(name);
      delete this[name];
    }
    get cssText() {
      return [...this.map.entries()].map(([k, v]) => `${k}:${v}`).join(';');
    }
    set cssText(val: string) {
      this.map.clear();
      for (const part of String(val).split(';')) {
        const [k, ...rest] = part.split(':');
        if (k && rest.length) this.setProperty(k.trim(), rest.join(':').trim());
      }
    }
  }

  class MiniNode {
    parentNode: MiniElement | null = null;
    childNodes: MiniNode[] = [];
    data = '';
    constructor(public nodeType: number) {}
    get parentElement(): MiniElement | null {
      return this.parentNode;
    }
    get firstChild(): MiniNode | null {
      return this.childNodes[0] ?? null;
    }
    get nextSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get textContent(): string {
      if (this.nodeType === 3 || this.nodeType === 8) return this.data;
      return this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(val: string) {
      if (this.nodeType === 3 || this.nodeType === 8) {
        this.data = String(val);
      } else {
        for (const c of this.childNodes) c.parentNode = null;
        this.childNodes = val
          ? [Object.assign(new MiniNode(3), { data: String(val), parentNode: this as unknown as MiniElement })]
          : [];
      }
    }
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    }
  }

  class MiniElement extends MiniNode {
    tagName: string;
    style = new MiniStyle();
    dataset: Record<string, string> = {};
    attrs = new Map<string, string>();
    listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    constructor(tag: string) {
      super(1);
      this.tagName = tag.toUpperCase();
    }
    get children(): MiniElement[] {
      return this.childNodes.filter((n): n is MiniElement => n.nodeType === 1);
    }
    get className(): string {
      return this.attrs.get('class') ?? '';
    }
    set className(val: string) {
      this.attrs.set('class', String(val));
    }
    appendChild<T extends MiniNode>(node: T): T {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      this.childNodes.push(node);
      return node;
    }
    prepend<T extends MiniNode>(node: T) {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      this.childNodes.unshift(node);
    }
    insertBefore<T extends MiniNode>(node: T, anchor: MiniNode | null): T {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      const idx = anchor ? this.childNodes.indexOf(anchor) : -1;
      if (idx < 0) this.childNodes.push(node);
      else this.childNodes.splice(idx, 0, node);
      return node;
    }
    replaceChild<T extends MiniNode>(next: MiniNode, prev: T): T {
      const idx = this.childNodes.indexOf(prev);
      if (idx >= 0) {
        prev.parentNode = null;
        next.parentNode = this;
        this.childNodes[idx] = next;
      }
      return prev;
    }
    removeChild<T extends MiniNode>(node: T): T {
      const idx = this.childNodes.indexOf(node);
      if (idx >= 0) this.childNodes.splice(idx, 1);
      node.parentNode = null;
      return node;
    }
    setAttribute(name: string, val: string) {
      this.attrs.set(name, String(val));
    }
    getAttribute(name: string) {
      return this.attrs.get(name) ?? null;
    }
    removeAttribute(name: string) {
      this.attrs.delete(name);
    }
    hasAttribute(name: string) {
      return this.attrs.has(name);
    }
    addEventListener(type: string, fn: (...args: unknown[]) => void) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(fn);
    }
    removeEventListener(type: string, fn: (...args: unknown[]) => void) {
      this.listeners.get(type)?.delete(fn);
    }
    querySelector(selector: string): MiniElement | null {
      const cls = selector.startsWith('.') ? selector.slice(1) : null;
      for (const child of this.children) {
        if (cls && (child.getAttribute('class') ?? '').split(/\s+/).includes(cls)) return child;
        if (!cls && child.tagName === selector.toUpperCase()) return child;
        const nested = child.querySelector(selector);
        if (nested) return nested;
      }
      return null;
    }
  }

  const root = new MiniElement('html');
  const body = new MiniElement('body');
  root.appendChild(body);
  const doc = {
    documentElement: root,
    body,
    createElement: (tag: string) => new MiniElement(tag),
    createElementNS: (_ns: string, tag: string) => new MiniElement(tag),
    createTextNode: (text: string) => Object.assign(new MiniNode(3), { data: String(text) }),
    createComment: (text: string) => Object.assign(new MiniNode(8), { data: String(text) }),
    querySelector: () => null,
    addEventListener: () => {},
  };
  const g = globalThis as Record<string, unknown>;
  g.document = doc;
  g.window = { document: doc };
  g.HTMLElement = MiniElement;
  g.Element = MiniElement;
  g.Node = MiniNode;

  return {
    bgMock: vi.fn(),
    fieldMock: vi.fn(),
    MiniElement,
    resetBody() {
      body.textContent = '';
    },
  };
});

// Use real Solid client reactive runtime in Node tests (Solid's package `node` condition otherwise points to SSR no-op effects).
// @ts-expect-error internal dist subpath without .d.ts
vi.mock('solid-js', () => import('solid-js/dist/solid.js'));
// @ts-expect-error internal dist subpath without .d.ts
vi.mock('solid-js/web', () => import('solid-js/web/dist/web.js'));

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

import { createRoot, createSignal } from 'solid-js';
import {
  Asciify,
  AsciiBackground,
  AsciiField,
  AsciiHero,
  BG_OPTION_KEYS,
  FIELD_OPTION_KEYS,
  asciiBackground,
  asciiField,
  asciiHero,
  asciify,
  createAsciiBackground,
  createAsciiField,
  createAsciify,
  createAsciifyBinding,
  createAsciifyComponent,
  invokeRenderFrame,
  preloadBackground,
} from './solid';
import type { BackgroundPreset } from './backgrounds';
import { getCachedBackground } from './video';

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

describe('asciify-engine/solid', () => {
  beforeEach(() => {
    bgMock.mockReset();
    fieldMock.mockReset();
    resetBody();
  });

  afterEach(() => {
    resetBody();
  });

  it('exposes reactive primitives, directives, components, factory, binding, and option key sets', () => {
    expect(typeof createAsciify).toBe('function');
    expect(typeof createAsciiBackground).toBe('function');
    expect(typeof createAsciiField).toBe('function');
    expect(typeof asciiBackground).toBe('function');
    expect(typeof asciiHero).toBe('function');
    expect(typeof asciiField).toBe('function');
    expect(typeof asciify).toBe('function');
    expect(typeof AsciiBackground).toBe('function');
    expect(typeof AsciiHero).toBe('function');
    expect(typeof AsciiField).toBe('function');
    expect(typeof Asciify).toBe('function');
    expect(typeof createAsciifyComponent).toBe('function');
    expect(typeof createAsciifyBinding).toBe('function');
    expect(typeof invokeRenderFrame).toBe('function');
    expect(typeof preloadBackground).toBe('function');
    for (const key of ['time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer']) {
      expect(BG_OPTION_KEYS.has(key)).toBe(true);
      expect(FIELD_OPTION_KEYS.has(key)).toBe(true);
    }
  });

  it('createAsciify, createAsciiBackground, and createAsciiField react to Solid signals, seek deterministically, and clean up on dispose', async () => {
    const preloaded = await preloadBackground('halo');
    expect(getCachedBackground('halo')).toBe(preloaded);

    const bgHandle = makeBgHandle();
    const fHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    const customHandle = { update: vi.fn(), seek: vi.fn(), renderFrame: vi.fn(), destroy: vi.fn() };
    const customMount = vi.fn(() => customHandle);

    let dispose!: () => void;
    let setFrame!: (n: number) => void;
    let setFinish!: (f: 'hybrid' | 'mercury') => void;
    let bgApi!: ReturnType<typeof createAsciiBackground>;
    let fieldApi!: ReturnType<typeof createAsciiField>;
    let genericApi!: ReturnType<typeof createAsciify>;

    createRoot(d => {
      dispose = d;
      const [frame, _setFrame] = createSignal(0);
      const [finish, _setFinish] = createSignal<'hybrid' | 'mercury'>('hybrid');
      setFrame = _setFrame;
      setFinish = _setFinish;

      bgApi = createAsciiBackground(() => ({ preset: 'halo', finish: finish(), frame: frame(), fps: 30, seed: 7 }));
      fieldApi = createAsciiField(() => ({ scene: 'swell', frame: frame(), fps: 30 }));
      genericApi = createAsciify(customMount, () => ({ value: 1, frame: frame(), fps: 30 }));

      bgApi.ref(new MiniElement('div') as unknown as HTMLDivElement);
      fieldApi.ref(new MiniElement('canvas') as unknown as HTMLCanvasElement);
      genericApi.ref(new MiniElement('span') as unknown as HTMLElement);
    });

    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(bgMock.mock.calls[0][1]).toMatchObject({ preset: preloaded, finish: 'hybrid', frame: 0, fps: 30, seed: 7 });
    expect(bgApi.handle()).toBe(bgHandle);
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(fieldApi.handle()).toBe(fHandle);
    expect(customMount).toHaveBeenCalledTimes(1);
    expect(genericApi.handle()).toBe(customHandle);

    // Deterministic frame update hits seek() synchronously without redundant update()
    setFrame(15);
    expect(bgHandle.seek).toHaveBeenCalledWith(0.5);
    expect(bgHandle.update).not.toHaveBeenCalled();
    expect(fHandle.seek).toHaveBeenCalledWith(0.5);
    expect(fHandle.update).not.toHaveBeenCalled();
    expect(customHandle.seek).toHaveBeenCalledWith(0.5);
    expect(customHandle.update).not.toHaveBeenCalled();

    // Non-clock signal triggers update()
    setFinish('mercury');
    expect(bgHandle.update).toHaveBeenCalledWith({ finish: 'mercury' });

    // Imperative seek & renderFrame
    bgApi.seek(1.75);
    expect(bgHandle.seek).toHaveBeenCalledWith(1.75);
    bgApi.renderFrame(2.0);
    expect(bgHandle.renderFrame).toHaveBeenCalledWith(2.0);
    fieldApi.renderFrame(1.5);
    expect(fHandle.renderFrame).toHaveBeenCalledWith(1.5);

    // Clean disposal destroys every handle and resets handle signals to null
    dispose();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(customHandle.destroy).toHaveBeenCalledTimes(1);
    expect(bgApi.handle()).toBeNull();
    expect(fieldApi.handle()).toBeNull();
    expect(genericApi.handle()).toBeNull();
  });

  it('Solid directives (asciiBackground, asciiHero, asciiField, asciify) work with reactive accessors, tuple syntax, autoClear, and cleanup', async () => {
    await preloadBackground('shaderArcs');
    const bgHandle = makeBgHandle();
    const fHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    const kitHandle = { update: vi.fn(), seek: vi.fn(), destroy: vi.fn() };
    const kitMount = vi.fn(() => kitHandle);

    const bgEl = new MiniElement('div');
    const heroEl = new MiniElement('section');
    heroEl.style.position = 'static';
    const copyEl = new MiniElement('div');
    copyEl.setAttribute('class', 'copy');
    heroEl.appendChild(copyEl);
    const canvasEl = new MiniElement('canvas');
    const kitEl = new MiniElement('span');

    let dispose!: () => void;
    let setFrame!: (n: number) => void;
    let setSource!: (s: string | undefined) => void;
    let setCount!: (n: number) => void;

    createRoot(d => {
      dispose = d;
      const [frame, _setFrame] = createSignal(0);
      const [source, _setSource] = createSignal<string | undefined>(undefined);
      const [count, _setCount] = createSignal(10);
      setFrame = _setFrame;
      setSource = _setSource;
      setCount = _setCount;

      asciiBackground(bgEl as unknown as HTMLElement, () => ({ preset: 'shaderArcs', finish: 'hybrid', frame: frame(), fps: 30 }));
      asciiHero(heroEl as unknown as HTMLElement, () => ({ preset: 'shaderArcs', source: source(), clearSelector: '.copy', finish: 'silk' }));
      asciiField(canvasEl as unknown as HTMLCanvasElement, () => ({ scene: 'swell', frame: frame(), fps: 30 }));
      // Tuple directive form: use:asciify={[mount, opts]}
      asciify(kitEl as unknown as HTMLElement, () => [kitMount, { value: count() }] as const);
    });

    expect(bgMock).toHaveBeenCalledTimes(2);
    expect(bgMock.mock.calls[1][1].clear).toBe(copyEl);
    expect(heroEl.style.position).toBe('relative');
    expect(heroEl.style.isolation).toBe('isolate');
    expect(heroEl.style.overflow).toBe('hidden');
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(kitMount).toHaveBeenCalledTimes(1);

    setFrame(30);
    expect(bgHandle.seek).toHaveBeenCalledWith(1);
    expect(fHandle.seek).toHaveBeenCalledWith(1);

    setCount(42);
    expect(kitHandle.update).toHaveBeenCalledWith({ value: 42 });

    // Switch asciiHero from preset -> source mode
    setSource('/reel.mp4');
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fieldMock).toHaveBeenCalledTimes(2);
    expect(heroEl.childNodes[0]).toBeInstanceOf(MiniElement);
    expect((heroEl.childNodes[0] as InstanceType<typeof MiniElement>).tagName).toBe('CANVAS');

    // Clean unmount destroys everything and restores hero inline styles
    dispose();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(2);
    expect(fHandle.destroy).toHaveBeenCalledTimes(2);
    expect(kitHandle.destroy).toHaveBeenCalledTimes(1);
    expect(heroEl.style.position).toBe('static');
    expect(heroEl.style.isolation).toBe('');
    expect(heroEl.style.overflow).toBe('');
  });

  it('drop-in components (AsciiBackground, AsciiHero, AsciiField, Asciify, createAsciifyComponent) mount cleanly without leaking engine props to DOM', async () => {
    await preloadBackground('halo');
    const bgHandle = makeBgHandle();
    const fHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    const customDestroy = vi.fn();
    const customMount = vi.fn(() => ({ update: vi.fn(), destroy: customDestroy }));
    const AsciiOdometer = createAsciifyComponent(customMount, 'span');

    let dispose!: () => void;
    let bgNode!: InstanceType<typeof MiniElement>;
    let fieldNode!: InstanceType<typeof MiniElement>;
    let heroNode!: InstanceType<typeof MiniElement>;
    let wrappedNode!: InstanceType<typeof MiniElement>;

    createRoot(d => {
      dispose = d;
      bgNode = (AsciiBackground({
        preset: 'halo',
        finish: 'hybrid',
        hover: 'liquid-glass',
        allowSoftware: true,
        preserveDrawingBuffer: true,
        class: 'bg-host',
      }) as unknown as () => InstanceType<typeof MiniElement>)();

      fieldNode = (AsciiField({
        scene: 'swell',
        calibrateCharset: true,
        class: 'field-canvas',
      }) as unknown as () => InstanceType<typeof MiniElement>)();

      heroNode = (AsciiHero({
        preset: 'halo',
        finish: 'silk',
        autoClear: true,
        class: 'hero-sec',
        children: 'Built for speed.',
      }) as unknown as () => InstanceType<typeof MiniElement>)();

      wrappedNode = (AsciiOdometer({
        options: { value: 99 },
        class: 'odo',
      }) as unknown as () => InstanceType<typeof MiniElement>)();
    });

    expect(bgNode.tagName).toBe('DIV');
    expect(bgNode.getAttribute('class')).toBe('bg-host');
    expect(bgNode.hasAttribute('allowSoftware')).toBe(false);
    expect(bgNode.hasAttribute('finish')).toBe(false);

    expect(fieldNode.tagName).toBe('CANVAS');
    expect(fieldNode.getAttribute('class')).toBe('field-canvas');
    expect(fieldNode.hasAttribute('calibrateCharset')).toBe(false);

    expect(heroNode.tagName).toBe('SECTION');
    expect(heroNode.getAttribute('class')).toBe('hero-sec');
    expect(heroNode.hasAttribute('autoClear')).toBe(false);
    expect(heroNode.textContent).toBe('Built for speed.');

    expect(wrappedNode.tagName).toBe('SPAN');
    expect(customMount).toHaveBeenCalledTimes(1);

    dispose();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(2);
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(customDestroy).toHaveBeenCalledTimes(1);
  });

  it('renders AsciiBackground, AsciiField, and AsciiHero cleanly under SolidStart SSR without mounting WebGL', async () => {
    vi.resetModules();
    // @ts-expect-error internal dist subpath without .d.ts
    vi.doMock('solid-js', () => import('solid-js/dist/server.js'));
    // @ts-expect-error internal dist subpath without .d.ts
    vi.doMock('solid-js/web', () => import('solid-js/web/dist/server.js'));
    // @ts-expect-error internal dist subpath without .d.ts
    const { renderToString } = await import('solid-js/web/dist/server.js');
    const ssrSolid = await import('./solid');

    const bgHtml = renderToString(() =>
      ssrSolid.AsciiBackground({
        preset: 'halo',
        finish: 'hybrid',
        allowSoftware: true,
        preserveDrawingBuffer: true,
        class: 'ssr-bg',
        children: 'Hello Solid',
      }),
    );
    expect(bgHtml).toMatch(/class="ssr-bg\s*"/);
    expect(bgHtml).toContain('Hello Solid');
    expect(bgHtml).not.toContain('allowSoftware');
    expect(bgHtml).not.toContain('finish');
    expect(bgMock).not.toHaveBeenCalled();

    const fieldHtml = renderToString(() =>
      ssrSolid.AsciiField({
        scene: 'swell',
        calibrateCharset: true,
        class: 'ssr-field',
      }),
    );
    expect(fieldHtml).toContain('<canvas');
    expect(fieldHtml).toMatch(/class="ssr-field\s*"/);
    expect(fieldHtml).not.toContain('calibrateCharset');
    expect(fieldMock).not.toHaveBeenCalled();

    const heroHtml = renderToString(() =>
      ssrSolid.AsciiHero({
        preset: 'shaderArcs',
        finish: 'mercury',
        autoClear: true,
        clearSelector: '.copy',
        class: 'ssr-hero',
        children: 'SolidStart Hero',
      }),
    );
    expect(heroHtml).toContain('<section');
    expect(heroHtml).toMatch(/class="ssr-hero\s*"/);
    expect(heroHtml).toContain('SolidStart Hero');
    expect(heroHtml).not.toContain('autoClear');
    expect(heroHtml).not.toContain('clearSelector');
    expect(bgMock).not.toHaveBeenCalled();
  });
});
