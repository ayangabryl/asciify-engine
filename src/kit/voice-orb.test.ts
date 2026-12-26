import { describe, expect, it, vi } from 'vitest';

const { mount, support } = vi.hoisted(() => ({ mount: vi.fn(), support: { on: true } }));
vi.mock('../field', () => ({ isGlyphFieldSupported: () => support.on, mountGlyphField: mount }));

import { voiceOrb } from './voice-orb';
import { useFakeDom } from './fake-dom-2a';

const dom = useFakeDom(mount, support);
const { env, advance, run, flush, element, as, canvases } = dom;

describe('voiceOrb', () => {
  it('mounts a decorative field reaching 8% past the orb, and cleans up', () => {
    const el = element('BUTTON');
    el.rect.width = el.rect.height = 150;
    const orb = voiceOrb(as(el));
    const [canvas] = canvases(el);
    expect(orb.supported).toBe(true);
    expect(canvas.style.left).toBe('-12px');
    expect(mount.mock.calls[0][1]).toMatchObject({ mark: 'glyph', color: 'source', contrast: 2.2 });
    advance();
    expect(env.field.setSource).toHaveBeenCalled();
    orb.destroy();
    expect(canvases(el)).toHaveLength(0);
    expect(el.style.getPropertyValue('scale')).toBe('');
    expect(el.style.getPropertyValue('--ascii-level')).toBe('');
  });
  it('follows the level with a fast attack and a slower release while listening', () => {
    const el = element('BUTTON');
    const orb = voiceOrb(as(el), { palette: 'mono' });
    expect(mount.mock.calls[0][1]).toMatchObject({ color: 'ink' });
    orb.listen();
    expect(orb.state).toBe('listening');
    expect(el.dataset.state).toBe('listening');
    orb.level(1);
    advance();
    const first = orb.current;
    expect(first).toBeGreaterThan(0.3);
    run(200);
    expect(orb.current).toBeGreaterThan(0.95);
    expect(Number(el.style.getPropertyValue('scale'))).toBeGreaterThan(1.09);
    orb.level(0);
    advance();
    expect(1 - orb.current).toBeLessThan(first);
    orb.think();
    run(600);
    expect(orb.current).toBeGreaterThan(0.08);
    expect(orb.current).toBeLessThan(0.32);
    orb.done();
    run(500);
    expect(orb.current).toBe(0);
    orb.destroy();
  });
  it('asks for the microphone only when mic() is called, and stops it on think()', async () => {
    const stop = vi.fn(), getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    class Context {
      createAnalyser() { return { fftSize: 0, getByteTimeDomainData: (a: Uint8Array) => a.fill(200) }; }
      createMediaStreamSource() { return { connect() {} }; }
      close = vi.fn(async () => {});
    }
    vi.stubGlobal('AudioContext', Context);
    const orb = voiceOrb(as(element('BUTTON')));
    expect(getUserMedia).not.toHaveBeenCalled();
    await expect(orb.mic()).resolves.toBe(true);
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(orb.state).toBe('listening');
    run(100);
    expect(orb.current).toBeGreaterThan(0.9);
    orb.think();
    expect(stop).toHaveBeenCalled();
    orb.destroy();
  });
  it('resolves false when the microphone is refused or missing', async () => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => { throw new Error('denied'); }) } });
    vi.stubGlobal('AudioContext', class {});
    const orb = voiceOrb(as(element('BUTTON')));
    await expect(orb.mic()).resolves.toBe(false);
    vi.stubGlobal('navigator', {});
    await expect(orb.mic()).resolves.toBe(false);
    await flush();
    orb.destroy();
  });
  it('draws one settled frame under reduced motion', () => {
    env.reduced = true;
    const orb = voiceOrb(as(element('BUTTON')));
    orb.listen(); orb.level(0.8);
    advance();
    expect(env.frames.size).toBe(0);
    expect(orb.current).toBeCloseTo(0.8);
    orb.destroy();
  });
  it('falls back without WebGL2 and still swells with the level', () => {
    support.on = false;
    const el = element('BUTTON');
    const orb = voiceOrb(as(el));
    expect(orb.supported).toBe(false);
    expect(canvases(el)).toHaveLength(0);
    orb.listen(); orb.level(0.5);
    expect(el.style.getPropertyValue('--ascii-level')).toBe('0.500');
    orb.destroy();
  });

  it('connects an external audio MediaStream via createMediaStreamSource and closes the owned AudioContext on destroy', () => {
    const close = vi.fn(async () => {});
    const connect = vi.fn();
    const createMediaStreamSource = vi.fn(() => ({ connect }));
    class FakeMediaStream {
      getAudioTracks() { return [{ stop() {} }]; }
    }
    class Context {
      createAnalyser() {
        return {
          fftSize: 256,
          smoothingTimeConstant: 0.78,
          frequencyBinCount: 128,
          getByteFrequencyData: (arr: Uint8Array) => arr.fill(180),
        };
      }
      createMediaStreamSource = createMediaStreamSource;
      close = close;
    }
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('AudioContext', Context);

    const stream = new FakeMediaStream() as unknown as MediaStream;
    const el = element('BUTTON');
    const orb = voiceOrb(as(el), { audio: stream });
    expect(createMediaStreamSource).toHaveBeenCalledWith(stream);
    expect(connect).toHaveBeenCalledTimes(1);
    orb.listen();
    run(120);
    expect(orb.current).toBeGreaterThan(0.7);
    orb.destroy();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps GlyphField visible and avoids mounting silkGl when custom charset, ink, look, or non-silk mode is requested', () => {
    const webglRequests: string[] = [];
    const origCreate = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate.call(document, tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGetCtx = (node as unknown as { getContext: (k: string) => unknown }).getContext.bind(node);
        (node as unknown as { getContext: (k: string) => unknown }).getContext = (k: string) => {
          if (k === 'webgl2') webglRequests.push(k);
          return origGetCtx(k);
        };
      }
      return node;
    }) as typeof document.createElement);

    const el = element('BUTTON');
    const orb = voiceOrb(as(el), { charset: ' .:+*#@', ink: '#ff5500', mode: 'ascii' });
    expect(webglRequests).toHaveLength(0);
    const [canvas] = canvases(el);
    expect(canvas).toBeDefined();
    expect(canvas.style.opacity).toBe('1');
    orb.destroy();
  });

  it('uses silkGl for 3D styles and dots/braille/ascii modes, routes charset/ink/look/draw to mountSurface, preserves paused state, and cleans up AudioContext on MediaStream error', () => {
    const webglRequests: string[] = [];
    const origCreate = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate.call(document, tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGetCtx = (node as unknown as { getContext: (k: string) => unknown }).getContext.bind(node);
        (node as unknown as { getContext: (k: string) => unknown }).getContext = (k: string) => {
          if (k === 'webgl2') webglRequests.push(k);
          return origGetCtx(k);
        };
      }
      return node;
    }) as typeof document.createElement);

    const el = element('BUTTON');
    const orb = voiceOrb(as(el), { mode: 'dots', style: 'moon' });
    // silkGl is attempted for 3D moon/dots mode (falls back cleanly to mountSurface when fake DOM returns null webgl2)
    expect(webglRequests.length).toBeGreaterThan(0);
    orb.pause();
    expect(env.field.pause).toHaveBeenCalled();
    const beforeUpdate = webglRequests.length;
    orb.update({ mode: 'braille', style: 'topographic' });
    expect(webglRequests.length).toBeGreaterThan(beforeUpdate);
    expect(env.field.pause).toHaveBeenCalledTimes(2);
    orb.destroy();

    // Custom charset / ink / look / draw still bypass silkGl and route straight to mountSurface
    webglRequests.length = 0;
    const customOrb = voiceOrb(as(element('BUTTON')), { style: 'moon', mode: 'dots', look: { cellSize: 5 } });
    expect(webglRequests).toHaveLength(0);
    customOrb.destroy();

    webglRequests.length = 0;
    const drawOrb = voiceOrb(as(element('BUTTON')), { style: 'ripple', draw: (_f, d) => d() });
    expect(webglRequests).toHaveLength(0);
    drawOrb.destroy();

    // MediaStream error closes newly created AudioContext instead of leaking it
    const close = vi.fn(async () => {});
    class FakeMediaStream { getAudioTracks() { return []; } }
    class FailingContext {
      createAnalyser() { return { fftSize: 256, smoothingTimeConstant: 0.78, frequencyBinCount: 128 }; }
      createMediaStreamSource() { throw new Error('stream failed'); }
      close = close;
      resume = vi.fn(async () => {});
    }
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('AudioContext', FailingContext);
    const orb2 = voiceOrb(as(element('BUTTON')), { audio: new FakeMediaStream() as unknown as MediaStream });
    expect(close).toHaveBeenCalledTimes(1);
    orb2.destroy();

    // Deterministic time: 0 / frame: 0 stops scheduling rAF after painting the deterministic frame (surface) and schedules 0 rAF (silkGl)
    env.frames.clear();
    const detOrb = voiceOrb(as(element('BUTTON')), { time: 0, frame: 0, mode: 'ascii' });
    advance();
    expect(env.frames.size).toBe(0);
    detOrb.destroy();

    // Test silkGl path specifically with time: 0 -> uTime must receive 0 (not performance.now()) and schedule 0 rAF
    const seenUniforms = new Map<string, number>();
    const locNames = new Map<object, string>();
    const fakeGl = new Proxy({
      VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
      ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, DEPTH_TEST: 8, LEQUAL: 9,
      BLEND: 10, ONE: 11, ONE_MINUS_SRC_ALPHA: 12, COLOR_BUFFER_BIT: 13, DEPTH_BUFFER_BIT: 14,
      TRIANGLES: 15, POINTS: 16,
      createShader: () => ({}),
      createProgram: () => ({}),
      createVertexArray: () => ({}),
      createBuffer: () => ({}),
      getShaderParameter: () => true,
      getProgramParameter: () => true,
      getUniformLocation: (_p: unknown, name: string) => { const loc = { name }; locNames.set(loc, name); return loc; },
      uniform1f: (loc: object, v: number) => { const n = locNames.get(loc); if (n) seenUniforms.set(n, v); },
    } as Record<string, unknown>, {
      get(target, prop: string) { return prop in target ? target[prop] : () => {}; },
    });
    vi.restoreAllMocks();
    const createEl = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = createEl(tag);
      if (tag.toLowerCase() === 'canvas') {
        (node as unknown as { getContext: (k: string) => unknown }).getContext = (k: string) => (k === 'webgl2' ? fakeGl : null);
      }
      return node;
    }) as typeof document.createElement);
    env.frames.clear();
    const silkDetOrb = voiceOrb(as(element('BUTTON')), { time: 0, mode: 'silk' });
    expect(seenUniforms.get('uTime')).toBe(0);
    expect(env.frames.size).toBe(0);
    silkDetOrb.destroy();
  });
});
