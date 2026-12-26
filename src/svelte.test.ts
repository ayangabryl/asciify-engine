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
  BG_OPTION_KEYS,
  FIELD_OPTION_KEYS,
  asciiBackground,
  asciiField,
  asciiHero,
  asciify,
  createAsciifyAction,
  createAsciifyBinding,
  invokeRenderFrame,
  preloadBackground,
} from './svelte';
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

class FakeEl {
  tagName: string;
  style = new FakeStyle();
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  parentNode: FakeEl | null = null;
  childNodes: FakeEl[] = [];
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
  }
  get children() {
    return this.childNodes;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  appendChild(el: FakeEl) {
    el.remove();
    el.parentNode = this;
    this.childNodes.push(el);
    return el;
  }
  prepend(el: FakeEl) {
    el.remove();
    el.parentNode = this;
    this.childNodes.unshift(el);
  }
  insertBefore(el: FakeEl, before: FakeEl | null) {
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
    this.attrs.set(name, String(val));
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  querySelector(selector: string): FakeEl | null {
    const classMatch = selector.startsWith('.') ? selector.slice(1) : null;
    for (const child of this.childNodes) {
      if (classMatch && (child.getAttribute('class') ?? '').split(/\s+/).includes(classMatch)) return child;
      if (!classMatch && child.tagName === selector.toUpperCase()) return child;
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

describe('asciify-engine/svelte', () => {
  beforeEach(() => {
    bgMock.mockReset();
    fieldMock.mockReset();
    vi.stubGlobal('document', {
      createElement: (tag: string) => new FakeEl(tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asciiBackground mounts preloaded presets synchronously, seeks deterministically on frame/fps updates, and destroys cleanly', async () => {
    const preset = await preloadBackground('shaderArcs');
    expect(getCachedBackground('shaderArcs')).toBe(preset);

    const handle = makeBgHandle();
    bgMock.mockReturnValue(handle);

    const node = new FakeEl('section') as unknown as HTMLElement;
    const seen: unknown[] = [];

    const action = asciiBackground(node, {
      preset: 'shaderArcs',
      finish: 'hybrid',
      hover: 'liquid-glass',
      click: 'gold-bloom',
      frame: 0,
      fps: 30,
      seed: 11,
      onHandle: h => seen.push(h),
    });

    // Zero Frame-0 blank flash: mounted synchronously!
    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(bgMock.mock.calls[0][1]).toMatchObject({
      preset,
      finish: 'hybrid',
      hover: 'liquid-glass',
      click: 'gold-bloom',
      frame: 0,
      fps: 30,
      seed: 11,
    });
    expect(seen).toEqual([handle]);

    // Deterministic frame seek skips handle.update()
    action.update?.({
      preset: 'shaderArcs',
      finish: 'hybrid',
      hover: 'liquid-glass',
      click: 'gold-bloom',
      frame: 15,
      fps: 30,
      seed: 11,
      onHandle: h => seen.push(h),
    });
    expect(handle.seek).toHaveBeenCalledWith(0.5);
    expect(handle.update).not.toHaveBeenCalled();

    // Non-clock option diff invokes handle.update()
    action.update?.({
      preset: 'shaderArcs',
      finish: 'mercury',
      hover: 'liquid-glass',
      click: 'gold-bloom',
      frame: 15,
      fps: 30,
      seed: 11,
      onHandle: h => seen.push(h),
    });
    expect(handle.update).toHaveBeenCalledWith({ finish: 'mercury' });

    action.destroy?.();
    expect(handle.destroy).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([handle, null]);
  });

  it('asciiBackground loads uncached string presets asynchronously, cancels if destroyed early, and reports errors via onError', async () => {
    const handle = makeBgHandle();
    bgMock.mockReturnValue(handle);

    // Async load + destroy before resolve must NOT mount!
    const nodeA = new FakeEl('div') as unknown as HTMLElement;
    const actionA = asciiBackground(nodeA, { preset: 'cascade' });
    actionA.destroy?.();
    await preloadBackground('cascade');
    await Promise.resolve();
    expect(bgMock).not.toHaveBeenCalled();

    // Unknown preset invokes onError
    const onError = vi.fn();
    const nodeB = new FakeEl('div') as unknown as HTMLElement;
    const actionB = asciiBackground(nodeB, { preset: 'non-existent-preset-xyz', onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
    actionB.destroy?.();
  });

  it('asciiField mounts mountGlyphField, updates options, seeks deterministically, and tears down cleanly', () => {
    const handle = makeFieldHandle();
    fieldMock.mockReturnValue(handle);
    const canvas = new FakeEl('canvas') as unknown as HTMLCanvasElement;
    const seen: unknown[] = [];

    const action = asciiField(canvas, {
      source: '/hero.jpg',
      surface: 'hybrid',
      hover: 'lantern',
      frame: 0,
      fps: 60,
      onHandle: h => seen.push(h),
    });

    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([handle]);

    action.update?.({
      source: '/hero.jpg',
      surface: 'hybrid',
      hover: 'lantern',
      frame: 30,
      fps: 60,
      onHandle: h => seen.push(h),
    });
    expect(handle.seek).toHaveBeenCalledWith(0.5);
    expect(handle.update).not.toHaveBeenCalled();

    action.update?.({
      source: '/hero.jpg',
      surface: 'silk',
      hover: 'lantern',
      frame: 30,
      fps: 60,
      onHandle: h => seen.push(h),
    });
    expect(handle.update).toHaveBeenCalledWith({ surface: 'silk' });

    action.destroy?.();
    expect(handle.destroy).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([handle, null]);
  });

  it('asciiHero sets & restores host styles, detects foreground autoClear / clearSelector, and supports preset <-> source switching', async () => {
    await preloadBackground('halo');
    const bgHandle = makeBgHandle();
    const fHandle = makeFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    const host = new FakeEl('section');
    host.style.position = 'static';
    host.style.overflow = '';
    const hiddenPoster = new FakeEl('img');
    hiddenPoster.setAttribute('aria-hidden', 'true');
    const copy = new FakeEl('div');
    copy.setAttribute('class', 'hero-copy');
    const headline = new FakeEl('h1');
    headline.setAttribute('class', 'headline');
    copy.appendChild(headline);
    host.appendChild(hiddenPoster);
    host.appendChild(copy);

    const action = asciiHero(host as unknown as HTMLElement, {
      preset: 'halo',
      finish: 'hybrid',
    });

    // Host styles applied safely
    expect(host.style.position).toBe('relative');
    expect(host.style.isolation).toBe('isolate');
    expect(host.style.overflow).toBe('hidden');

    // Auto-clear skipped aria-hidden poster and picked foreground `.hero-copy`
    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(bgMock.mock.calls[0][1].clear).toBe(copy);

    // Explicit clearSelector narrows clear target to `.headline`
    action.update?.({
      preset: 'halo',
      finish: 'hybrid',
      clearSelector: '.headline',
    });
    expect(bgHandle.update).toHaveBeenCalledWith({ clear: headline });

    // Switching to `source` mode tears down bg, prepends an owned <canvas>, and mounts GlyphField
    action.update?.({
      source: '/reel.mp4',
      palette: ['#0a0a0a', '#f3ba32'],
      finish: 'mercury',
      clearSelector: '.headline',
    });
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fieldMock).toHaveBeenCalledTimes(1);
    const ownedCanvas = host.childNodes[0];
    expect(ownedCanvas.tagName).toBe('CANVAS');
    expect(ownedCanvas.dataset.asciiHeroCanvas).toBe('true');
    expect(fieldMock.mock.calls[0][1]).toMatchObject({
      source: '/reel.mp4',
      finish: 'mercury',
      ramp: ['#0a0a0a', '#f3ba32'],
      ink: '#f3ba32',
      clear: headline,
    });

    // Destroy tears down field, removes owned canvas, and restores original host inline styles!
    action.destroy?.();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(host.childNodes.includes(ownedCanvas)).toBe(false);
    expect(host.style.position).toBe('static');
    expect(host.style.isolation).toBe('');
    expect(host.style.overflow).toBe('');
  });

  it('asciify, createAsciifyAction, and createAsciifyBinding wrap callbacks stably and swap mount cleanly', () => {
    type DemoOpts = { value: number; frame?: number; fps?: number };
    const h1 = { update: vi.fn(), seek: vi.fn(), destroy: vi.fn() };
    const h2 = { update: vi.fn(), seek: vi.fn(), destroy: vi.fn() };
    const m1 = vi.fn((_el: HTMLElement, _opts: DemoOpts) => h1);
    const m2 = vi.fn((_el: HTMLElement, _opts: DemoOpts) => h2);
    const node = new FakeEl('div') as unknown as HTMLElement;

    const action = asciify<DemoOpts, typeof h1>(node, { mount: m1, options: { value: 1, frame: 0, fps: 30 } });
    expect(m1).toHaveBeenCalledTimes(1);
    action.update?.({ mount: m1, options: { value: 1, frame: 15, fps: 30 } });
    expect(h1.seek).toHaveBeenCalledWith(0.5);
    expect(h1.update).not.toHaveBeenCalled();

    // Swapping mount destroys old handle and mounts new one
    action.update?.({ mount: m2, options: { value: 9 } });
    expect(h1.destroy).toHaveBeenCalledTimes(1);
    expect(m2).toHaveBeenCalledTimes(1);
    action.destroy?.();
    expect(h2.destroy).toHaveBeenCalledTimes(1);

    // createAsciifyAction factory
    const customDestroy = vi.fn();
    const customUpdate = vi.fn();
    const customMount = vi.fn((_el: HTMLElement, _opts: { value: number }) => ({ update: customUpdate, destroy: customDestroy }));
    const myAction = createAsciifyAction(customMount);
    const bound = myAction(node, { value: 42 });
    bound.update?.({ value: 84 });
    expect(customUpdate).toHaveBeenCalledWith({ value: 84 });
    bound.destroy?.();
    expect(customDestroy).toHaveBeenCalledTimes(1);
    expect(typeof createAsciifyBinding).toBe('function');

    // Option key sets & invokeRenderFrame helper parity
    for (const key of ['time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer']) {
      expect(BG_OPTION_KEYS.has(key)).toBe(true);
      expect(FIELD_OPTION_KEYS.has(key)).toBe(true);
    }
    const rf = vi.fn();
    expect(invokeRenderFrame({ renderFrame: rf }, 1.5)).toBe(true);
    expect(rf).toHaveBeenCalledWith(1.5);
    expect(invokeRenderFrame({ seekable: false, renderFrame: rf }, 1.5)).toBe(false);
  });
});
