import { describe, it, expect } from "vitest";
import {
  normalizeStudioSettings,
  parseStudioSettings,
  serializeStudioSettings,
  studioDimensions,
  studioCrop,
  studioGrid,
  updateStudioSettings,
  DITHER_ALGORITHMS,
  STUDIO_PALETTES,
} from "./model";
import { bayer, ditherPixels, rgb } from "./dither";
import { STUDIO_LOOKS, studioLook, restyleStudio } from "./presets";
import { isWideCharset, isWideGlyph } from "./characters";
import { PALETTES } from "../taxonomy";

describe("Studio project interchange", () => {
  it("merges partial updates without resetting unrelated choices", () => {
    const first = normalizeStudioSettings({
      ink: "#112233",
      crop: { zoom: 2, x: 0.3 },
      lights: [{ x: 0.2 }],
    });
    const next = updateStudioSettings(first, { crop: { x: 0.8 }, lights: [] });
    expect(next.crop.zoom).toBe(2);
    expect(next.crop.x).toBe(0.8);
    expect(next.ink).toBe("#112233");
    expect(next.lights).toEqual([]);
    expect(first.lights).toHaveLength(1);
  });
  it("preserves composition, masks, palettes and effects without media URLs", () => {
    const settings = normalizeStudioSettings({
      aspectRatio: "9:16",
      crop: { rotation: 90, zoom: 2, x: 0.2 },
      mask: {
        enabled: true,
        shapes: [
          {
            kind: "brush",
            points: [
              [0.1, 0.2],
              [0.3, 0.4],
            ],
            size: 0.1,
          },
        ],
      },
      dither: { palette: "custom", colors: ["#112233", "#abcdef"] },
      effects: { prism: 0.6, spatialLight: 0.75, blur: 4 },
    });
    expect(parseStudioSettings(serializeStudioSettings(settings))).toEqual(
      settings,
    );
    expect(studioDimensions(1920, 1080, settings)).toEqual([1080, 1920]);
  });
  it("rejects future schemas and oversized imports", () => {
    expect(() => normalizeStudioSettings({ version: 2 })).toThrow(/Update/);
    expect(() => parseStudioSettings(" ".repeat(100001))).toThrow(/100 KB/);
  });
  it("whitelists input, bounds expensive options, and creates independent defaults", () => {
    const a = normalizeStudioSettings({
        mediaUrl: "secret",
        cellSize: NaN,
        dither: { palette: "__proto__" },
        lights: Array(200).fill({ intensity: 9 }),
        effects: { blur: 999 },
        hover: { radius: -2 },
      }),
      b = normalizeStudioSettings();
    expect(a).not.toHaveProperty("mediaUrl");
    expect(a.cellSize).toBe(6);
    expect(a.dither.palette).toBe("mono");
    expect(a.lights).toHaveLength(4);
    expect(a.effects.blur).toBe(24);
    expect(a.hover.radius).toBe(0.1);
    a.dither.colors[0] = "#ffffff";
    expect(b.dither.colors[0]).toBe("#080808");
  });
  it("covers and anchors rotated media without blank crop edges", () => {
    const c = studioCrop(1920, 1080, 500, 500, {
      x: 1,
      y: 0,
      rotation: 90,
      zoom: 2,
    });
    expect(c.width).toBe(1000);
    expect(c.height).toBeCloseTo(1777.777);
    expect(c.x).toBe(-500);
    expect(c.y).toBeCloseTo(0);
  });
  it("ships distinct valid presets and restyles without losing composition", () => {
    const looks = STUDIO_LOOKS.map((l) => studioLook(l.id));
    expect(new Set(looks.map(serializeStudioSettings)).size).toBe(looks.length);
    const original = normalizeStudioSettings({
        crop: { zoom: 3 },
        mask: { enabled: true, shapes: [{ kind: "ellipse" }] },
      }),
      next = restyleStudio(original);
    expect(next.crop).toEqual(original.crop);
    expect(next.mask).toEqual(original.mask);
  });
});
describe("Dither kernels", () => {
  it("has standard dispersed Bayer order at every size", () => {
    const values = Array.from({ length: 16 }, (_, i) =>
      Math.round((bayer(i % 4, Math.floor(i / 4), 4) + 0.5) * 16 - 0.5),
    );
    expect(values).toEqual([
      0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5,
    ]);
    for (const size of [2, 4, 8, 16]) {
      const map = Array.from({ length: size * size }, (_, i) =>
        bayer(i % size, Math.floor(i / size), size),
      );
      expect(new Set(map).size).toBe(size * size);
      expect(map.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
    }
  });
  const ramp = () => {
    const data = new Uint8ClampedArray(64 * 32 * 4);
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 64; x++) {
        const i = (y * 64 + x) * 4;
        data[i] = x * 4;
        data[i + 1] = y * 8;
        data[i + 2] = (x + y) * 2;
        data[i + 3] = x === 0 ? 0 : 255;
      }
    return data;
  };
  it("keeps palette membership, alpha and deterministic results for every algorithm", () => {
    const outputs = new Set<string>();
    for (const algorithm of DITHER_ALGORITHMS) {
      const settings = normalizeStudioSettings({
          dither: { algorithm, palette: "gameboy" },
        }),
        a = ramp(),
        b = ramp();
      ditherPixels(a, 64, 32, settings.dither);
      ditherPixels(b, 64, 32, settings.dither);
      expect(a).toEqual(b);
      const palette = STUDIO_PALETTES.gameboy.map((c) => rgb(c).join(","));
      for (let i = 0; i < a.length; i += 4) {
        expect(a[i + 3]).toBe((i / 4) % 64 === 0 ? 0 : 255);
        if (a[i + 3])
          expect(palette).toContain(Array.from(a.slice(i, i + 3)).join(","));
      }
      outputs.add(Array.from(a).join(","));
    }
    expect(outputs.size).toBe(DITHER_ALGORITHMS.length);
  });
  it("supports narrow images and animated ordered thresholds without changing static output", () => {
    for (const algorithm of DITHER_ALGORITHMS) {
      const data = new Uint8ClampedArray([
        120, 80, 60, 255, 190, 220, 200, 255,
      ]);
      expect(() =>
        ditherPixels(
          data,
          1,
          2,
          normalizeStudioSettings({ dither: { algorithm } }).dither,
        ),
      ).not.toThrow();
    }
    const a = ramp(),
      b = ramp(),
      settings = normalizeStudioSettings({
        dither: { algorithm: "bayer8", motion: "drift" },
      });
    ditherPixels(a, 64, 32, settings.dither, 0);
    ditherPixels(b, 64, 32, settings.dither, 1);
    expect(a).not.toEqual(b);
  });
});

describe('Studio cell size', () => {
  it('provides distinct usable sizes and stays within the cell budget', () => {
    for (const style of ['ascii', 'dots', 'dither'] as const) {
      const settings = normalizeStudioSettings({style});
      const minimum = studioGrid(960, 540, settings).minimum;
      let previous = Infinity;
      for (let size = minimum; size <= 40; size++) {
        const grid = studioGrid(960, 540, {...settings, cellSize: size, dither: {...settings.dither, scale: size}});
        expect(grid.columns * grid.rows).toBeLessThanOrEqual(12000);
        expect(grid.cell).toBe(size);
        expect(grid.columns * grid.rows).toBeLessThanOrEqual(previous);
        previous = grid.columns * grid.rows;
      }
    }
  });
  it('uses dither scale and preserves the same grid for upscaled exports', () => {
    const settings = normalizeStudioSettings({style:'dither', cellSize:40, dither:{scale:2}});
    const preview = studioGrid(960,540,settings);
    const exportGrid = studioGrid(1920,1080,settings,12000,2);
    expect(preview.limited).toBe(true);
    expect(preview.columns).toBe(exportGrid.columns);
    expect(preview.rows).toBe(exportGrid.rows);
    expect(exportGrid.cell).toBe(preview.cell*2);
    expect(studioGrid(960,540,{...settings,dither:{...settings.dither,scale:12}}).cell).toBe(12);
  });
});

it('keeps sampling density unchanged when only raster sharpness increases', () => {
  const settings = normalizeStudioSettings();
  for (const scale of [.5, 1.5, 2]) {
    const logical = studioGrid(960, 540, settings, 12000);
    const raster = studioGrid(960 * scale, 540 * scale, settings, 12000, scale);
    expect([raster.columns, raster.rows]).toEqual([logical.columns, logical.rows]);
    expect(raster.minimum).toBe(logical.minimum);
    expect(raster.columns * raster.rows).toBeLessThanOrEqual(12000);
  }
});


describe('Fine rendering and dither controls', () => {
  it('resolves one-pixel dither with a sufficient explicit budget, and reports limited previews', () => {
    const settings = normalizeStudioSettings({style:'dither', dither:{scale:1}});
    const fine = studioGrid(960,540,settings,1048576);
    expect(fine.cell).toBe(1);
    expect([fine.columns,fine.rows]).toEqual([960,540]);
    expect(fine.limited).toBe(false);
    const limited = studioGrid(960,540,settings,65536);
    expect(limited.limited).toBe(true);
    expect(limited.columns*limited.rows).toBeLessThanOrEqual(65536);
    const exported = studioGrid(3840,2160,settings,1048576,4);
    expect([exported.columns,exported.rows]).toEqual([fine.columns,fine.rows]);
  });
  it('retains fine tile sizes and optional finishing through project interchange', () => {
    const settings = normalizeStudioSettings({style:'led', cellSize:1, effects:{rgbSplit:.4,sharpen:.6},dither:{direction:-90,colorSpace:'luminance'}});
    expect(settings.cellSize).toBe(1);
    expect(parseStudioSettings(serializeStudioSettings(settings))).toEqual(settings);
    expect(settings.effects.rgbSplit).toBe(.4);
    expect(settings.effects.sharpen).toBe(.6);
  });
  it('drifts on the requested axis and remains deterministic', () => {
    const source = new Uint8ClampedArray(16*16*4).fill(128);
    for(let i=3;i<source.length;i+=4) source[i]=255;
    const config = normalizeStudioSettings({dither:{algorithm:'lines',motion:'drift',direction:0}}).dither;
    const base=source.slice(), horizontal=source.slice(), vertical=source.slice();
    ditherPixels(base,16,16,config,0);
    ditherPixels(horizontal,16,16,config,1);
    ditherPixels(vertical,16,16,{...config,direction:90},1);
    expect(horizontal).toEqual(base);
    expect(vertical).not.toEqual(base);
  });
  it('uses luminance mapping when requested rather than nearest RGB', () => {
    const config = normalizeStudioSettings({dither:{algorithm:'none',palette:'custom',colors:['#ff0000','#005500']}}).dither;
    const color=new Uint8ClampedArray([0,128,0,255]), luma=color.slice();
    ditherPixels(color,1,1,config);
    ditherPixels(luma,1,1,{...config,colorSpace:'luminance'});
    expect(Array.from(color)).toEqual([0,85,0,255]);
    expect(Array.from(luma)).toEqual([255,0,0,255]);
  });
  it('wraps negative ordered coordinates without invalid indexes', () => {
    for(let x=-17;x<0;x++) for(let y=-17;y<0;y++) expect(bayer(x,y,16)).toBe(bayer(x+32,y+32,16));
  });
});

it('propagates Floyd–Steinberg error forward along a row', () => {
  const pixels = new Uint8ClampedArray([128,128,128,255,128,128,128,255,128,128,128,255,128,128,128,255]);
  ditherPixels(pixels,4,1,normalizeStudioSettings({dither:{algorithm:'floyd-steinberg',palette:'custom',colors:['#000000','#ffffff']}}).dither);
  expect([pixels[0],pixels[4],pixels[8],pixels[12]]).toEqual([255,0,255,0]);
});

it('matches physical light coverage in linear-light mode and round-trips linear/serpentine settings', () => {
  const fill = (v: number) => {
    const buf = new Uint8ClampedArray(32 * 32 * 4);
    for (let i = 0; i < buf.length; i += 4) { buf[i] = buf[i + 1] = buf[i + 2] = v; buf[i + 3] = 255; }
    return buf;
  };
  const whiteShare = (buf: Uint8ClampedArray) => {
    let lit = 0;
    for (let i = 0; i < buf.length; i += 4) if (buf[i] > 127) lit++;
    return lit / (buf.length / 4);
  };
  // sRGB 128 is ~21.6% physical light; linear-light Floyd-Steinberg should land near ~0.22 white coverage,
  // whereas nonlinear sRGB lands near ~0.50.
  const linearBuf = fill(128);
  const srgbBuf = fill(128);
  const base = { algorithm: 'floyd-steinberg' as const, palette: 'custom', colors: ['#000000', '#ffffff'] };
  ditherPixels(linearBuf, 32, 32, normalizeStudioSettings({ dither: { ...base, linear: true } }).dither);
  ditherPixels(srgbBuf, 32, 32, normalizeStudioSettings({ dither: { ...base, linear: false } }).dither);
  expect(whiteShare(linearBuf)).toBeGreaterThan(0.16);
  expect(whiteShare(linearBuf)).toBeLessThan(0.28);
  expect(whiteShare(srgbBuf)).toBeGreaterThan(0.42);
  expect(whiteShare(srgbBuf)).toBeLessThan(0.58);

  // Serpentine alternates odd-row scan direction compared to raster-only error diffusion.
  const serpBuf = fill(140);
  const rasterBuf = fill(140);
  ditherPixels(serpBuf, 16, 8, normalizeStudioSettings({ dither: { ...base, serpentine: true } }).dither);
  ditherPixels(rasterBuf, 16, 8, normalizeStudioSettings({ dither: { ...base, serpentine: false } }).dither);
  expect(serpBuf).not.toEqual(rasterBuf);

  const settings = normalizeStudioSettings({ style: 'dither', dither: { algorithm: 'atkinson', linear: true, serpentine: true, palette: 'paper' } });
  expect(parseStudioSettings(serializeStudioSettings(settings))).toEqual(settings);
});

it('supports OKLab perceptual color matching and Riemersma Hilbert-curve dithering', () => {
  // Riemersma walks a 2D Hilbert curve, stays within palette, preserves alpha, and is deterministic.
  const grad = new Uint8ClampedArray(24 * 24 * 4);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      const i = (y * 24 + x) * 4;
      const v = Math.round(((x + y) / 46) * 255);
      grad[i] = v; grad[i + 1] = v; grad[i + 2] = v; grad[i + 3] = x === 0 && y === 0 ? 0 : 255;
    }
  }
  const a = grad.slice(), b = grad.slice();
  const cfg = normalizeStudioSettings({ dither: { algorithm: 'riemersma', palette: 'paper', linear: true, colorSpace: 'oklab' } }).dither;
  ditherPixels(a, 24, 24, cfg);
  ditherPixels(b, 24, 24, cfg);
  expect(a).toEqual(b);
  expect(a[3]).toBe(0);
  const allowed = new Set(STUDIO_PALETTES.paper.map(c => rgb(c).join(',')));
  let dark = 0, light = 0;
  for (let i = 4; i < a.length; i += 4) {
    expect(allowed.has(`${a[i]},${a[i + 1]},${a[i + 2]}`)).toBe(true);
    if (a[i] < 128) dark++; else light++;
  }
  expect(dark).toBeGreaterThan(80);
  expect(light).toBeGreaterThan(80);

  // OKLab round-trips cleanly through project serialization.
  const s = normalizeStudioSettings({ style: 'dither', dither: { algorithm: 'riemersma', colorSpace: 'oklab', linear: true, palette: 'vermilion' } });
  expect(parseStudioSettings(serializeStudioSettings(s))).toEqual(s);
});

describe('v5.4.0 canonical palette alignment and wide-glyph detection', () => {
  it('aligns all 10 shared STUDIO_PALETTES keys with canonical taxonomy PALETTES and preserves legacy names', () => {
    const shared = [
      'asciify',
      'paper',
      'pastel',
      'risograph',
      'cyanotype',
      'vermilion',
      'amber',
      'sepia',
      'cyberpunk',
      'nord',
    ] as const;
    for (const key of shared) {
      expect(STUDIO_PALETTES[key], key).toEqual([...PALETTES[key]]);
    }
    expect(STUDIO_PALETTES['asciify-gold']).toEqual(['#080808', '#625b38', '#a19558', '#e8b900']);
    expect(STUDIO_PALETTES['riso-duo']).toEqual(['#f4ebd0', '#f2594b', '#2853a5', '#29232e']);
    expect(STUDIO_PALETTES['paper-dark']).toEqual(['#121110', '#f4f1ea']);
    expect(STUDIO_PALETTES['pastel-dark']).toEqual(['#393448', '#a5b4d4', '#9ed9c6', '#e7aac1', '#f5e8be']);
  });

  it('detects emoji, ZWJ sequences, flags, and CJK Extension G as wide glyphs', () => {
    expect(isWideGlyph('A')).toBe(false);
    expect(isWideGlyph('漢')).toBe(true);
    expect(isWideGlyph('🔥')).toBe(true);
    expect(isWideGlyph('👩‍💻')).toBe(true);
    expect(isWideGlyph('🇯🇵')).toBe(true);
    expect(isWideGlyph('\u{30000}')).toBe(true);
    expect(isWideCharset(' 🌑🌘🌗🌖🌕')).toBe(true);
    expect(isWideCharset(' \u{30000}\u{30001}\u{30002}')).toBe(true);
    expect(isWideCharset(' .:-=+*#%@')).toBe(false);
  });
});
