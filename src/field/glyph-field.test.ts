import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountGlyphField } from './glyph-field';

/* Just enough WebGL2 and DOM for the field to mount and draw in Node: every GL call succeeds and draws are counted. */

const constants = new Map<string, number>();
const fakeGl = (counts: { draws: number }) => new Proxy({} as Record<string | symbol, unknown>, {
  get(target, key) {
    if (typeof key !== 'string') return undefined;
    if (/^[A-Z0-9_]+$/.test(key)) { if (!constants.has(key)) constants.set(key, 0x9000 + constants.size); return constants.get(key); }
    if (key === 'drawArrays') return () => { counts.draws++; };
    if (key === 'getExtension') return () => null;
    if (key === 'isContextLost') return () => false;
    if (key === 'getProgramParameter') return (_: unknown, name: number) => (name === constants.get('ACTIVE_UNIFORMS') ? 0 : true);
    if (key === 'checkFramebufferStatus') return () => constants.get('FRAMEBUFFER_COMPLETE');
    if (key.startsWith('create')) return () => ({});
    return target[key] ?? (() => null);
  },
});
const fake2d = () => new Proxy({} as Record<string | symbol, unknown>, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'measureText') return () => ({ width: 8, actualBoundingBoxAscent: 9, actualBoundingBoxDescent: 2 });
    if (key === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return () => {};
  },
  set(target, key, value) { target[key] = value; return true; },
});
const listeners = () => {
  const map = new Map<string, Set<unknown>>();
  return { map, addEventListener: (type: string, fn: unknown) => { if (!map.has(type)) map.set(type, new Set()); map.get(type)!.add(fn); }, removeEventListener: (type: string, fn: unknown) => { map.get(type)?.delete(fn); } };
};
const fakeCanvas = (gl?: unknown) => ({
  width: 300, height: 150, clientWidth: 300, clientHeight: 150, dataset: {} as Record<string, string>,
  setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 150 }),
  getContext: (type: string) => (type === 'webgl2' ? gl ?? null : fake2d()), ...listeners(),
});

let frames: FrameRequestCallback[], now: number, win: ReturnType<typeof listeners>, doc: ReturnType<typeof listeners>;
const runFrame = (ms = 16) => { const due = frames; frames = []; now += ms; due.forEach(fn => fn(now)); };
beforeEach(() => {
  frames = []; now = 0;
  doc = listeners(); win = listeners();
  vi.stubGlobal('document', { createElement: () => fakeCanvas(), hidden: false, ...doc });
  vi.stubGlobal('window', win);
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  for (const name of ['HTMLElement', 'HTMLImageElement', 'HTMLVideoElement']) vi.stubGlobal(name, class {});
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('glyph field frames', () => {
  it('draws a frame once when the caller already drew it with redraw(), stops when static, and leaves no listeners', async () => {
    const counts = { draws: 0 };
    const canvas = fakeCanvas(fakeGl(counts));
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, { scene: 'none', hover: 'none', drift: 0 });
    runFrame();
    await field.ready;
    // A kit surface hands the field each painted frame and draws it at once, as mountSurface does.
    const source = fakeCanvas();
    for (let i = 0; i < 3; i++) {
      await field.setSource(source as unknown as HTMLCanvasElement);
      field.redraw();
      const drawn = counts.draws;
      runFrame();
      expect(counts.draws).toBe(drawn);
    }
    // Static: the loop stops once nothing changes.
    runFrame();
    expect(frames).toHaveLength(0);
    field.destroy();
    for (const target of [win, doc, canvas]) expect([...target.map.values()].every(set => !set.size)).toBe(true);
  });

  it('draws ambient motion at 60 frames a second on a 120 Hz screen', async () => {
    const counts = { draws: 0 };
    const field = mountGlyphField(fakeCanvas(fakeGl(counts)) as unknown as HTMLCanvasElement, { scene: 'none', hover: 'none', drift: 0.5 });
    runFrame();
    await field.ready;
    const start = counts.draws;
    for (let i = 0; i < 120; i++) runFrame(1000 / 120);
    // Two passes a drawn frame.
    expect((counts.draws - start) / 2).toBeLessThanOrEqual(61);
    expect((counts.draws - start) / 2).toBeGreaterThanOrEqual(55);
    field.destroy();
  });

  it('does no work on a zero-size canvas', () => {
    const counts = { draws: 0 };
    const canvas = { ...fakeCanvas(fakeGl(counts)), clientWidth: 0, clientHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };
    const field = mountGlyphField(canvas as unknown as HTMLCanvasElement, { scene: 'none', hover: 'none', drift: 0.5 });
    for (let i = 0; i < 10; i++) runFrame();
    expect(counts.draws).toBe(0);
    expect(frames).toHaveLength(0);
    field.destroy();
  });

  it('binds uStoreTone=0 while field-surface-shaders chunk is pending, then switches to uStoreTone=1 once linked', async () => {
    vi.resetModules();
    let resolveSurfaceChunk!: (mod: { FIELD_SURFACE_DECLS: string; FIELD_SURFACE_BODY: string }) => void;
    const deferredSurfaceChunk = new Promise<{ FIELD_SURFACE_DECLS: string; FIELD_SURFACE_BODY: string }>(resolve => {
      resolveSurfaceChunk = resolve;
    });
    vi.doMock('./field-surface-shaders', () => deferredSurfaceChunk);

    try {
      const [{ mountGlyphField: freshMount }, actualSurface] = await Promise.all([
        import('./glyph-field'),
        vi.importActual<{ FIELD_SURFACE_DECLS: string; FIELD_SURFACE_BODY: string }>('./field-surface-shaders'),
      ]);

      const shaderSources = new Map<object, string>();
      const programShaders = new Map<object, object[]>();
      const uniformNames = ['uStoreTone', 'uSurface'];
      const locs = new Map<object, Map<string, { prog: object; name: string }>>();
      const sent1f: { name: string; value: number }[] = [];
      const sent1i: { name: string; value: number }[] = [];
      const linkedCompositeSources: string[] = [];

      const trackingGl = new Proxy({} as Record<string | symbol, unknown>, {
        get(target, key) {
          if (typeof key !== 'string') return undefined;
          if (/^[A-Z0-9_]+$/.test(key)) { if (!constants.has(key)) constants.set(key, 0x9000 + constants.size); return constants.get(key); }
          if (key === 'getExtension') return () => null;
          if (key === 'isContextLost') return () => false;
          if (key === 'checkFramebufferStatus') return () => constants.get('FRAMEBUFFER_COMPLETE');
          if (key === 'createShader') return () => ({ kind: 'shader' });
          if (key === 'shaderSource') return (shader: object, src: string) => { shaderSources.set(shader, src); };
          if (key === 'createProgram') return () => { const p = { kind: 'program' }; programShaders.set(p, []); locs.set(p, new Map()); return p; };
          if (key === 'attachShader') return (prog: object, shader: object) => { programShaders.get(prog)?.push(shader); };
          if (key === 'linkProgram') return (prog: object) => {
            for (const sh of programShaders.get(prog) ?? []) {
              const src = shaderSources.get(sh) ?? '';
              if (src.includes('const int uSurface=')) linkedCompositeSources.push(src);
            }
          };
          if (key === 'getProgramParameter') return (_: unknown, name: number) => (name === constants.get('ACTIVE_UNIFORMS') ? uniformNames.length : true);
          if (key === 'getActiveUniform') return (_: unknown, index: number) => ({ name: uniformNames[index] });
          if (key === 'getUniformLocation') return (prog: object, name: string) => {
            const m = locs.get(prog)!;
            if (!m.has(name)) m.set(name, { prog, name });
            return m.get(name)!;
          };
          if (key === 'uniform1f') return (loc: { name: string }, value: number) => { sent1f.push({ name: loc.name, value }); };
          if (key === 'uniform1i') return (loc: { name: string }, value: number) => { sent1i.push({ name: loc.name, value }); };
          if (key.startsWith('create')) return () => ({});
          return target[key] ?? (() => null);
        },
      });

      const canvas = fakeCanvas(trackingGl);
      const field = freshMount(canvas as unknown as HTMLCanvasElement, {
        scene: 'flow',
        surface: 'hybrid',
        hover: 'none',
        drift: 0,
      });

      let readyResolved = false;
      void field.ready.then(() => { readyResolved = true; });

      // Frame 0 while field-surface-shaders is still loading: plain composite (uSurface=0) + uStoreTone MUST be 0 (never 1 / #00ff80).
      runFrame();
      await Promise.resolve();
      expect(linkedCompositeSources.at(-1)).toContain('const int uSurface=0;');
      const pendingStoreTone = sent1f.filter(u => u.name === 'uStoreTone').map(u => u.value);
      const pendingSurface = sent1i.filter(u => u.name === 'uSurface').map(u => u.value);
      expect(pendingStoreTone).toEqual([0]);
      expect(pendingSurface).toEqual([0]);
      expect(readyResolved).toBe(false);

      // Now finish loading field-surface-shaders: relinks uSurface=2 ('hybrid'), flips uStoreTone to 1, and resolves ready.
      resolveSurfaceChunk({
        FIELD_SURFACE_DECLS: actualSurface.FIELD_SURFACE_DECLS,
        FIELD_SURFACE_BODY: actualSurface.FIELD_SURFACE_BODY,
      });
      await new Promise(resolve => setTimeout(resolve, 25));
      runFrame();
      await field.ready;

      expect(linkedCompositeSources.at(-1)).toContain('const int uSurface=2;');
      expect(sent1f.filter(u => u.name === 'uStoreTone').map(u => u.value)).toEqual([0, 1]);
      expect(sent1i.filter(u => u.name === 'uSurface').map(u => u.value)).toEqual([0, 2]);
      expect(readyResolved).toBe(true);
      field.destroy();
    } finally {
      vi.doUnmock('./field-surface-shaders');
      vi.resetModules();
    }
  });
});
