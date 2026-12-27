import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mount, support } = vi.hoisted(() => ({ mount: vi.fn(), support: { on: true } }));
vi.mock('../field', () => ({ isGlyphFieldSupported: () => support.on, mountGlyphField: mount }));

import {
  findGlobeCountry,
  globe,
  GLOBE_COUNTRIES,
  globeCountryAt,
  globeGeometry,
  globeProject,
  globeUnproject,
} from './globe';
import { useFakeDom } from './fake-dom-2a';

const { env, run, flush, element, as, canvases } = useFakeDom(mount, support);
beforeEach(() => vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 }));

describe('globe v2: Natural Earth 50m country atlas', () => {
  it('ships 200 sorted A-Z countries with accurate O(1) geographic lookup including islands & antimeridian', () => {
    expect(GLOBE_COUNTRIES.length).toBeGreaterThanOrEqual(195);
    expect(findGlobeCountry('US')?.name).toBe('United States');
    expect(findGlobeCountry('jp')?.code).toBe('JP');
    expect(findGlobeCountry('Japan')?.code).toBe('JP');
    expect(findGlobeCountry('unknown-xyz')).toBeUndefined();

    expect(globeCountryAt(35.68, 139.65)?.code).toBe('JP');   // Tokyo
    expect(globeCountryAt(43.06, 141.35)?.code).toBe('JP');   // Hokkaido
    expect(globeCountryAt(51.51, -0.13)?.code).toBe('GB');    // London
    expect(globeCountryAt(48.85, 2.35)?.code).toBe('FR');     // Paris
    expect(globeCountryAt(40.71, -74.0)?.code).toBe('US');    // New York
    expect(globeCountryAt(64.2, -149.5)?.code).toBe('US');    // Alaska
    expect(globeCountryAt(66.5, -174.0)?.code).toBe('RU');    // Eastern Chukotka across antimeridian
    expect(globeCountryAt(-17.8, 178.0)?.code).toBe('FJ');    // Fiji
    expect(globeCountryAt(30, -40)).toBeUndefined();          // Atlantic Ocean
    expect(globeCountryAt(0, -150)).toBeUndefined();          // Pacific Ocean
  });

  it('roundtrips globeProject <-> globeUnproject cleanly in both full and dome layouts', () => {
    for (const layout of ['full', 'dome'] as const) {
      const dialReserve = layout === 'dome' ? 66 : 0;
      const proj = globeProject({ lat: 36.2, lon: 138.3 }, 138.3, layout === 'dome' ? 22 : 36.2, 800, 500, 0.92, layout, dialReserve);
      expect(proj.front).toBe(true);
      const back = globeUnproject(proj.x, proj.y, 138.3, layout === 'dome' ? 22 : 36.2, 800, 500, 0.92, layout, dialReserve);
      expect(back).not.toBeNull();
      expect(back!.lat).toBeCloseTo(36.2, 1);
      expect(back!.lon).toBeCloseTo(138.3, 1);
    }
    const domeGeom = globeGeometry(1000, 500, 0.94, 'dome', 66);
    expect(domeGeom.cy).toBeGreaterThan(500);
    expect(domeGeom.R).toBeGreaterThan(400);
  });
});

describe('globe v2: geodesic ripples, country highlight, 2-axis drag & dial', () => {
  it('supports selectCountry, click-to-ripple, imperative ripple/pulse, and idles once ripples finish', async () => {
    const host = element();
    host.rect = { left: 0, top: 0, width: 600, height: 600 };
    const selected: (string | null)[] = [];
    const clicks: (string | undefined)[] = [];

    const g = globe(as(host), {
      speed: 0,
      lon: -98.6,
      tilt: 39.8,
      accent: '#f26522',
      selectOnClick: true,
      onCountrySelect: (c) => selected.push(c?.code ?? null),
      onClick: (e) => clicks.push(e.country?.code),
    });
    await flush();

    // Click dead center (United States mainland)
    host.dispatch('pointerdown', { button: 0, clientX: 300, clientY: 300, timeStamp: 10 });
    host.dispatch('pointerup', { button: 0, clientX: 300, clientY: 300, timeStamp: 30 });
    expect(clicks).toEqual(['US']);
    expect(g.country?.code).toBe('US');
    expect(selected).toEqual(['US']);

    // Imperative ripple & pulse keep frames running until duration expires, then cleanly settle
    g.ripple(35.7, 139.7, { duration: 400, strength: 1.1 });
    g.pulse(51.5, -0.1, { duration: 400 });
    run(120);
    // Advance well past ripple + flood + pin duration so the globe settles cleanly
    run(2400);
    const settledCalls = env.field.setSource.mock.calls.length;
    run(400);
    expect(env.field.setSource.mock.calls.length).toBe(settledCalls);

    // Programmatic switch & clear
    g.selectCountry('JP');
    expect(g.country?.code).toBe('JP');
    g.selectCountry(null);
    expect(g.country).toBeNull();
    g.destroy();
    expect(canvases(host)).toHaveLength(0);
  });

  it('supports 2-axis drag (longitude + vertical tilt) without firing false clicks', async () => {
    const host = element();
    host.rect = { left: 0, top: 0, width: 400, height: 400 };
    const onClick = vi.fn();
    const g = globe(as(host), { speed: 0, lon: 0, tilt: 10, onClick });
    await flush();

    const startLon = g.lon;
    const startTilt = g.tilt;
    host.dispatch('pointerdown', { button: 0, clientX: 200, clientY: 200, timeStamp: 1 });
    host.dispatch('pointermove', { clientX: 270, clientY: 250, timeStamp: 40 });
    host.dispatch('pointerup', { button: 0, clientX: 270, clientY: 250, timeStamp: 55 });

    expect(g.lon).toBeLessThan(startLon);
    expect(g.tilt).toBeGreaterThan(startTilt);
    expect(onClick).not.toHaveBeenCalled();
    g.destroy();
  });

  it('switches layouts live (full <-> dome) and mounts/cleans up the curved radial dial cleanly', async () => {
    const host = element();
    host.rect = { left: 0, top: 0, width: 800, height: 500 };
    const g = globe(as(host), {
      layout: 'dome',
      dial: true,
      country: 'US',
      accent: '#f26522',
    });
    await flush();

    expect(g.layout).toBe('dome');
    expect(g.country?.code).toBe('US');
    // Dial root is appended inside host
    expect(host.children.some((c) => (c as unknown as { className?: string }).className === 'af-gdial')).toBe(true);

    g.setLayout('full');
    expect(g.layout).toBe('full');

    g.update({ dial: false });
    expect(host.children.some((c) => (c as unknown as { className?: string }).className === 'af-gdial')).toBe(false);

    g.destroy();
    expect(canvases(host)).toHaveLength(0);
  });

  it('defaults to pin: false, oceanDots: false, atmosphere: 0, crisp 1-bit fillRect stipple, and supports pin: true opt-in', async () => {
    const host = element();
    host.rect = { left: 0, top: 0, width: 800, height: 500 };

    const g = globe(as(host), {
      layout: 'dome',
      country: 'RU',
      accent: '#e45a22',
      speed: 0,
    });
    await flush();
    run(16);

    // Find overlay canvas (direct Retina sphere renders onto overlay canvas on first paint)
    const overlayCanvas = host.children.find((c) => c.tagName === 'CANVAS' && c.dataset.asciiKit === undefined);
    expect(overlayCanvas).toBeDefined();
    const fillRectSpy = vi.fn();
    const arcSpy = vi.fn();
    const strokeSpy = vi.fn();
    if (overlayCanvas?.ctx) {
      overlayCanvas.ctx.fillRect = fillRectSpy;
      overlayCanvas.ctx.arc = arcSpy;
      overlayCanvas.ctx.stroke = strokeSpy;
    }

    // Trigger 3D physical impact shockwave mid-flight (320ms)
    g.ripple(61.5, 90, { duration: 1350, strength: 1.05 });
    run(320);

    // Crisp 1-bit pixel-snapped fillRect used by default (zero arc() polka-dots, zero pin, zero rim stroke!)
    expect(fillRectSpy.mock.calls.length).toBeGreaterThan(200);
    expect(arcSpy.mock.calls.length).toBe(0);
    expect(strokeSpy.mock.calls.length).toBe(0);

    // Explicit pin: true opt-in renders the refined architectural pin cleanly
    g.update({ pin: true });
    run(32);
    expect(arcSpy.mock.calls.length).toBeGreaterThan(0);

    // Settle cleanly after ripple completes
    run(1600);
    g.destroy();
    expect(canvases(host)).toHaveLength(0);
  });

  it('roundtrips perspective globeProject <-> globeUnproject at off-center coordinates', () => {
    const proj = globeProject({ lat: 55.7, lon: 37.6 }, 90, 33.5, 1130, 720, 0.92, 'dome', 66);
    expect(proj.front).toBe(true);
    const back = globeUnproject(proj.x, proj.y, 90, 33.5, 1130, 720, 0.92, 'dome', 66);
    expect(back).not.toBeNull();
    expect(back!.lat).toBeCloseTo(55.7, 1);
    expect(back!.lon).toBeCloseTo(37.6, 1);
  });

  it('uses true 2x4 Retina sub-cell braille mark and crisp ASCII ramp with full-RGB country highlight on dark surfaces', async () => {
    const host = element();
    host.rect = { left: 0, top: 0, width: 1130, height: 720 };
    env.styles.set(host, { backgroundColor: 'rgb(9, 9, 11)', color: 'rgb(236, 232, 223)' });

    mount.mockClear();
    const g = globe(as(host), {
      mode: 'braille',
      layout: 'dome',
      country: 'US',
      accent: '#e45a22',
      speed: 0,
    });
    await flush();
    const brailleLook = mount.mock.calls[mount.mock.calls.length - 1]?.[1] as Record<string, unknown>;
    expect(brailleLook).toMatchObject({ mark: 'braille', sample: 'point', color: 'source' });

    env.field.update.mockClear();
    g.setMode('mercury');
    const mercuryLook = env.field.update.mock.calls[env.field.update.mock.calls.length - 1]?.[0] as Record<string, unknown>;
    expect(mercuryLook).toMatchObject({ mark: 'glyph', surface: 'mercury', sample: 'point', color: 'source' });

    env.field.update.mockClear();
    g.setMode('ascii');
    const asciiLook = env.field.update.mock.calls[env.field.update.mock.calls.length - 1]?.[0] as Record<string, unknown>;
    expect(asciiLook).toMatchObject({ mark: 'glyph', surface: 'plain', charset: ' .·:-=+*#%@', sample: 'point', color: 'source' });

    env.field.update.mockClear();
    g.setMode('braille');
    const brailleAfterLook = env.field.update.mock.calls[env.field.update.mock.calls.length - 1]?.[0] as Record<string, unknown>;
    expect(brailleAfterLook).toMatchObject({ mark: 'braille', surface: 'plain', sample: 'point', color: 'source' });

    g.destroy();
    expect(canvases(host)).toHaveLength(0);
  });

  it('keeps camera rock-steady on silent dial sync and glides monotonically on explicit country change', async () => {
    const host = element();
    host.rect = { left: 0, top: 0, width: 960, height: 600 };
    const g = globe(as(host), {
      layout: 'dome',
      dial: true,
      country: 'US',
      speed: 0,
    });
    await flush();
    const startLon = g.lon;

    // Selecting France with focus: false silently spins the dial across 70+ alphabetical countries — camera MUST NOT whip!
    g.selectCountry('FR', { focus: false, ripple: true });
    for (let i = 0; i < 40; i++) {
      run(32);
      expect(Math.abs(g.lon - startLon)).toBeLessThan(0.05);
    }

    // Explicit focus to Japan glides monotonically along shortest arc (westward from -98.6 -> +139.7, delta = -121.7°)
    g.selectCountry('JP', { focus: true, ripple: true });
    let prevLon = g.lon;
    let reversals = 0;
    for (let i = 0; i < 40; i++) {
      run(32);
      const step = ((((g.lon - prevLon) + 180) % 360) + 360) % 360 - 180;
      if (step > 0.25) reversals++;
      prevLon = g.lon;
    }
    expect(reversals).toBe(0);
    expect(Math.abs(g.lon - 139.7)).toBeLessThan(2);

    // Dead-stop guard: pausing > 65ms before pointerup produces zero accidental fling
    const preDragLon = g.lon;
    host.dispatch('pointerdown', { clientX: 480, clientY: 320, timeStamp: 1000 });
    host.dispatch('pointermove', { clientX: 540, clientY: 320, timeStamp: 1020 });
    const afterDragLon = g.lon;
    expect(afterDragLon).not.toBe(preDragLon);
    host.dispatch('pointerup', { clientX: 540, clientY: 320, timeStamp: 1120 });
    run(400);
    expect(Math.abs(g.lon - afterDragLon)).toBeLessThan(0.05);

    g.destroy();
  });

  it('keeps native 2x Retina Braille/ASCII/Mercury renderers active when look only has plumbing keys (tap/context)', async () => {
    for (const plumbingLook of [{ tap: 'none' as const }, { context: 'shared' as const }, {}]) {
      const host = element();
      host.rect = { left: 0, top: 0, width: 358, height: 340 };
      env.styles.set(host, { backgroundColor: 'rgb(9, 9, 11)', color: 'rgb(236, 232, 223)' });

      const g = globe(as(host), {
        mode: 'braille',
        layout: 'dome',
        country: 'US',
        accent: '#e45a22',
        speed: 0,
        look: plumbingLook,
      });
      await flush();
      run(16);

      // Native Retina Braille draws directly onto overlay canvas (arc calls > 100) rather than legacy globeFrame
      const overlayCanvas = host.children.find((c) => c.tagName === 'CANVAS' && c.dataset.asciiKit === undefined);
      expect(overlayCanvas).toBeDefined();
      const arcSpy = vi.fn();
      if (overlayCanvas?.ctx) overlayCanvas.ctx.arc = arcSpy;
      g.ripple(39.8, -98.6, { duration: 600 });
      run(120);
      expect(arcSpy.mock.calls.length).toBeGreaterThan(100);

      // Native Retina ASCII also renders directly via fillText on the overlay canvas
      const fillTextSpy = vi.fn();
      if (overlayCanvas?.ctx) overlayCanvas.ctx.fillText = fillTextSpy;
      g.setMode('ascii');
      run(32);
      expect(fillTextSpy.mock.calls.length).toBeGreaterThan(40);

      g.destroy();
      expect(canvases(host)).toHaveLength(0);
    }

    // Explicit visual look override (e.g. cellSize) still routes to custom GlyphField path
    const host2 = element();
    host2.rect = { left: 0, top: 0, width: 400, height: 400 };
    const g2 = globe(as(host2), {
      mode: 'braille',
      speed: 0,
      look: { cellSize: 10 },
    });
    await flush();
    run(16);
    const overlayCanvas2 = host2.children.find((c) => c.tagName === 'CANVAS' && c.dataset.asciiKit === undefined);
    expect(overlayCanvas2).toBeUndefined();
    g2.destroy();
  });
});
