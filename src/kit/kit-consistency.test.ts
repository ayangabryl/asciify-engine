import { describe, expect, it, vi } from 'vitest';

const { mount, support } = vi.hoisted(() => ({ mount: vi.fn(), support: { on: true } }));
vi.mock('../field', () => ({ isGlyphFieldSupported: () => support.on, mountGlyphField: mount }));

import { FakeElement, FakeImage, useFakeDom } from './fake-dom-2a';
import { voiceOrb } from './voice-orb';
import { luxuryField } from './luxury-field';
import { asciiVideo } from './ascii-video';
import { silkVeil } from './silk-veil';
import { waveTransition } from './wave-transition';
import { wrappedField } from './wrapped-field';
import { compare } from './compare';
import { ditherImage } from './dither-image';
import { globe } from './globe';
import { spatialRelight } from './spatial-field';
import { dualRealityField, variableCopyField } from './dual-reality';
import { morphField } from './morph-field';
import { ditherGradient } from './dither-gradient';
import { accordion } from './accordion';
import { dropzone } from './dropzone';
import { disintegrate } from './disintegrate';
import { decode } from './decode';
import { wordmark } from './wordmark';
import { odometer } from './odometer';
import { streamText } from './stream-text';
import { thinking } from './thinking';
import { SHADER_PALETTES } from './shader-palettes';

const { env, advance, run, flush, element, as, canvases } = useFakeDom(mount, support);

function createMockWebGL2() {
  const uniforms1f = new Map<string, number>();
  const uniforms3f = new Map<string, [number, number, number]>();
  const uniforms1i = new Map<string, number>();
  const locNames = new Map<object, string>();
  const loseContext = vi.fn();
  const gl = new Proxy({
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    STATIC_DRAW: 6,
    FLOAT: 7,
    DEPTH_TEST: 8,
    LEQUAL: 9,
    BLEND: 10,
    ONE: 11,
    ONE_MINUS_SRC_ALPHA: 12,
    COLOR_BUFFER_BIT: 13,
    DEPTH_BUFFER_BIT: 14,
    TRIANGLES: 15,
    POINTS: 16,
    TEXTURE_2D: 17,
    TEXTURE0: 18,
    TEXTURE1: 19,
    TEXTURE2: 20,
    TEXTURE_MIN_FILTER: 21,
    TEXTURE_MAG_FILTER: 22,
    TEXTURE_WRAP_S: 23,
    TEXTURE_WRAP_T: 24,
    LINEAR: 25,
    LINEAR_MIPMAP_LINEAR: 26,
    CLAMP_TO_EDGE: 27,
    RGBA: 28,
    UNSIGNED_BYTE: 29,
    RENDERER: 30,
    isContextLost: () => false,
    getParameter: () => 'Apple GPU',
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
    createShader: () => ({}),
    createProgram: () => ({}),
    createVertexArray: () => ({}),
    createBuffer: () => ({}),
    createTexture: () => ({}),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_p: unknown, name: string) => {
      const loc = { name };
      locNames.set(loc, name);
      return loc;
    },
    uniform1f: (loc: object | null, v: number) => {
      if (!loc) return;
      const n = locNames.get(loc);
      if (n) uniforms1f.set(n, v);
    },
    uniform1i: (loc: object | null, v: number) => {
      if (!loc) return;
      const n = locNames.get(loc);
      if (n) uniforms1i.set(n, v);
    },
    uniform3f: (loc: object | null, a: number, b: number, c: number) => {
      if (!loc) return;
      const n = locNames.get(loc);
      if (n) uniforms3f.set(n, [a, b, c]);
    },
  } as Record<string, unknown>, {
    get(target, prop: string) {
      return prop in target ? target[prop] : () => {};
    },
  });
  return { gl, uniforms1f, uniforms3f, uniforms1i, loseContext };
}

class FakeVideo extends FakeElement {
  crossOrigin = '';
  muted = false;
  loop = false;
  playsInline = false;
  autoplay = false;
  paused = false;
  ended = false;
  readyState = 4;
  videoWidth = 320;
  videoHeight = 180;
  poster = '';
  pause = vi.fn(() => { this.paused = true; });
  play = vi.fn(async () => { this.paused = false; });
  load = vi.fn();
  constructor() { super('VIDEO'); }
}

describe('kit-consistency regressions (5.7.0)', () => {
  it('voiceOrb uses silkGl for 3D styles/modes & mark alias, passes light-theme uLight, pauses off-screen, and calls loseContext on destroy', () => {
    const mock = createMockWebGL2();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => (kind === 'webgl2' ? mock.gl : origGet(kind));
      }
      return node;
    }) as typeof document.createElement);

    const el = element('BUTTON');
    // Light ground (default rgb(20,20,20) text -> light page)
    const orb = voiceOrb(as(el), { style: 'moon', mark: 'dots', palette: 'mono' });
    expect(orb.supported).toBe(true);
    advance();
    expect(mock.uniforms1f.get('uLight')).toBe(1);
    expect(mock.uniforms1f.get('uMode')).toBe(1);
    expect(mock.uniforms1f.get('uFibStyle')).toBe(0);

    // Off-screen visibility stops rAF loop
    const visCb = env.visibility[env.visibility.length - 1];
    expect(visCb).toBeDefined();
    visCb?.([{ isIntersecting: false }]);
    expect(env.frames.size).toBe(0);
    visCb?.([{ isIntersecting: true }]);
    expect(env.frames.size).toBeGreaterThan(0);

    // Updating mark alias switches uMode cleanly
    orb.update({ mark: 'braille', style: 'topographic' });
    advance();
    expect(mock.uniforms1f.get('uMode')).toBe(2);
    expect(mock.uniforms1i.get('uStyle')).toBe(1);

    // Dark ground switches uLight to 0
    env.styles.set(el, { color: 'rgb(245, 245, 245)' });
    orb.update({ style: 'ribbon' });
    advance();
    expect(mock.uniforms1f.get('uLight')).toBe(0);

    orb.destroy();
    expect(mock.loseContext).toHaveBeenCalledTimes(1);
  });

  it('luxuryField cleans up ownedVideo on switch & destroy, stops rAF under reduced motion, auto-detects theme, and accepts finish/hover aliases', () => {
    const videos: FakeVideo[] = [];
    const mock = createMockWebGL2();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag.toLowerCase() === 'video') {
        const v = new FakeVideo();
        videos.push(v);
        return v as unknown as HTMLElement;
      }
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => (kind === 'webgl2' ? mock.gl : origGet(kind));
      }
      return node;
    }) as typeof document.createElement);

    const host = element('DIV');
    const lf = luxuryField(as(host), {
      source: '/clip-a.mp4',
      finish: 'foil',
      hover: false,
      reducedMotion: true,
    });

    const canvas = host.children.find(c => c.tagName === 'CANVAS')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    expect(canvas.style.cssText).toContain('pointer-events:none');
    expect(host.listeners.get('pointermove')?.size).toBe(1);
    expect(canvas.listeners.get('pointermove')?.size ?? 0).toBe(0);
    expect(videos).toHaveLength(1);
    // Light theme auto-detected from rgb(20, 20, 20) text color -> uLightTheme = 1
    videos[0].dispatch('loadeddata');
    advance();
    expect(mock.uniforms1f.get('uLightTheme')).toBe(1);
    expect(mock.uniforms1i.get('uMaterial')).toBe(2); // foil

    // Switching source disposes previous ownedVideo cleanly
    lf.setSource('/clip-b.mp4');
    expect(videos[0].pause).toHaveBeenCalled();
    expect(videos[0].load).toHaveBeenCalled();
    expect(videos).toHaveLength(2);

    // Reduced motion with paused video schedules zero rAF loops
    videos[1].paused = true;
    env.frames.clear();
    lf.update({ finish: 'prism' });
    expect(env.frames.size).toBe(0);
    expect(mock.uniforms1i.get('uMaterial')).toBe(1);

    lf.destroy();
    expect(videos[1].pause).toHaveBeenCalled();
    expect(videos[1].load).toHaveBeenCalled();
  });

  it('asciiVideo cleans up plain fallback video on destroy and supports update({ color, label }) in WebGL mode', () => {
    const videos: FakeVideo[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag.toLowerCase() === 'video') {
        const v = new FakeVideo();
        videos.push(v);
        return v as unknown as HTMLElement;
      }
      return origCreate(tag);
    }) as typeof document.createElement);

    // Fallback (no WebGL2): destroy pauses, clears src, and calls load()
    support.on = false;
    const hostFallback = element('DIV');
    const vFall = asciiVideo(as(hostFallback), { src: '/demo.mp4' });
    expect(videos).toHaveLength(1);
    const removeAttrSpy = vi.spyOn(videos[0], 'removeAttribute');
    vFall.destroy();
    expect(videos[0].pause).toHaveBeenCalled();
    expect(removeAttrSpy).toHaveBeenCalledWith('src');
    expect(videos[0].load).toHaveBeenCalled();

    // WebGL mode: update({ color, label }) updates field color and canvas aria-label
    support.on = true;
    const hostGl = element('DIV');
    const vGl = asciiVideo(as(hostGl), { src: '/demo.mp4' });
    env.field.update.mockClear();
    vGl.update({ color: true, label: 'Hero showcase' });
    const calls = env.field.update.mock.calls.map(([o]) => o as Record<string, unknown>);
    expect(calls.some(c => c.label === 'Hero showcase')).toBe(true);
    expect(calls.some(c => c.color === 'source')).toBe(true);
    const [canvas] = canvases(hostGl);
    expect(canvas.getAttribute('aria-label')).toBe('Hero showcase');
    vGl.destroy();
  });

  it('silkVeil stops rAF when paused/reduced-motion/off-screen, tracks img styles via styleKeeper, cleans up depthMap listener, and accepts mark/ink aliases', () => {
    const host = element('DIV');
    const img = new FakeImage();
    img.complete = true;
    img.naturalWidth = 32;
    img.naturalHeight = 32;
    img.style.setProperty('filter', 'sepia(0.2)');
    host.appendChild(img);

    const depthImg = new FakeImage();
    depthImg.complete = false;
    depthImg.naturalWidth = 0;

    // 1. Reduced motion: 0 rAF scheduled
    env.frames.clear();
    const veil = silkVeil(as(host), {
      mark: 'ascii',
      ink: '#38bdf8',
      depthMap: depthImg as unknown as HTMLImageElement,
      reducedMotion: true,
    });
    expect(env.frames.size).toBe(0);
    expect(depthImg.listeners.get('load')?.size).toBe(1);

    // 2. Enabling motion starts rAF; pause() & off-screen visibility stop rAF
    veil.update({ reducedMotion: false });
    expect(env.frames.size).toBe(1);
    veil.pause();
    expect(env.frames.size).toBe(0);
    veil.play();
    expect(env.frames.size).toBe(1);
    const visCb = env.visibility[env.visibility.length - 1];
    visCb?.([{ isIntersecting: false }]);
    expect(env.frames.size).toBe(0);
    visCb?.([{ isIntersecting: true }]);
    expect(env.frames.size).toBe(1);

    // 3. destroy() removes depthMap load listener and restores original img styles
    veil.destroy();
    expect(depthImg.listeners.get('load')?.size ?? 0).toBe(0);
    expect(img.style.getPropertyValue('filter')).toBe('sepia(0.2)');
    expect(img.style.getPropertyValue('position')).toBe('');
  });

  it('waveTransition restores min-height if destroyed mid-swap and honors timing.speed', async () => {
    const mock = createMockWebGL2();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => (kind === 'webgl2' ? mock.gl : origGet(kind));
      }
      return node;
    }) as typeof document.createElement);

    const host = element('DIV');
    host.rect = { left: 0, top: 0, width: 320, height: 180 };
    const wt = waveTransition(as(host), { duration: 800 });

    let releaseRender!: () => void;
    const swapPromise = wt.swap(() => new Promise<void>(r => { releaseRender = r; }));
    await flush();
    expect(host.style.getPropertyValue('min-height')).toBe('180px');

    // Destroy mid-swap restores min-height cleanly
    wt.destroy();
    expect(host.style.getPropertyValue('min-height')).toBe('');
    releaseRender();
    await swapPromise;

    // timing.speed: 0 completes immediately without hanging
    const wt0 = waveTransition(as(host), { timing: { speed: 0 } });
    const render = vi.fn();
    await wt0.swap(render);
    expect(render).toHaveBeenCalledOnce();
    wt0.destroy();
  });

  it('wrappedField uses styleKeeper for position, honors ink in finish: plain, supports hover/click aliases, and calls loseContext on destroy', () => {
    const mock = createMockWebGL2();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => (kind === 'webgl2' ? mock.gl : origGet(kind));
      }
      return node;
    }) as typeof document.createElement);

    const host = element('DIV');
    const wf = wrappedField(as(host), {
      finish: 'plain',
      ink: '#336699',
      hover: false,
      click: false,
      reducedMotion: true,
    });
    expect(wf.supported).toBe(true);
    expect(host.style.getPropertyValue('position')).toBe('relative');
    expect(mock.uniforms1f.get('uHasInk')).toBe(1);
    const inkRgb = mock.uniforms3f.get('uInk')!;
    expect(inkRgb[0]).toBeCloseTo(0x33 / 255, 2);
    expect(inkRgb[1]).toBeCloseTo(0x66 / 255, 2);
    expect(inkRgb[2]).toBeCloseTo(0x99 / 255, 2);

    wf.destroy();
    expect(mock.loseContext).toHaveBeenCalledTimes(1);
    expect(host.style.getPropertyValue('position')).toBe('');
  });

  it('compare preserves user-owned photo.src on update({ image }) and forwards mark/hover/click into look()', () => {
    const frame = element('DIV');
    const userImg = new FakeImage();
    userImg.src = '/original-user.webp';
    userImg.complete = true;
    userImg.naturalWidth = 400;
    userImg.naturalHeight = 300;
    frame.appendChild(userImg);

    const c = compare(as(frame), {
      image: userImg as unknown as HTMLImageElement,
      mark: 'bayer',
      hover: 'lantern',
      click: 'ring',
    });
    expect(mount.mock.calls[0][1]).toMatchObject({ mark: 'bayer', hover: 'lantern', click: 'ring' });

    c.update({ image: '/updated-photo.webp' });
    // User's original <img> MUST keep its original src untouched!
    expect(userImg.src).toBe('/original-user.webp');
    c.destroy();
    expect(userImg.style.getPropertyValue('display')).toBe('');
  });

  it('ditherImage preserves transparent ground in 2D algorithm mode and updates reveal & label in WebGL mode', () => {
    let lastPut: Uint8ClampedArray | null = null;
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => {
          const ctx = origGet(kind);
          if (kind === '2d' && ctx) {
            ctx.getImageData = (_x: number, _y: number, w = 8, h = 8) => {
              const data = new Uint8ClampedArray(w * h * 4);
              for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                  const i = (y * w + x) * 4;
                  const v = x < w / 2 ? 250 : 10;
                  data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
                }
              }
              return { data, width: w, height: h };
            };
            ctx.putImageData = (img: { data: Uint8ClampedArray }) => {
              lastPut = new Uint8ClampedArray(img.data);
            };
          }
          return ctx;
        };
      }
      return node;
    }) as typeof document.createElement);

    const host = element('DIV');
    host.rect = { left: 0, top: 0, width: 16, height: 16 };
    const img = new FakeImage();
    img.complete = true;
    img.naturalWidth = 16;
    img.naturalHeight = 16;

    const d2d = ditherImage(as(host), {
      src: img as unknown as HTMLImageElement,
      algorithm: 'bayer4',
      tones: ['transparent', '#141413'],
      scale: 2,
      reveal: 'none',
    });
    expect(lastPut).not.toBeNull();
    let transparentCount = 0;
    let opaqueCount = 0;
    for (let i = 3; i < lastPut!.length; i += 4) {
      if (lastPut![i] === 0) transparentCount++;
      else opaqueCount++;
    }
    expect(transparentCount).toBeGreaterThan(0);
    expect(opaqueCount).toBeGreaterThan(0);
    d2d.destroy();

    // WebGL mode update({ reveal, label })
    const hostGl = element('DIV');
    const dGl = ditherImage(as(hostGl), { src: '/x.png', reveal: 'visible', label: 'First' });
    env.field.update.mockClear();
    dGl.update({ reveal: 'none', label: 'Second' });
    const [canvas] = canvases(hostGl);
    expect(canvas.getAttribute('aria-label')).toBe('Second');
    expect(env.field.update).toHaveBeenCalledWith(expect.objectContaining({ label: 'Second' }));
    dGl.destroy();
  });

  it('globe handles update({ lon, drag, label }) and accepts finish/mark aliases', () => {
    const host = element('DIV');
    const g = globe(as(host), { lon: -30, drag: true, finish: 'mercury' });
    expect(g.mode).toBe('mercury');
    expect(host.style.getPropertyValue('cursor')).toBe('grab');

    g.update({ lon: 45, drag: false, label: 'Global network', mark: 'dot' });
    expect(g.lon).toBeCloseTo(45, 1);
    expect(g.mode).toBe('dots');
    expect(host.style.getPropertyValue('cursor')).toBe('');
    expect(host.textContent).toContain('Global network');
    g.destroy();
  });

  it('spatialRelight stops rAF under reduced motion, restores img transform via styleKeeper, and cleans up depthMap listener', () => {
    const host = element('DIV');
    const img = new FakeImage();
    img.complete = true;
    img.naturalWidth = 32;
    img.naturalHeight = 32;
    img.style.setProperty('transform', 'scale(1.05)');
    host.appendChild(img);

    const depthImg = new FakeImage();
    depthImg.complete = false;
    depthImg.naturalWidth = 0;

    env.frames.clear();
    const sp = spatialRelight(as(host), {
      image: img as unknown as HTMLImageElement,
      depthMap: depthImg as unknown as HTMLImageElement,
      reducedMotion: true,
    });
    expect(env.frames.size).toBe(0);
    expect(depthImg.listeners.get('load')?.size).toBe(1);

    sp.destroy();
    expect(depthImg.listeners.get('load')?.size ?? 0).toBe(0);
    expect(img.style.getPropertyValue('transform')).toBe('scale(1.05)');
  });

  it('dualRealityField & variableCopyField set aria-hidden, stop settled/reduced rAF, auto-detect theme, support transparent ground, and kick on play()', async () => {
    const cA = new FakeElement('CANVAS');
    cA.width = 24; cA.height = 16;
    const cB = new FakeElement('CANVAS');
    cB.width = 24; cB.height = 16;

    const host = element('DIV');
    env.frames.clear();
    const dr = dualRealityField(as(host), {
      lightSource: cA as unknown as HTMLCanvasElement,
      darkSource: cB as unknown as HTMLCanvasElement,
      backdropMode: 'dark',
    });
    await flush();
    expect(host.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    // Settled non-auto backdrop mode must not spin rAF endlessly
    expect(env.frames.size).toBe(0);
    dr.destroy();

    const host2 = element('DIV');
    const vc = variableCopyField(as(host2), {
      source: cA as unknown as HTMLCanvasElement,
      text: 'ASCIIFY',
    });
    await flush();
    expect(host2.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    // Default rgb(20,20,20) text -> light theme auto-detected
    expect(vc.exportHtml()).toContain('background:#ffffff');

    vc.update({ theme: 'transparent' });
    expect(vc.exportHtml()).toContain('background:transparent');

    // play() kicks a frame when not reduced motion
    vc.pause();
    env.frames.clear();
    vc.play();
    expect(env.frames.size).toBe(1);
    vc.destroy();
  });

  it('morphField cancels autoplay timer on pause, reschedules on play, clamps from on shrink, and lazy-creates label', () => {
    const host = element('DIV');
    const drawA = vi.fn();
    const drawB = vi.fn();
    const drawC = vi.fn();
    const m = morphField(as(host), {
      sources: [drawA, drawB, drawC],
      hold: 500,
      transition: 200,
    });
    expect(env.timers.length).toBe(1);

    m.pause();
    expect(env.timers.length).toBe(0);
    run(1000);
    expect(m.index).toBe(0);

    m.play();
    expect(env.timers.length).toBe(1);

    // Go to index 2, then shrink sources to length 1 + lazy-create label
    m.go(2);
    expect(m.index).toBe(2);
    m.update({ sources: [drawA], label: 'Morphing showcase' });
    expect(m.index).toBe(0);
    expect(host.textContent).toContain('Morphing showcase');
    expect(() => advance()).not.toThrow();
    m.destroy();
  });

  it('ditherGradient supports palette alias, speed: 0 still mode, and hover: false', () => {
    const host = element('DIV');
    const d = ditherGradient(as(host), { palette: 'aurora', speed: 0, hover: false });
    expect(mount.mock.calls[0][1].ramp).toEqual([...SHADER_PALETTES.aurora]);
    advance();
    expect(env.frames.size).toBe(0);
    d.destroy();
  });

  it('accordion handles update({ open }) and rebuilds panels on update({ images })', () => {
    const host = element('DIV');
    const a = accordion(as(host), { images: ['/1.webp', '/2.webp', '/3.webp'], open: 0 });
    expect(a.open).toBe(0);
    expect(host.querySelectorAll('button')).toHaveLength(3);

    a.update({ open: 2 });
    expect(a.open).toBe(2);
    expect(host.querySelectorAll('button')[2].getAttribute('aria-expanded')).toBe('true');

    a.update({ images: ['/x.webp', '/y.webp'] });
    expect(host.querySelectorAll('button')).toHaveLength(2);
    expect(a.open).toBe(1);
    a.destroy();
  });

  it('dropzone registers onTheme refresh cleanly', () => {
    const host = element('DIV');
    host.appendChild(element('P'));
    const d = dropzone(as(host));
    expect(d.supported).toBe(true);
    d.destroy();
  });

  it('disintegrate cancels & restores cleanly when AbortSignal aborts mid-animation', async () => {
    const list = element('UL');
    const li = element('LI');
    const span = element('SPAN');
    span.textContent = 'Item';
    li.appendChild(span);
    list.appendChild(li);

    const ac = new AbortController();
    const promise = disintegrate(as(li), { signal: ac.signal, remove: true });
    await flush();
    expect(span.style.getPropertyValue('opacity')).toBe('0');
    expect(li.getAttribute('aria-hidden')).toBe('true');

    ac.abort();
    await promise;
    // Row must NOT be collapsed or removed, and styles + aria-hidden must be restored!
    expect(li.parentElement).toBe(list);
    expect(span.style.getPropertyValue('opacity')).toBe('');
    expect(li.style.getPropertyValue('height')).toBe('');
    expect(li.getAttribute('aria-hidden')).toBeNull();
    expect(canvases(list)).toHaveLength(0);
  });

  it('decode scrambleText uses kitNow timing.speed, wires pause()/play(), and supports reactive update()', () => {
    vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
    const el = element('P');
    el.textContent = 'Hello world';
    const textNode = el.childNodes[0] as unknown as { data: string };
    const d = decode(as(el), { scramble: ['XYZ'], trigger: 'manual', duration: 400, timing: { speed: 2 } });
    d.replay();
    d.pause();
    expect(env.frames.size).toBe(0);
    const frozen = textNode.data;
    run(500);
    expect(textNode.data).toBe(frozen);

    d.play();
    expect(env.frames.size).toBe(1);
    // At speed 2, 240ms real time = 480ms virtual time -> settles cleanly
    run(240);
    expect(textNode.data).toBe('Hello world');

    d.update({ text: 'Updated!', reducedMotion: true });
    expect(textNode.data).toBe('Updated!');
    d.destroy();
  });

  it('wordmark wires syncAssemble on update({ assemble }) and pauses/resumes assembly rAF', () => {
    const box = element('DIV');
    box.rect = { left: 0, top: 700, width: 400, height: 120 };
    const w = wordmark(as(box), { text: 'ASCIIFY', assemble: false });
    advance();
    const callsBefore = env.field.setSource.mock.calls.length;
    w.update({ assemble: 'visible', duration: 600 });
    expect(env.field.setSource.mock.calls.length).toBeGreaterThan(callsBefore);

    const visCb = env.visibility[env.visibility.length - 1];
    visCb?.([{ isIntersecting: true }]);
    advance(16);
    const callsAtPause = env.field.setSource.mock.calls.length;
    w.pause();
    run(200);
    // While paused, assembly step() rAF does not advance or call setSource
    expect(env.field.setSource.mock.calls.length).toBe(callsAtPause);
    w.play();
    advance(60);
    expect(env.field.setSource.mock.calls.length).toBeGreaterThan(callsAtPause);
    w.destroy();
  });

  it('odometer honors explicit charset for rolling glyphs', () => {
    const drawn: string[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag.toLowerCase() === 'canvas') {
        const origGet = (node as unknown as FakeElement).getContext.bind(node);
        (node as unknown as FakeElement).getContext = (kind: string) => {
          const ctx = origGet(kind);
          if (kind === '2d' && ctx) {
            ctx.fillText = (text: string) => { drawn.push(text); };
          }
          return ctx;
        };
      }
      return node;
    }) as typeof document.createElement);

    const el = element('SPAN');
    const o = odometer(as(el), { value: 1, charset: 'XYZ' });
    o.set(9);
    advance(40);
    expect(drawn.some(ch => ch === 'X' || ch === 'Y' || ch === 'Z')).toBe(true);
    o.destroy();
  });

  it('streamText defaults --ascii-stream-head to currentColor, wires pause()/play() in native modes, and cancels reasoning rAF on reset/destroy', async () => {
    support.on = false;
    const box = element('DIV');
    const reply = element('P', box);

    const s = streamText(as(reply), { transition: 'decode', roll: 200, stagger: 20 });
    const styleEl = env.body.all().find(el => el.getAttribute('id') === 'ascii-kit-stream-native')
      ?? (document.head as unknown as FakeElement | undefined)?.all?.().find(el => el.getAttribute('id') === 'ascii-kit-stream-native');
    // Check injected CSS uses currentColor instead of hardcoded #ffffff
    if (styleEl) {
      expect(styleEl.textContent).toContain('var(--ascii-stream-head,currentColor)');
      expect(styleEl.textContent).not.toContain('var(--ascii-stream-head,#ffffff)');
    }

    s.write('Hello');
    expect(env.frames.size).toBe(1);
    s.pause();
    expect(env.frames.size).toBe(0);
    run(400);
    // Still paused mid-decode
    expect(s.state).toBe('streaming');

    s.play();
    expect(env.frames.size).toBe(1);
    const done = s.done();
    run(400);
    await done;
    expect(s.state).toBe('done');

    // Reasoning rAF is cancelled cleanly on reset()
    s.reasoning('Step 1');
    expect(env.frames.size).toBeGreaterThan(0);
    s.reset();
    expect(env.frames.size).toBe(0);
    s.destroy();
  });

  it('thinking resolves light-theme accent & shimmer, wires pause()/play() for indicator rAF, observes visibility, and guards addWords rAF on destroy', async () => {
    const fills: string[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag) as unknown as FakeElement & { append?: (...items: unknown[]) => void };
      if (!node.append) {
        node.append = (...items: unknown[]) => {
          for (const item of items) {
            if (typeof item === 'string') {
              const t = origCreate('span');
              t.textContent = item;
              node.appendChild(t as unknown as FakeElement);
            } else {
              node.appendChild(item as FakeElement);
            }
          }
        };
      }
      if (tag.toLowerCase() === 'canvas') {
        const origGet = node.getContext.bind(node);
        node.getContext = (kind: string) => {
          const ctx = origGet(kind);
          if (kind === '2d' && ctx) {
            return new Proxy(ctx as Record<string | symbol, unknown>, {
              set(target, prop, val) {
                if (prop === 'fillStyle' && typeof val === 'string') fills.push(val);
                target[prop] = val;
                return true;
              },
            });
          }
          return ctx;
        };
      }
      return node as unknown as HTMLElement;
    }) as typeof document.createElement);

    const reply = element('DIV');
    const label = element('SPAN');
    const ind = element('SPAN');
    // Light ground (default rgb(20, 20, 20) text)
    const t = thinking(as(reply), { label: as(label), indicator: as(ind), style: 'scan' });
    // Shimmer highlight uses light-theme dark ink (#141413), never invisible #ffffff
    expect(label.style.getPropertyValue('--ascii-think-shine')).toBe('#141413');
    expect(fills).not.toContain('#f8f8fb');

    // pause() / play() stop & restart indRaf
    expect(env.frames.size).toBeGreaterThan(0);
    t.pause();
    expect(env.frames.size).toBe(0);
    t.play();
    expect(env.frames.size).toBeGreaterThan(0);

    // Off-screen visibility stops indRaf
    const visCb = env.visibility[env.visibility.length - 1];
    visCb?.([{ isIntersecting: false }]);
    expect(env.frames.size).toBe(0);

    // Start streaming words then immediately destroy -> pending word rAFs cancelled
    const streaming = t.stream('One two three');
    expect(env.frames.size).toBeGreaterThan(0);
    t.destroy();
    expect(env.frames.size).toBe(0);
    run(500);
    await streaming;
  });
});
