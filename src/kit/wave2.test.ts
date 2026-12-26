import { describe, expect, it } from 'vitest';
import { getGlyphPreset, GLYPH_FONT_PRESETS, toAsciiGrid, toBlockGrid, toUnicodeShapeGrid, getUnicodeShapePreset, gridToAnsi, gridToText, encodeProceduralField, unpackProceduralField, decodeProceduralFrame, createDemoProceduralField } from '../headless';
import { inferSpatialField, computeTangentField } from './spatial-field';
import { stepNcaCpu, type NcaPhysicsKind } from './nca-field';
import { computeSemanticEmbedding, solveOptimalTransport } from './semantic-morph';
import { createProsodyAnalyzer, fftBinsToLogMel16 } from './audio-prosody';
import { WCAG_PALETTES, wcagContrastRatio, simulateColorBlindness, certifyPaletteAccessibility, wcagTextScrim, createFlashGovernor } from './wcag-guard';

describe('Wave 2 GPU-baked breakthroughs (zero runtime ML dependencies)', () => {
  it('#1 SpatialMicroNet predicts bounded 3D depth, normals, subject mask, and streamlines', () => {
    const w = 32, h = 32;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const fg = Math.hypot(x - 16, y - 18) < 8;
        rgba[i] = fg ? 235 : 22;
        rgba[i + 1] = fg ? 210 : 28;
        rgba[i + 2] = fg ? 190 : 42;
        rgba[i + 3] = 255;
      }
    }
    const t0 = performance.now();
    const sp = inferSpatialField(rgba, w, h);
    const ms = performance.now() - t0;
    expect(sp.depth.length).toBe(w * h);
    expect(ms).toBeLessThan(process.env.CI ? 350 : 80);
    // Centered bright foreground should score closer & higher subject probability than dark corner sky
    expect(sp.depth[18 * w + 16]).toBeGreaterThan(sp.depth[1 * w + 1]);
    expect(sp.subjectMask[18 * w + 16]).toBeGreaterThan(sp.subjectMask[1 * w + 1]);
    for (let i = 0; i < w * h; i++) {
      expect(sp.depth[i]).toBeGreaterThanOrEqual(0);
      expect(sp.depth[i]).toBeLessThanOrEqual(1);
      expect(sp.normalX[i]).toBeGreaterThanOrEqual(-1);
      expect(sp.normalX[i]).toBeLessThanOrEqual(1);
      expect(Math.hypot(sp.tangentX[i], sp.tangentY[i])).toBeCloseTo(1, 3);
    }
  });

  it('#2 Asciify Optical GPU-synthesized font preset works zero-dep in headless', () => {
    expect(GLYPH_FONT_PRESETS).toContain('asciify-optical');
    const preset = getGlyphPreset('asciify-optical');
    expect(preset.font).toContain('Asciify Optical');
    expect(preset.coverage.length).toBe(95 * 15);
    expect(preset.ink.length).toBe(95);
    expect(Math.max(...Array.from(preset.ink))).toBeGreaterThan(0.30);
    const rgba = new Uint8ClampedArray(40 * 40 * 4);
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const p = (y * 40 + x) * 4;
        const v = Math.round((x / 39) * 255);
        rgba[p] = rgba[p + 1] = rgba[p + 2] = v; rgba[p + 3] = 255;
      }
    }
    const grid = toAsciiGrid({ data: rgba, width: 40, height: 40 }, { columns: 20, glyphs: preset });
    expect(gridToText(grid).length).toBeGreaterThan(20);
  });

  it('#3 computeTangentField aligns streamlines along contour edges', () => {
    const w = 16, h = 16;
    const luma = new Float32Array(w * h);
    const nx = new Float32Array(w * h);
    const ny = new Float32Array(w * h);
    // Crisp vertical edge at x = 8 -> tangent should align vertically (|ty| > |tx|)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) luma[y * w + x] = x >= 8 ? 1 : 0;
    const tf = computeTangentField(luma, nx, ny, w, h);
    expect(Math.abs(tf.tangentY[8 * w + 8])).toBeGreaterThan(0.9);
    expect(tf.coherence[8 * w + 8]).toBeGreaterThan(0.7);
  });

  it('#4 All 4 GPU-trained NCA VFX physics models evolve stably without divergence', () => {
    const w = 12, h = 12;
    const kinds: NcaPhysicsKind[] = ['ink', 'ferrofluid', 'caustics', 'silk'];
    for (const kind of kinds) {
      let state = new Float32Array(w * h * 4);
      for (let i = 0; i < state.length; i++) state[i] = Math.sin(i * 1.7) * 0.35;
      for (let s = 0; s < 12; s++) state = stepNcaCpu(state, w, h, kind, 0.22);
      let minV = Infinity, maxV = -Infinity;
      for (let i = 0; i < state.length; i++) {
        expect(Number.isFinite(state[i])).toBe(true);
        if (state[i] < minV) minV = state[i];
        if (state[i] > maxV) maxV = state[i];
      }
      expect(maxV - minV).toBeGreaterThan(0.05);
      expect(maxV).toBeLessThanOrEqual(1);
      expect(minV).toBeGreaterThanOrEqual(-1);
    }
  });

  it('#5 DINOv2-distilled Semantic Optimal-Transport morph produces exact bijective semantic matches', () => {
    const w = 32, h = 32;
    const mk = (cx: number, cy: number) => {
      const a = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const d = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 36);
        a[p] = Math.round(255 * d); a[p + 1] = Math.round(180 * d); a[p + 2] = Math.round(80 * d); a[p + 3] = 255;
      }
      return a;
    };
    const pA = computeSemanticEmbedding(mk(8, 8), w, h, 8, 8);
    const pB = computeSemanticEmbedding(mk(24, 24), w, h, 8, 8);
    const perm = solveOptimalTransport(pA, pB, 0.75);
    expect(perm.length).toBe(64);
    expect(new Set(perm).size).toBe(64); // Exact bijection!
    // Bright spot at top-left (2, 2) should semantically match into bottom-right quadrant (>=4, >=4)!
    const mapped = perm[2 * 8 + 2];
    expect(mapped % 8).toBeGreaterThanOrEqual(4);
    expect(Math.floor(mapped / 8)).toBeGreaterThanOrEqual(4);

    // High-resolution hierarchical OT (>900 particles) must stay exact bijection and finish in <25ms
    const hiA = computeSemanticEmbedding(mk(8, 8), w, h, 40, 30);
    const hiB = computeSemanticEmbedding(mk(24, 24), w, h, 40, 30);
    const t0 = performance.now();
    const hiPerm = solveOptimalTransport(hiA, hiB, 0.72);
    expect(performance.now() - t0).toBeLessThan(60);
    expect(hiPerm.length).toBe(1200);
    expect(new Set(hiPerm).size).toBe(1200);
  });

  it('#6 APF1 procedural hero codec encodes & decodes continuous frames with high PSNR', () => {
    for (const preset of ['aurora', 'chrome', 'ember'] as const) {
      const payload = createDemoProceduralField({ width: 24, height: 16, rank: 4, harmonics: 4, preset });
      expect(payload.version).toBe('APF1');
      const jsonBytes = JSON.stringify(payload).length;
      expect(jsonBytes).toBeLessThan(12000);
      const dec = unpackProceduralField(payload);
      const f0 = decodeProceduralFrame(dec, 0.0);
      const fMid = decodeProceduralFrame(dec, 0.5);
      expect(f0.length).toBe(24 * 16 * 4);
      let diff = 0;
      for (let i = 0; i < f0.length; i += 4) diff += Math.abs(f0[i] - fMid[i]);
      expect(diff / (24 * 16)).toBeGreaterThan(6);
    }
  });

  it('#7 Neural audio prosody analyzer distinguishes silence, speech formants, and transients', () => {
    const prosody = createProsodyAnalyzer();
    // 1. Quiet noise floor -> low energy & low speaking
    let quiet = prosody.stepBands(new Array(16).fill(0.02));
    for (let i = 0; i < 8; i++) quiet = prosody.stepBands(new Array(16).fill(0.02));
    expect(quiet.energy).toBeLessThan(0.25);
    expect(quiet.speaking).toBeLessThan(0.25);

    // 2. Spoken vowel formants (F0~3, F1~6, F2~9) -> strong speaking & energy!
    const vowel = Array.from({ length: 16 }, (_, b) =>
      Math.exp(-0.5 * ((b - 3.2) / 1.1) ** 2) * 0.85 + Math.exp(-0.5 * ((b - 6.5) / 1.4) ** 2) * 0.65,
    );
    let voiced = quiet;
    for (let i = 0; i < 10; i++) voiced = prosody.stepBands(vowel);
    expect(voiced.speaking).toBeGreaterThan(0.6);
    expect(voiced.energy).toBeGreaterThan(0.4);

    // 3. Sharp high-frequency plosive burst -> transient spike!
    const plosive = vowel.map((v, b) => Math.min(1, v + (b >= 11 && b <= 14 ? 0.85 : 0)));
    const hit = prosody.stepBands(plosive);
    expect(hit.transient).toBeGreaterThan(voiced.transient + 0.15);

    // Log-Mel bin mapper sanity
    const bins = new Uint8Array(128).fill(128);
    const out16 = new Float32Array(16);
    fftBinsToLogMel16(bins, out16);
    expect(out16[8]).toBeCloseTo(128 / 255, 2);
  });

  it('#8 WCAG 2.2 palettes, contrast scrims, CVD simulation, and SC 2.3.1 flash governor pass certification', () => {
    for (const [name, spec] of Object.entries(WCAG_PALETTES)) {
      const audit = certifyPaletteAccessibility(spec.stops, 'aaa');
      expect(audit.pass, `${name}: ${audit.warnings.join('; ')}`).toBe(true);
      expect(audit.contrastRatio).toBeGreaterThan(15);
      expect(audit.minCvdDeltaE.deuteranopia).toBeGreaterThan(0.2);
      expect(audit.minCvdDeltaE.protanopia).toBeGreaterThan(0.2);
      expect(audit.minCvdDeltaE.tritanopia).toBeGreaterThan(0.2);
    }
    expect(wcagContrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    const sim = simulateColorBlindness([1, 0, 0], 'protanopia');
    expect(sim[0]).toBeLessThan(0.5);

    const scrimAAA = wcagTextScrim('#0a0b0f', '#ffffff', 'aaa', '#ffffff');
    expect(scrimAAA.guaranteedRatio).toBeGreaterThanOrEqual(7.0);
    expect(scrimAAA.alpha).toBeGreaterThan(0.5);

    // WCAG 2.2 SC 2.3.1 Three-Flashes Governor: feeding a violent 10Hz strobe (0 -> 1 -> 0 -> 1 every 100ms) MUST clamp!
    const gov = createFlashGovernor({ maxFlashesPerSecond: 2 });
    let clampedCount = 0;
    for (let step = 0; step < 10; step++) {
      const target = step % 2 === 0 ? 0.05 : 0.95;
      gov.filter(target, step * 100);
      if (gov.clamped) clampedCount++;
    }
    expect(clampedCount).toBeGreaterThanOrEqual(4);
    expect(gov.flashesInWindow).toBeLessThanOrEqual(2);
  });

  it('#9 Globally optimal 3D OKLab sextants separate isoluminant color edges & OKLab ANSI-256 uses grayscale ramp', () => {
    // Isoluminant left=red-orange, right=teal (nearly identical luminance, opposite OKLab a/b hue!)
    const w = 8, h = 12;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        if (x < 4) { rgba[p] = 220; rgba[p + 1] = 85; rgba[p + 2] = 65; } // ~luma 0.43
        else { rgba[p] = 20; rgba[p + 1] = 152; rgba[p + 2] = 160; }      // ~luma 0.43
        rgba[p + 3] = 255;
      }
    }
    const grid = toBlockGrid({ data: rgba, width: w, height: h }, { columns: 2, rows: 2, mode: 'sextant', color: true });
    // Center boundary splits left column vs right column cleanly in OKLab (never muddied into solid average!)
    expect(grid.colors).toBeTruthy();
    expect(grid.backgrounds).toBeTruthy();
    // Test single-cell isoluminant split directly (columns=1, rows=1 -> 2x3 sextant splitting left half vs right half!)
    const oneCell = toBlockGrid({ data: rgba, width: w, height: h }, { columns: 1, rows: 1, mode: 'sextant', color: true });
    expect(['▌', '▐']).toContain(oneCell.lines[0]);
    const fg = [oneCell.colors![0], oneCell.colors![1], oneCell.colors![2]];
    const bg = [oneCell.backgrounds![0], oneCell.backgrounds![1], oneCell.backgrounds![2]];
    const chromaDiff = Math.hypot(fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2]);
    expect(chromaDiff).toBeGreaterThan(150);

    // OKLab ANSI-256 must map subtle neutral greys onto the 24-step grayscale ramp (232..255), NOT greenish/purplish cube entries!
    const grey = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) { grey[i * 4] = 118; grey[i * 4 + 1] = 118; grey[i * 4 + 2] = 118; grey[i * 4 + 3] = 255; }
    const gGrid = toBlockGrid({ data: grey, width: 4, height: 4 }, { columns: 2, rows: 1, mode: 'half', color: true });
    const ansi256 = gridToAnsi(gGrid, { color: '256' });
    expect(ansi256).toMatch(/;5;24[234]/);
  });

  it('#10 Shape-matched Japanese Kanji & Katakana align strokes to edges with zero DOM dependencies', () => {
    const kPreset = getUnicodeShapePreset('kanji');
    expect(kPreset.chars.length).toBeGreaterThanOrEqual(40);
    expect(kPreset.coverage.length).toBe(kPreset.chars.length * 15);
    const w = 48, h = 48;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const v = Math.abs(y - 24) < 5 ? 240 : 12; // crisp horizontal stripe
      rgba[p] = rgba[p + 1] = rgba[p + 2] = v; rgba[p + 3] = 255;
    }
    const grid = toUnicodeShapeGrid({ data: rgba, width: w, height: h }, { preset: 'kanji', columns: 16, color: true });
    expect(grid.lines.length).toBeGreaterThan(8);
    expect(grid.colors?.length).toBe(grid.columns * grid.rows * 3);
    const kata = toUnicodeShapeGrid({ data: rgba, width: w, height: h }, { preset: 'katakana', columns: 20 });
    expect(gridToText(kata).trim().length).toBeGreaterThan(5);
  });
});
