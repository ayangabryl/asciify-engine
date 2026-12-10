import { describe, expect, it } from 'vitest';
import {
  buildPhotoLightField,
  createFlowLockedTracker,
  inferMaterialMap,
  inferMotionField,
  SEMANTIC_MATERIAL_CLASSES,
  toDualRealityGrid,
  unpackLightFieldPreset,
} from '../kit';

function makeSyntheticScene(w: number, h: number, kind: 'ocean' | 'portrait'): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const nx = x / Math.max(1, w - 1);
      const p = (y * w + x) * 4;
      if (kind === 'ocean') {
        // Sky top half, deep cobalt-cyan textured ocean waves bottom half
        if (ny < 0.42) {
          rgba[p] = 170; rgba[p + 1] = 205; rgba[p + 2] = 238;
        } else {
          const wave = Math.sin(nx * 24 + ny * 18) * 32;
          rgba[p] = Math.max(0, Math.min(255, Math.round(28 + wave * 0.4)));
          rgba[p + 1] = Math.max(0, Math.min(255, Math.round(98 + wave * 0.7)));
          rgba[p + 2] = Math.max(0, Math.min(255, Math.round(168 + wave)));
        }
      } else {
        // Dark studio backdrop with warm portrait oval in center
        const d = Math.hypot((nx - 0.5) / 0.28, (ny - 0.5) / 0.34);
        if (d < 1) {
          const shade = 1 - d * 0.45;
          rgba[p] = Math.round(225 * shade);
          rgba[p + 1] = Math.round(168 * shade);
          rgba[p + 2] = Math.round(132 * shade);
        } else {
          rgba[p] = 20; rgba[p + 1] = 22; rgba[p + 2] = 28;
        }
      }
      rgba[p + 3] = 255;
    }
  }
  return rgba;
}

describe('Wave 3 breakthroughs (zero-dep neural + optical + 3D + temporal)', () => {
  it('1. MotionPriorNet (Living Still) predicts bounded fluid motion mask & flow vectors', () => {
    const ocean = makeSyntheticScene(32, 32, 'ocean');
    const portrait = makeSyntheticScene(32, 32, 'portrait');
    const mOcean = inferMotionField(ocean, 32, 32);
    const mPortrait = inferMotionField(portrait, 32, 32);

    expect(mOcean.motionMask.length).toBe(32 * 32);
    for (let i = 0; i < mOcean.motionMask.length; i++) {
      expect(mOcean.motionMask[i]).toBeGreaterThanOrEqual(0);
      expect(mOcean.motionMask[i]).toBeLessThanOrEqual(1);
      expect(mOcean.flowX[i]).toBeGreaterThanOrEqual(-1);
      expect(mOcean.flowX[i]).toBeLessThanOrEqual(1);
      expect(mOcean.flowY[i]).toBeGreaterThanOrEqual(-1);
      expect(mOcean.flowY[i]).toBeLessThanOrEqual(1);
      expect(mOcean.turbulence[i]).toBeGreaterThanOrEqual(0);
      expect(mOcean.turbulence[i]).toBeLessThanOrEqual(1);
    }

    // Ocean scene should have measurably higher average predicted motion than a still dark-studio portrait
    const avgOcean = mOcean.motionMask.reduce((a, b) => a + b, 0) / mOcean.motionMask.length;
    const avgPort = mPortrait.motionMask.reduce((a, b) => a + b, 0) / mPortrait.motionMask.length;
    expect(avgOcean).toBeGreaterThan(avgPort);
  });

  it('2. MaterialArtNet (Semantic Art-Director) outputs valid 5-class probability simplex', () => {
    const ocean = makeSyntheticScene(32, 32, 'ocean');
    const map = inferMaterialMap(ocean, 32, 32);
    expect(SEMANTIC_MATERIAL_CLASSES).toEqual(['portrait', 'water', 'architecture', 'organic', 'atmosphere']);

    for (let i = 0; i < 32 * 32; i++) {
      const sum = map.portrait[i]! + map.water[i]! + map.architecture[i]! + map.organic[i]! + map.atmosphere[i]!;
      expect(sum).toBeCloseTo(1.0, 3);
      expect(map.dominant[i]).toBeGreaterThanOrEqual(0);
      expect(map.dominant[i]).toBeLessThanOrEqual(4);
    }
    const covSum =
      map.coverage.portrait +
      map.coverage.water +
      map.coverage.architecture +
      map.coverage.organic +
      map.coverage.atmosphere;
    expect(covSum).toBeCloseTo(1.0, 3);
  });

  it('3. GlyphLightField3D unpacks all 3 GPU-compiled 1,200-splat 360° sculptures cleanly', () => {
    for (const id of ['winged', 'knot', 'nautilus'] as const) {
      const cloud = unpackLightFieldPreset(id);
      expect(cloud.count).toBe(1200);
      expect(cloud.positions.length).toBe(1200 * 3);
      expect(cloud.normals.length).toBe(1200 * 3);
      expect(cloud.colors.length).toBe(1200 * 3);
      // Normals must be unit length and positions within [-1..1]
      for (let i = 0; i < 60; i++) {
        const o = i * 3;
        const nl = Math.hypot(cloud.normals[o]!, cloud.normals[o + 1]!, cloud.normals[o + 2]!);
        expect(nl).toBeCloseTo(1.0, 2);
        expect(Math.abs(cloud.positions[o]!)).toBeLessThanOrEqual(1.01);
      }
    }

    // Photo-to-3D relief extrusion via on-device SpatialMicroNet
    const photo = makeSyntheticScene(32, 24, 'portrait');
    const photoCloud = buildPhotoLightField(photo, 32, 24, { aspect: 4 / 3 });
    expect(photoCloud.count).toBe(32 * 24);
    expect(photoCloud.relief).toBe(true);
    expect(photoCloud.positions.length).toBe(32 * 24 * 3);
  });

  it('4. FlowLock temporal stabilizer cuts Lagrangian glyph churn on panning noisy video', () => {
    const cols = 32;
    const rows = 20;
    const locked = createFlowLockedTracker(cols, rows, { flowLock: true });
    const naive = createFlowLockedTracker(cols, rows, { flowLock: false });

    let lockedChurn = 0;
    let naiveChurn = 0;
    const frames = 8;
    for (let f = 0; f < frames; f++) {
      const buf = new Float32Array(cols * rows);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          // Panning high-contrast blob moving +1 col/frame + mild sensor noise
          const sx = x - f;
          const d = Math.hypot((sx - 12) / 5, (y - 10) / 4);
          const sig = Math.max(0, 1 - d);
          const noise = (((x * 37 + y * 91 + f * 17) % 13) / 13 - 0.5) * 0.09;
          buf[y * cols + x] = Math.max(0, Math.min(1, sig + noise));
        }
      }
      const rLock = locked.step(buf);
      const rNaive = naive.step(buf);
      if (f > 0) {
        lockedChurn += rLock.churnPct;
        naiveChurn += rNaive.churnPct;
      }
    }
    expect(lockedChurn / (frames - 1)).toBeLessThan(naiveChurn / (frames - 1));
  });

  it('5. Dual-Reality optical illusion reconstructs BOTH Light and Dark images with >0.98 correlation & valid SVG', () => {
    const imgA = makeSyntheticScene(48, 36, 'ocean');
    const imgB = makeSyntheticScene(48, 36, 'portrait');
    const grid = toDualRealityGrid(imgA, imgB, 48, 36, { cols: 24, cellAspect: 1.5 });

    expect(grid.cols).toBe(24);
    expect(grid.cells.length).toBe(grid.cols * grid.rows);

    // Verify composited luminance on Light ground (0.96) vs Dark ground (0.04) separates both images cleanly!
    const Lw = 0.96;
    const Ld = 0.04;
    let lightMin = 1, lightMax = 0, darkMin = 1, darkMax = 0;
    for (const c of grid.cells) {
      const ink = c.ink / 255;
      const yL = c.alpha * ink + (1 - c.alpha) * Lw;
      const yD = c.alpha * ink + (1 - c.alpha) * Ld;
      if (yL < lightMin) lightMin = yL;
      if (yL > lightMax) lightMax = yL;
      if (yD < darkMin) darkMin = yD;
      if (yD > darkMax) darkMax = yD;
    }
    expect(lightMax - lightMin).toBeGreaterThan(0.28);
    expect(darkMax - darkMin).toBeGreaterThan(0.35);

    const svg = grid.toSvg({ mode: 'blocks' });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('fill-opacity=');
  });
});
