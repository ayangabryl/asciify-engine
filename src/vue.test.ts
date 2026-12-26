import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { bgMock, fieldMock, MiniElement, resetBody } = vi.hoisted(() => {
  // `@vue/runtime-dom` captures `document` once at module load time, so install our
  // lightweight Node DOM shim before importing `vue`.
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
    nodeValue: string | null = null;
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
      if (this.nodeType === 3 || this.nodeType === 8) return this.nodeValue ?? '';
      return this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(val: string) {
      if (this.nodeType === 3 || this.nodeType === 8) {
        this.nodeValue = String(val);
      } else {
        for (const c of this.childNodes) c.parentNode = null;
        this.childNodes = val
          ? [Object.assign(new MiniNode(3), { nodeValue: String(val), parentNode: this as unknown as MiniElement })]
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
    get innerHTML(): string {
      return this.textContent;
    }
    set innerHTML(val: string) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = [];
      if (val) {
        const txt = new MiniNode(3);
        txt.nodeValue = String(val);
        txt.parentNode = this;
        this.childNodes.push(txt);
      }
    }
    appendChild<T extends MiniNode>(node: T): T {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      this.childNodes.push(node);
      return node;
    }
    insertBefore<T extends MiniNode>(node: T, anchor: MiniNode | null): T {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      const idx = anchor ? this.childNodes.indexOf(anchor) : -1;
      if (idx < 0) this.childNodes.push(node);
      else this.childNodes.splice(idx, 0, node);
      return node;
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
      const targetTag = selector.toUpperCase();
      for (const child of this.children) {
        if (cls && (child.getAttribute('class') ?? '').split(/\s+/).includes(cls)) return child;
        if (!cls && child.tagName === targetTag) return child;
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
    createTextNode: (text: string) => Object.assign(new MiniNode(3), { nodeValue: String(text) }),
    createComment: (text: string) => Object.assign(new MiniNode(8), { nodeValue: String(text) }),
    querySelector: () => null,
  };
  const g = globalThis as Record<string, unknown>;
  g.document = doc;
  g.window = { document: doc };
  g.HTMLElement = MiniElement;
  g.Element = MiniElement;
  g.Node = MiniNode;
  g.SVGElement = class extends MiniElement {};

  return {
    bgMock: vi.fn(),
    fieldMock: vi.fn(),
    MiniElement,
    resetBody() {
      body.innerHTML = '';
    },
  };
});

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

import { createApp, defineComponent, h, nextTick, ref, withDirectives } from 'vue';
import { renderToString } from '@vue/server-renderer';
import {
  Asciify,
  AsciiBackground,
  AsciiField,
  AsciiHero,
  BG_OPTION_KEYS,
  FIELD_OPTION_KEYS,
  createAsciifyBinding,
  createAsciifyComponent,
  preloadBackground,
  useAsciiBackground,
  useAsciiField,
  useAsciify,
  vAsciify,
  vAsciiBackground,
  vAsciiField,
  vAsciiHero,
} from './vue';
import type { BackgroundPreset } from './backgrounds';
import { getCachedBackground } from './video';

function makeMockBgHandle() {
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

function makeMockFieldHandle() {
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

describe('asciify-engine/vue', () => {
  beforeEach(() => {
    bgMock.mockReset();
    fieldMock.mockReset();
    resetBody();
  });

  afterEach(() => {
    resetBody();
  });

  it('exposes composables, components, directives, binding, preloader, and option key sets cleanly', () => {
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
    expect(typeof vAsciify.mounted).toBe('function');
    expect(typeof vAsciiBackground.mounted).toBe('function');
    expect(typeof vAsciiField.mounted).toBe('function');
    for (const key of ['time', 'frame', 'fps', 'seed', 'allowSoftware', 'preserveDrawingBuffer']) {
      expect(BG_OPTION_KEYS.has(key)).toBe(true);
      expect(FIELD_OPTION_KEYS.has(key)).toBe(true);
    }
  });

  it('renders AsciiBackground, AsciiField, and AsciiHero cleanly under Vue SSR with zero engine prop leakage', async () => {
    const bgHtml = await renderToString(
      h(AsciiBackground, {
        preset: 'halo',
        finish: 'hybrid',
        hover: 'liquid-glass',
        click: 'gold-bloom',
        frame: 12,
        fps: 30,
        seed: 7,
        allowSoftware: true,
        preserveDrawingBuffer: true,
        class: 'hero-bg',
      }, { default: () => h('span', 'Hello Vue') }),
    );
    expect(bgHtml).toContain('class="hero-bg"');
    expect(bgHtml).toContain('<span>Hello Vue</span>');
    expect(bgHtml).not.toContain('allowSoftware');
    expect(bgHtml).not.toContain('preserveDrawingBuffer');
    expect(bgHtml).not.toContain('finish="hybrid"');
    expect(bgMock).not.toHaveBeenCalled();

    const fieldHtml = await renderToString(
      h(AsciiField, {
        scene: 'swell',
        frame: 5,
        fps: 30,
        calibrateCharset: true,
        class: 'ascii-canvas',
      }),
    );
    expect(fieldHtml).toContain('<canvas class="ascii-canvas"');
    expect(fieldHtml).not.toContain('calibrateCharset');
    expect(fieldMock).not.toHaveBeenCalled();

    const heroHtml = await renderToString(
      h(AsciiHero, {
        preset: 'shaderArcs',
        finish: 'mercury',
        autoClear: true,
        frame: 10,
        fps: 30,
        class: 'hero-section',
      }, { default: () => h('h1', 'Ship faster') }),
    );
    expect(heroHtml).toContain('<section');
    expect(heroHtml).toContain('class="hero-section"');
    expect(heroHtml).toContain('<h1>Ship faster</h1>');
    expect(heroHtml).not.toContain('autoClear');
    expect(heroHtml).not.toContain('preset=');
  });

  it('useAsciify mounts, reacts to Ref/getter option updates, syncs deterministic frame/fps via seek(), and destroys on unmount', async () => {
    const container = new MiniElement('div');
    const updates: Record<string, unknown>[] = [];
    const seeks: number[] = [];
    let destroyed = false;
    let mountedEl: HTMLElement | null = null;
    let latestTick = 0;

    const customMount = vi.fn((el: HTMLElement, opts: Record<string, unknown>) => {
      mountedEl = el;
      return {
        opts,
        update(next: Record<string, unknown>) { updates.push(next); },
        seek(t: number) { seeks.push(t); },
        destroy() { destroyed = true; },
      };
    });

    const speed = ref(1);
    const frame = ref(0);
    const fps = ref(30);
    const multiplier = ref(1);
    let exposedHandle: { value: unknown } | null = null;

    const Root = defineComponent({
      setup() {
        const { target, handle } = useAsciify(
          customMount,
          () => ({
            speed: speed.value,
            frame: frame.value,
            fps: fps.value,
            onTick: (v: number) => { latestTick = v * multiplier.value; },
          }),
        );
        exposedHandle = handle;
        return () => h('div', { ref: target, class: 'mount-host' });
      },
    });

    const app = createApp(Root);
    app.mount(container as unknown as Element);

    expect(customMount).toHaveBeenCalledTimes(1);
    expect(mountedEl).toBeTruthy();
    expect(exposedHandle!.value).toBeTruthy();

    // Changing only frame/fps calls seek() synchronously without a redundant update()
    frame.value = 15;
    await nextTick();
    expect(seeks).toEqual([0.5]);
    expect(updates).toHaveLength(0);

    // Changing only callback closure does NOT trigger update(), yet invoking wrapped callback calls latest closure
    multiplier.value = 3;
    await nextTick();
    expect(updates).toHaveLength(0);
    const passedOpts = customMount.mock.calls[0][1] as { onTick: (v: number) => void };
    passedOpts.onTick(4);
    expect(latestTick).toBe(12);

    // Changing a non-clock option calls update()
    speed.value = 2.5;
    await nextTick();
    expect(updates).toEqual([{ speed: 2.5 }]);

    // Clean teardown on unmount
    app.unmount();
    expect(destroyed).toBe(true);
    expect(exposedHandle!.value).toBeNull();
  });

  it('useAsciiBackground and useAsciiField mount preloaded presets synchronously, handle uncached presets & onError, sync frame/fps, and expose seek/renderFrame', async () => {
    const preloaded = await preloadBackground('halo');
    expect(getCachedBackground('halo')).toBe(preloaded);

    const mockHandle = makeMockBgHandle();
    bgMock.mockReturnValue(mockHandle);
    const fHandle = makeMockFieldHandle();
    fieldMock.mockReturnValue(fHandle);

    const frame = ref(0);
    const finish = ref<'plain' | 'hybrid'>('hybrid');
    let bgApi: ReturnType<typeof useAsciiBackground> | null = null;
    let fieldApi: ReturnType<typeof useAsciiField> | null = null;

    const Root = defineComponent({
      setup() {
        bgApi = useAsciiBackground(() => ({
          preset: 'halo',
          finish: finish.value,
          frame: frame.value,
          fps: 30,
          seed: 42,
        }));
        fieldApi = useAsciiField(() => ({
          scene: 'swell',
          frame: frame.value,
          fps: 30,
        }));
        return () => h('div', [
          h('div', { ref: bgApi!.target }),
          h('canvas', { ref: fieldApi!.target }),
        ]);
      },
    });

    const container = new MiniElement('div');
    const app = createApp(Root);
    app.mount(container as unknown as Element);

    // Mounted synchronously on Frame 0 without awaiting anything!
    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(bgMock.mock.calls[0][1]).toMatchObject({ preset: preloaded, finish: 'hybrid', frame: 0, fps: 30, seed: 42 });
    expect(bgApi!.handle.value).toBe(mockHandle);
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(fieldApi!.handle.value).toBe(fHandle);

    // Deterministic frame sync
    frame.value = 45;
    await nextTick();
    expect(mockHandle.seek).toHaveBeenCalledWith(1.5);
    expect(mockHandle.update).not.toHaveBeenCalled();
    expect(fHandle.seek).toHaveBeenCalledWith(1.5);
    expect(fHandle.update).not.toHaveBeenCalled();

    // Non-clock reactive update
    finish.value = 'plain';
    await nextTick();
    expect(mockHandle.update).toHaveBeenCalledWith({ finish: 'plain' });

    // Imperative seek & renderFrame
    bgApi!.seek(2.25);
    expect(mockHandle.seek).toHaveBeenCalledWith(2.25);
    bgApi!.renderFrame(3.0);
    expect(mockHandle.renderFrame).toHaveBeenCalledWith(3.0);
    fieldApi!.seek(0.75);
    expect(fHandle.seek).toHaveBeenCalledWith(0.75);
    fieldApi!.renderFrame(1.25);
    expect(fHandle.renderFrame).toHaveBeenCalledWith(1.25);

    app.unmount();
    expect(mockHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(bgApi!.handle.value).toBeNull();
    expect(fieldApi!.handle.value).toBeNull();

    // Unknown string preset reports via onError
    const onError = vi.fn();
    const errContainer = new MiniElement('div');
    const errApp = createApp(defineComponent({
      setup() {
        const { target } = useAsciiBackground({ preset: 'unknown-preset-vue-xyz', onError });
        return () => h('div', { ref: target });
      },
    }));
    errApp.mount(errContainer as unknown as Element);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
    errApp.unmount();
  });

  it('AsciiBackground, AsciiField, AsciiHero (preset + source + autoClear), Asciify, and createAsciifyComponent mount, update, and unmount cleanly', async () => {
    await preloadBackground('shaderArcs');

    const bgHandle = makeMockBgHandle();
    bgMock.mockReturnValue(bgHandle);
    const fHandle = makeMockFieldHandle();
    fieldMock.mockReturnValue(fHandle);

    const seenHandles: unknown[] = [];
    const heroFrame = ref(0);
    const heroAutoClear = ref(true);

    const HeroApp = defineComponent({
      setup() {
        return () => h(
          AsciiHero,
          {
            preset: 'shaderArcs',
            finish: 'hybrid',
            hover: 'liquid-glass',
            click: 'gold-bloom',
            frame: heroFrame.value,
            fps: 30,
            autoClear: heroAutoClear.value,
            onHandle: (inst: unknown) => seenHandles.push(inst),
          },
          { default: () => h('h1', 'Headline') },
        );
      },
    });

    const heroContainer = new MiniElement('div');
    const app1 = createApp(HeroApp);
    app1.mount(heroContainer as unknown as Element);

    expect(bgMock).toHaveBeenCalledTimes(1);
    const heroOpts = bgMock.mock.calls[0][1] as Record<string, unknown>;
    expect(heroOpts.finish).toBe('hybrid');
    expect(heroOpts.hover).toBe('liquid-glass');
    expect(heroOpts.click).toBe('gold-bloom');
    // Omitted optional boolean props remain undefined (not coerced to false!)
    expect('lazy' in heroOpts).toBe(false);
    expect('cpuFallback' in heroOpts).toBe(false);
    // autoClear automatically passes the slot wrapper <div> element!
    expect(heroOpts.clear).toBeInstanceOf(MiniElement);
    expect((heroOpts.clear as InstanceType<typeof MiniElement>).textContent).toBe('Headline');
    expect(seenHandles).toEqual([bgHandle]);

    // Deterministic frame sync on AsciiHero
    heroFrame.value = 30;
    await nextTick();
    expect(bgHandle.seek).toHaveBeenCalledWith(1);

    // Toggling autoClear off updates clear to false
    heroAutoClear.value = false;
    await nextTick();
    expect(bgHandle.update).toHaveBeenCalledWith({ clear: false });

    app1.unmount();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(seenHandles).toEqual([bgHandle, null]);

    // AsciiHero in `source` mode mounts AsciiField on an internal <canvas> with resolved shader palette
    const SourceHeroApp = defineComponent({
      setup() {
        return () => h(
          AsciiHero,
          {
            source: '/hero.mp4',
            palette: ['#111111', '#f3ba32'],
            finish: 'mercury',
            poster: '/poster.jpg',
          },
          { default: () => h('h2', 'Media Hero') },
        );
      },
    });
    const srcContainer = new MiniElement('div');
    const app2 = createApp(SourceHeroApp);
    app2.mount(srcContainer as unknown as Element);
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect((fieldMock.mock.calls[0][0] as InstanceType<typeof MiniElement>).tagName).toBe('CANVAS');
    expect(fieldMock.mock.calls[0][1]).toMatchObject({
      source: '/hero.mp4',
      finish: 'mercury',
      ramp: ['#111111', '#f3ba32'],
      ink: '#f3ba32',
    });
    expect(fieldMock.mock.calls[0][1].clear).toBeInstanceOf(MiniElement);
    app2.unmount();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);

    // Asciify + createAsciifyComponent wrap any custom kit function
    const customDestroy = vi.fn();
    const customUpdate = vi.fn();
    const customMount = vi.fn((_el: HTMLElement, _opts: { value: number }) => ({ update: customUpdate, destroy: customDestroy }));
    const AsciiOdometer = createAsciifyComponent(customMount, 'span');
    const val = ref(100);
    const wrapContainer = new MiniElement('div');
    const app3 = createApp(defineComponent({
      setup() {
        return () => h('div', [
          h(AsciiOdometer, { options: { value: val.value } }),
          h(Asciify, { mount: customMount as unknown as (el: HTMLElement, o: Record<string, unknown>) => { destroy(): void }, options: { value: val.value }, as: 'article' }),
        ]);
      },
    }));
    app3.mount(wrapContainer as unknown as Element);
    expect(customMount).toHaveBeenCalledTimes(2);
    expect((customMount.mock.calls[0][0] as unknown as InstanceType<typeof MiniElement>).tagName).toBe('SPAN');
    expect((customMount.mock.calls[1][0] as unknown as InstanceType<typeof MiniElement>).tagName).toBe('ARTICLE');
    val.value = 250;
    await nextTick();
    expect(customUpdate).toHaveBeenCalledTimes(2);
    expect(customUpdate).toHaveBeenCalledWith({ value: 250 });
    app3.unmount();
    expect(customDestroy).toHaveBeenCalledTimes(2);
  });

  it('vAsciify, vAsciiBackground, and vAsciiField directives mount, update reactively, seek deterministically, and destroy on unmount', async () => {
    await preloadBackground('halo');

    const bgHandle = makeMockBgHandle();
    bgMock.mockReturnValue(bgHandle);
    const fHandle = makeMockFieldHandle();
    fieldMock.mockReturnValue(fHandle);
    const genericHandle = { update: vi.fn(), seek: vi.fn(), destroy: vi.fn() };
    const genericMount = vi.fn(() => genericHandle);

    const frame = ref(0);
    const speed = ref(1);
    const seenBg: unknown[] = [];
    const seenField: unknown[] = [];

    const DirApp = defineComponent({
      setup() {
        return () => h('div', [
          withDirectives(h('section', 'BG'), [[vAsciiBackground, {
            preset: 'halo',
            speed: speed.value,
            frame: frame.value,
            fps: 30,
            onHandle: (inst: unknown) => seenBg.push(inst),
          }]]),
          withDirectives(h('canvas'), [[vAsciiField, {
            scene: 'swell',
            frame: frame.value,
            fps: 30,
            onHandle: (inst: unknown) => seenField.push(inst),
          }]]),
          withDirectives(h('span'), [[vAsciify, {
            mount: genericMount,
            options: { frame: frame.value, fps: 30 },
          }]]),
        ]);
      },
    });

    const container = new MiniElement('div');
    const app = createApp(DirApp);
    app.mount(container as unknown as Element);

    expect(bgMock).toHaveBeenCalledTimes(1);
    expect(fieldMock).toHaveBeenCalledTimes(1);
    expect(genericMount).toHaveBeenCalledTimes(1);
    expect(seenBg).toEqual([bgHandle]);
    expect(seenField).toEqual([fHandle]);

    // Deterministic frame update hits seek() across all three directives without redundant update()
    frame.value = 15;
    await nextTick();
    expect(bgHandle.seek).toHaveBeenCalledWith(0.5);
    expect(bgHandle.update).not.toHaveBeenCalled();
    expect(fHandle.seek).toHaveBeenCalledWith(0.5);
    expect(fHandle.update).not.toHaveBeenCalled();
    expect(genericHandle.seek).toHaveBeenCalledWith(0.5);
    expect(genericHandle.update).not.toHaveBeenCalled();

    // Regular option update
    speed.value = 2;
    await nextTick();
    expect(bgHandle.update).toHaveBeenCalledWith({ speed: 2 });

    // Clean unmount destroys all three
    app.unmount();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(genericHandle.destroy).toHaveBeenCalledTimes(1);
    expect(seenBg).toEqual([bgHandle, null]);
    expect(seenField).toEqual([fHandle, null]);
  });

  it('coerces bare boolean union attributes, emits @click/@hover/@error once, supports AsciiHero clearSelector, and mounts/switches vAsciiHero', async () => {
    await preloadBackground('halo');
    const bgHandle = makeMockBgHandle();
    const fHandle = makeMockFieldHandle();
    bgMock.mockReturnValue(bgHandle);
    fieldMock.mockReturnValue(fHandle);

    // 1. Bare boolean union attributes (`hover=""`, `click=""`, `clear=""`, `audio=""`) coerce to `true`, while emits fire cleanly once
    const onClick = vi.fn();
    const onHover = vi.fn();
    const onError = vi.fn();
    const c1 = new MiniElement('div');
    const app1 = createApp(defineComponent({
      setup() {
        return () => h(AsciiBackground, {
          preset: 'halo',
          hover: '',
          click: '',
          clear: '',
          audio: '',
          onClick,
          onHover,
          onError,
        } as Record<string, unknown>);
      },
    }));
    app1.mount(c1 as unknown as Element);
    const passed = bgMock.mock.calls[0][1] as Record<string, unknown>;
    expect(passed.hover).toBe(true);
    expect(passed.click).toBe(true);
    expect(passed.clear).toBe(true);
    expect(passed.audio).toBe(true);
    (passed.onClick as (e: unknown) => void)({ x: 10, y: 20, uvX: 0.5, uvY: 0.5 });
    (passed.onHover as (e: unknown) => void)({ x: 5, y: 6, uvX: 0.1, uvY: 0.2, active: true });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onHover).toHaveBeenCalledTimes(1);
    app1.unmount();

    // 2. AsciiHero clearSelector narrows clear target to `.headline`
    bgMock.mockClear();
    const c2 = new MiniElement('div');
    const app2 = createApp(defineComponent({
      setup() {
        return () => h(AsciiHero, { preset: 'halo', clearSelector: '.headline' }, {
          default: () => h('div', [h('p', 'Lead'), h('h1', { class: 'headline' }, 'Hero Title')]),
        });
      },
    }));
    app2.mount(c2 as unknown as Element);
    expect((bgMock.mock.calls[0][1].clear as InstanceType<typeof MiniElement>).textContent).toBe('Hero Title');
    app2.unmount();

    // 3. vAsciiHero directive applies & restores host styles, honors clearSelector, and switches preset <-> source
    bgMock.mockClear();
    fieldMock.mockClear();
    bgHandle.destroy.mockClear();
    fHandle.destroy.mockClear();
    const src = ref<string | undefined>(undefined);
    const c3 = new MiniElement('div');
    const app3 = createApp(defineComponent({
      setup() {
        return () => withDirectives(
          h('section', [h('div', { class: 'copy' }, 'Copy')]),
          [[vAsciiHero, { preset: 'halo', source: src.value, clearSelector: '.copy', finish: 'silk' }]],
        );
      },
    }));
    app3.mount(c3 as unknown as Element);
    const section = c3.children[0];
    expect(section.style.position).toBe('relative');
    expect(section.style.isolation).toBe('isolate');
    expect(section.style.overflow).toBe('hidden');
    expect(bgMock).toHaveBeenCalledTimes(1);
    expect((bgMock.mock.calls[0][1].clear as InstanceType<typeof MiniElement>).textContent).toBe('Copy');

    src.value = '/clip.mp4';
    await nextTick();
    expect(bgHandle.destroy).toHaveBeenCalledTimes(1);
    expect(fieldMock).toHaveBeenCalledTimes(1);

    app3.unmount();
    expect(fHandle.destroy).toHaveBeenCalledTimes(1);
    expect(section.style.position).toBe('');
    expect(section.style.isolation).toBe('');
    expect(section.style.overflow).toBe('');
  });
});
