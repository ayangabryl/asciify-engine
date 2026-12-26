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
  createAsciiBackgroundController,
  createAsciiFieldController,
  createAsciiHeroController,
  createAsciifyBinding,
  createAsciifyController,
  preloadBackground,
  registerAsciifyElements,
  type AsciiBackgroundElement,
  type AsciiFieldElement,
  type AsciiHeroElement,
  type DestroyRefLike,
  type ElementRefLike,
  type NgZoneLike,
} from './angular';
import type { BackgroundPreset } from './backgrounds';
import { getCachedBackground } from './video';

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

function makeFakeNgZone() {
  let insideOutside = false;
  let calls = 0;
  const ngZone: NgZoneLike = {
    runOutsideAngular<T>(fn: () => T): T {
      calls++;
      const prev = insideOutside;
      insideOutside = true;
      try {
        return fn();
      } finally {
        insideOutside = prev;
      }
    },
  };
  return {
    ngZone,
    isOutside: () => insideOutside,
    get calls() { return calls; },
  };
}

function makeFakeDestroyRef() {
  const callbacks = new Set<() => void>();
  const destroyRef: DestroyRefLike = {
    onDestroy(cb: () => void) {
      callbacks.add(cb);
      return () => { callbacks.delete(cb); };
    },
  };
  return {
    destroyRef,
    triggerDestroy() {
      for (const cb of [...callbacks]) cb();
      callbacks.clear();
    },
    get listenerCount() { return callbacks.size; },
  };
}

describe('asciify-engine/angular', () => {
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

  it('createAsciiBackgroundController unwraps ElementRefLike, runs outside Angular zone, syncs deterministic clock, and auto-destroys via DestroyRefLike', async () => {
    const preset = await preloadBackground('halo');
    expect(getCachedBackground('halo')).toBe(preset);

    const handle = makeBgHandle();
    const zone = makeFakeNgZone();
    const destroyRef = makeFakeDestroyRef();
    let mountedOutside = false;
    let soughtOutside = false;
    let renderedOutside = false;
    let destroyedOutside = false;

    bgMock.mockImplementation(() => {
      mountedOutside = zone.isOutside();
      return handle;
    });
    handle.seek.mockImplementation(() => { soughtOutside = zone.isOutside(); });
    handle.renderFrame.mockImplementation(() => { renderedOutside = zone.isOutside(); });
    handle.destroy.mockImplementation(() => { destroyedOutside = zone.isOutside(); });

    const host = new FakeHTMLElement('div') as unknown as HTMLElement;
    const refLike: ElementRefLike<HTMLElement> = { nativeElement: host };

    const ctrl = createAsciiBackgroundController(
      refLike,
      { preset: 'halo', finish: 'hybrid', frame: 0, fps: 30, seed: 5 },
      { ngZone: zone.ngZone, destroyRef: destroyRef.destroyRef },
    );

    expect(mountedOutside).toBe(true);
    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(bgMock.mock.calls[0][0]).toBe(host);
    expect(ctrl.handle).toBe(handle);
    expect(destroyRef.listenerCount).toBe(1);

    // Partial update changing only frame invokes seek() outside Angular zone without redundant handle.update()
    ctrl.update({ frame: 15 });
    expect(handle.seek).toHaveBeenCalledWith(0.5);
    expect(soughtOutside).toBe(true);
    expect(handle.update).not.toHaveBeenCalled();

    // Non-clock partial update merges cleanly
    ctrl.update({ finish: 'mercury' });
    expect(handle.update).toHaveBeenCalledWith({ finish: 'mercury' });

    // Imperative seek & renderFrame run outside Angular zone
    ctrl.seek(2.5);
    expect(handle.seek).toHaveBeenCalledWith(2.5);
    ctrl.renderFrame(3.0);
    expect(handle.renderFrame).toHaveBeenCalledWith(3.0);
    expect(renderedOutside).toBe(true);

    // Angular DestroyRef triggers clean teardown outside zone
    destroyRef.triggerDestroy();
    expect(handle.destroy).toHaveBeenCalledTimes(1);
    expect(destroyedOutside).toBe(true);
    expect(ctrl.handle).toBeNull();
    // Subsequent destroy() / update() are safe no-ops
    ctrl.destroy();
    ctrl.update({ speed: 2 });
    expect(handle.destroy).toHaveBeenCalledTimes(1);
  });

  it('createAsciiFieldController and createAsciifyController support ElementRefLike, NgZoneLike, DestroyRefLike, and manual destroy unsubscribe', () => {
    const fHandle = makeFieldHandle();
    fieldMock.mockReturnValue(fHandle);
    const zone = makeFakeNgZone();
    const destroyRef = makeFakeDestroyRef();
    const canvas = new FakeHTMLElement('canvas') as unknown as HTMLCanvasElement;

    const fieldCtrl = createAsciiFieldController(
      { nativeElement: canvas },
      { source: '/photo.jpg', surface: 'hybrid', frame: 0, fps: 60 },
      { ngZone: zone.ngZone, destroyRef: destroyRef.destroyRef },
    );
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(fieldMock.mock.calls[0][0]).toBe(canvas);
    expect(fieldCtrl.handle).toBe(fHandle);
    expect(destroyRef.listenerCount).toBe(1);

    fieldCtrl.update({ frame: 30 });
    expect(fHandle.seek).toHaveBeenCalledWith(0.5);
    expect(fHandle.update).not.toHaveBeenCalled();

    // Manual destroy() unregisters DestroyRef callback cleanly
    fieldCtrl.destroy();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(destroyRef.listenerCount).toBe(0);

    // Generic createAsciifyController with onHandle in bindOpts and options (stripped from mount opts)
    const gHandle = { update: vi.fn(), seek: vi.fn(), renderFrame: vi.fn(), destroy: vi.fn() };
    const gMount = vi.fn((_el: HTMLElement, _opts: { value: number; frame?: number; fps?: number }) => gHandle);
    const seenHandles: unknown[] = [];
    const el = new FakeHTMLElement('span') as unknown as HTMLElement;
    const gCtrl = createAsciifyController(
      gMount,
      el,
      { value: 1, frame: 0, fps: 30 },
      { ngZone: zone.ngZone, onHandle: h => seenHandles.push(h) },
    );
    expect(gCtrl.handle).toBe(gHandle);
    expect(seenHandles).toEqual([gHandle]);
    expect(gMount.mock.calls[0][1]).not.toHaveProperty('onHandle');
    gCtrl.update({ frame: 15 });
    expect(gHandle.seek).toHaveBeenCalledWith(0.5);
    gCtrl.renderFrame(1.0);
    expect(gHandle.renderFrame).toHaveBeenCalledWith(1.0);
    gCtrl.destroy();
    expect(gHandle.destroy).toHaveBeenCalledTimes(1);
    expect(seenHandles).toEqual([gHandle, null]);
    expect(typeof createAsciifyBinding).toBe('function');
  });

  it('createAsciiHeroController manages host styles, autoClear, and preset/source modes', async () => {
    await preloadBackground('halo');
    const bgHandle = makeBgHandle();
    const fHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    const host = new FakeHTMLElement('section');
    const content = new FakeHTMLElement('div');
    content.setAttribute('class', 'copy');
    host.appendChild(content);

    const ctrl = createAsciiHeroController(host as unknown as HTMLElement, { preset: 'halo', finish: 'silk' });
    expect(host.style.position).toBe('relative');
    expect(host.style.isolation).toBe('isolate');
    expect(host.style.overflow).toBe('hidden');
    expect(bgMock.mock.calls[0][1].clear).toBe(content);

    // Switch to source mode
    ctrl.update({ source: '/clip.mp4', palette: ['#000000', '#ffffff'], finish: 'mercury' });
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(ctrl.handle).toBe(fHandle);

    ctrl.destroy();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(host.style.position).toBe('');
    expect(host.style.isolation).toBe('');
    expect(host.style.overflow).toBe('');
  });

  it('registerAsciifyElements() returns false without customElements, and idempotently registers full lifecycle Custom Elements when present', async () => {
    // Without customElements / HTMLElement (SSR / Node) -> safe false!
    expect(registerAsciifyElements()).toBe(false);

    await preloadBackground('shaderArcs');
    await preloadBackground('halo');
    const bgHandle = makeBgHandle();
    const fHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    const registry = new Map<string, CustomElementConstructor>();
    const fakeCustomElements = {
      define: vi.fn((name: string, ctor: CustomElementConstructor) => {
        if (registry.has(name)) throw new Error(`Already defined: ${name}`);
        registry.set(name, ctor);
      }),
      get: (name: string) => registry.get(name),
    };

    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    vi.stubGlobal('customElements', fakeCustomElements);

    // First call defines all 3; second call is idempotent (no duplicate define!)
    expect(registerAsciifyElements()).toBe(true);
    expect(registerAsciifyElements()).toBe(true);
    expect(fakeCustomElements.define).toHaveBeenCalledTimes(3);
    expect(registry.has('ascii-background')).toBe(true);
    expect(registry.has('ascii-hero')).toBe(true);
    expect(registry.has('ascii-field')).toBe(true);

    // Custom prefix support
    expect(registerAsciifyElements('brand')).toBe(true);
    expect(registry.has('brand-background')).toBe(true);
    expect(registry.has('brand-hero')).toBe(true);
    expect(registry.has('brand-field')).toBe(true);

    // 1. Test <ascii-background> lifecycle: observed attrs, pre-upgrade props, live setters, deterministic clock, disconnect
    const BgCtor = registry.get('ascii-background') as unknown as { new (): AsciiBackgroundElement & FakeHTMLElement & { connectedCallback(): void; disconnectedCallback(): void }; observedAttributes: string[] };
    for (const attr of ['preset', 'finish', 'palette', 'hover', 'click', 'mark', 'charset', 'speed', 'cell-size', 'frame', 'fps', 'time', 'seed']) {
      expect(BgCtor.observedAttributes).toContain(attr);
    }

    const bgEl = new BgCtor();
    bgEl.attrs.set('preset', 'shaderArcs');
    bgEl.attrs.set('finish', 'hybrid');
    bgEl.attrs.set('cell-size', '10');
    bgEl.attrs.set('speed', '1.5');
    bgEl.attrs.set('frame', '0');
    bgEl.attrs.set('fps', '30');
    bgEl.attrs.set('seed', '7');
    bgEl.attrs.set('palette', '["#000000","#f3ba32"]');
    bgEl.connectedCallback();

    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(bgMock.mock.calls[0][1]).toMatchObject({
      finish: 'hybrid',
      cellSize: 10,
      speed: 1.5,
      frame: 0,
      fps: 30,
      seed: 7,
      palette: ['#000000', '#f3ba32'],
    });
    expect(bgEl.handle).toBe(bgHandle);
    expect(bgEl.style.display).toBe('block');

    // Live property setter triggers deterministic seek() synchronously!
    bgEl.frame = 15;
    expect(bgHandle.seek).toHaveBeenCalledWith(0.5);
    expect(bgHandle.update).not.toHaveBeenCalled();

    // Attribute mutation updates option, and removing an attribute clears it cleanly
    bgEl.setAttribute('finish', 'mercury');
    expect(bgHandle.update).toHaveBeenCalledWith({ finish: 'mercury' });
    bgEl.removeAttribute('finish');
    expect(bgHandle.update).toHaveBeenCalledWith({ finish: undefined });

    // clickEffect live setter updates `click` without shadowing native click()
    bgEl.clickEffect = 'gold-bloom';
    expect(bgHandle.update).toHaveBeenCalledWith({ click: 'gold-bloom' });

    // Imperative seek & renderFrame
    bgEl.seek(1.25);
    expect(bgHandle.seek).toHaveBeenCalledWith(1.25);
    bgEl.renderFrame(2.0);
    expect(bgHandle.renderFrame).toHaveBeenCalledWith(2.0);

    // Clean disconnect teardown
    bgEl.disconnectedCallback();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(bgEl.handle).toBeNull();
    expect(bgEl.style.display).toBe('');

    // 2. Test <ascii-hero> observed `auto-clear` + foreground protection
    const HeroCtor = registry.get('ascii-hero') as unknown as { new (): AsciiHeroElement & FakeHTMLElement & { connectedCallback(): void; disconnectedCallback(): void }; observedAttributes: string[] };
    expect(HeroCtor.observedAttributes).toContain('auto-clear');
    const heroEl = new HeroCtor();
    const h1 = new FakeHTMLElement('h1');
    heroEl.appendChild(h1);
    heroEl.attrs.set('preset', 'halo');
    heroEl.attrs.set('auto-clear', 'true');
    heroEl.connectedCallback();
    expect(bgMock.mock.calls[1][1].clear).toBe(h1);
    heroEl.autoClear = false;
    expect(bgHandle.update).toHaveBeenCalledWith({ clear: false });
    heroEl.disconnectedCallback();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(2);

    // 3. Test <ascii-field> creates owned <canvas>, updates deterministically, removes canvas on disconnect
    const FieldCtor = registry.get('ascii-field') as unknown as { new (): AsciiFieldElement & FakeHTMLElement & { connectedCallback(): void; disconnectedCallback(): void }; observedAttributes: string[] };
    const fieldEl = new FieldCtor();
    fieldEl.attrs.set('scene', 'swell');
    fieldEl.attrs.set('frame', '0');
    fieldEl.attrs.set('fps', '30');
    fieldEl.connectedCallback();
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(fieldEl.canvas).toBeTruthy();
    expect(fieldEl.handle).toBe(fHandle);
    fieldEl.frame = 30;
    expect(fHandle.seek).toHaveBeenCalledWith(1);
    fieldEl.disconnectedCallback();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fieldEl.canvas).toBeNull();
    expect(fieldEl.childNodes).toHaveLength(0);
  });
});
