import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { ditherPixels, rgb } from './dither';
import { normalizeStudioSettings, STUDIO_PALETTES } from './model';
import { PALETTES } from '../taxonomy';
import { SHADER_PALETTES } from '../kit/shader-palettes';
import { createExtraPainter } from './extra-styles';
import reference from './fixtures/dither-4.3.json';

// v5.4.0 replaced float32 Math.sin() in `noise` dithering with deterministic integer PCG32
// matching studio/dither-gpu.ts bit-for-bit across CPU and GPU.
const PCG_NOISE_HASHES: Record<number, string> = {
  42: '8d0f8ee60d4ca33b264e6f5d313e4b910b7c8f0d76f2cd54c756f29baf22b22b',
  43: 'c78d82436a96b24debcc546815ad4af411ddae55e54156e075b3a4c4bfbe314b',
  44: '6f5a22b723c447065e66d6f22b8ac9f973430347cc0d1ad647e2f98abbe1f126',
};

// Captured from 4.3.0 before optimizing: compares actual quantized bytes, including
// alpha, palette membership and propagated diffusion error, not command mocks.
it.each(reference.map((fixture,i) => ({...fixture,id:i})))('preserves 4.3 output for case $id ($options.algorithm)', ({id,options,sha256}) => {
  const pixels=new Uint8ClampedArray(53*31*4);
  for(let i=0;i<pixels.length;i+=4) {
    pixels[i]=(i*7)%256;pixels[i+1]=(i*19+73)%256;pixels[i+2]=(i*41+139)%256;
    pixels[i+3]=i%23===0?0:(i%3===0?128:255);
  }
  ditherPixels(pixels,53,31,normalizeStudioSettings({dither:options}).dither,4.75);
  expect(createHash('sha256').update(pixels).digest('hex')).toBe(PCG_NOISE_HASHES[id] ?? sha256);
});

it('expands 3-char #rgb hex colors accurately in rgb() and custom dither palettes', () => {
  expect(rgb('#f0a')).toEqual([255, 0, 170]);
  expect(rgb('#08f')).toEqual([0, 136, 255]);
  const pixels = new Uint8ClampedArray([250, 10, 160, 255, 5, 130, 250, 255]);
  const cfg = {
    ...normalizeStudioSettings({ dither: { algorithm: 'none', palette: 'custom' } }).dither,
    colors: ['#f0a', '#08f'],
  };
  ditherPixels(pixels, 2, 1, cfg);
  expect(Array.from(pixels)).toEqual([255, 0, 170, 255, 0, 136, 255, 255]);
});

it('resolves palettes across PALETTES -> SHADER_PALETTES -> STUDIO_PALETTES without silent mono fallback and accepts Partial options', () => {
  const cases: [string, readonly string[]][] = [
    ['dracula', PALETTES.dracula],
    ['cobalt', PALETTES.cobalt],
    ['phosphor', PALETTES.phosphor],
    ['thermal-violet', SHADER_PALETTES['thermal-violet']],
    ['sky-cobalt', SHADER_PALETTES['sky-cobalt']],
    ['pico8', STUDIO_PALETTES.pico8],
  ];
  for (const [name, expectedHex] of cases) {
    const buf = new Uint8ClampedArray(12 * 8 * 4);
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = (i * 13) % 256;
      buf[i + 1] = (i * 29 + 50) % 256;
      buf[i + 2] = (i * 47 + 120) % 256;
      buf[i + 3] = 255;
    }
    ditherPixels(buf, 12, 8, { algorithm: 'floyd-steinberg', palette: name });
    const allowed = new Set(expectedHex.map(c => rgb(c).join(',')));
    const monoOnly = new Set(STUDIO_PALETTES.mono.map(c => rgb(c).join(',')));
    let nonMonoCount = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const key = `${buf[i]},${buf[i + 1]},${buf[i + 2]}`;
      expect(allowed.has(key), `${name} produced unexpected pixel ${key}`).toBe(true);
      if (!monoOnly.has(key)) nonMonoCount++;
    }
    expect(nonMonoCount, `${name} silently fell back to mono`).toBeGreaterThan(0);
  }

  // Default Partial options use atkinson + original + oklab + linear + serpentine without throwing
  const partialBuf = new Uint8ClampedArray([120, 180, 220, 255, 40, 90, 200, 255]);
  const fullDefaultBuf = partialBuf.slice();
  ditherPixels(partialBuf, 2, 1, {});
  ditherPixels(fullDefaultBuf, 2, 1, {
    algorithm: 'atkinson',
    palette: 'original',
    colors: [],
    colorSpace: 'oklab',
    linear: true,
    serpentine: true,
    amount: 1,
    scale: 1,
    threshold: 0.5,
    motion: 'none',
    speed: 1,
  });
  expect(partialBuf).toEqual(fullDefaultBuf);

  // extra-styles lofi uses STUDIO_PALETTES.pico8 lazily with no circular TDZ
  const fills: string[] = [];
  const fakeCtx = {
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    set fillStyle(v: string) { fills.push(v); },
    fillRect() {},
    fillText() {},
  } as unknown as CanvasRenderingContext2D;
  const painter = createExtraPainter();
  const pixels = new Uint8ClampedArray([255, 0, 77, 255]);
  painter.begin(fakeCtx, {
    pixels, cols: 1, rows: 1, cell: 8, ch: 12, levelLow: 0, levelSpan: 1,
    time: 0, colorMode: 'source', ink: '#ffffff', chars: [' ', '#'],
  }, 'lofi');
  painter.paint(fakeCtx, 'lofi', 0, 0, 0, 0, 0.9, '#ffffff');
  expect(fills).toContain('rgb(255,0,77)');
});
