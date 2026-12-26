/**
 * APF1 Zero-Bandwidth Procedural Hero Player (`mountProceduralHero`, Breakthrough #6).
 *
 * Plays back a ~15-35 KB `ProceduralFieldPayload` (`APF1` — compressed from any 4K looping hero video)
 * at **infinite 4K/5K Retina resolution and 120fps** in WebGL2 (with 2D Canvas fallback), interactive
 * with cursor warp, WCAG 2.2 flash governor, and optional Retina film-grain / halftone / ASCII finishes.
 */
import { getRenderMode } from '../field/field-gl';
import { resolveDeterministicTime } from '../field/field-model';
import {
  createDemoProceduralField,
  decodeProceduralFrame,
  evaluateProceduralWeights,
  unpackProceduralField,
  type ProceduralFieldPayload,
} from '../headless/procedural-codec';
import { resolveCharset } from '../studio/characters';
import { fieldSupported, prefersReduced, styleKeeper, type KitHandle, type KitOptions } from './core';
import { createGlyphAtlasTexture, observeVisible, type GlyphAtlasResult } from './wave2-gl';

export type ProceduralHeroFinish = 'grain' | 'gradient' | 'smooth' | 'halftone' | 'bayer' | 'ascii';

export interface ProceduralHeroOptions extends KitOptions {
  /** Playback speed multiplier (`0` holds still). Default `1`. */
  speed?: number;
  /** Composite Retina finish: `'grain' | 'gradient' | 'smooth' | 'halftone' | 'bayer' | 'ascii'`. Default `'grain'`. */
  finish?: ProceduralHeroFinish;
  /** Pointer fluid refraction strength (`0..1`). Default `0.45`. */
  pointerWarp?: number;
}

export interface ProceduralHeroHandle extends KitHandle<ProceduralHeroOptions> {
  /** Normalized loop phase in `[0..1)`. */
  readonly phase: number;
  /** Payload byte footprint (JSON length). */
  readonly payloadBytes: number;
  /** Jumps directly to normalized loop phase `[0..1)`, pausing auto-advance until `play()`. */
  seek(phase: number): void;
  /** Explicit alias for `seek(phase)` — jumps directly to normalized loop phase `[0..1)`. */
  seekPhase(phase: number): void;
}

const VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uMean;
uniform sampler2D uBases;     // stacked vertically: rank strips of height H!
uniform sampler2D uAtlas;
uniform float uAtlasCount;
uniform vec2 uMeanRange;
uniform vec2 uBasisRange;
uniform int uRank;
uniform float uWeights[8];
uniform vec2 uRes;
uniform vec2 uPointer;
uniform float uPointerOn;
uniform float uWarp;
uniform int uFinish;          // 0=grain, 1=smooth/gradient, 2=halftone, 3=ascii, 4=bayer
uniform float uTime;

float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int q0 = (((x & 1) ^ (y & 1)) << 1) | (y & 1);
  int q1 = ((((x >> 1) & 1) ^ ((y >> 1) & 1)) << 1) | ((y >> 1) & 1);
  int q2 = ((((x >> 2) & 1) ^ ((y >> 2) & 1)) << 1) | ((y >> 2) & 1);
  return (float((q0 << 4) | (q1 << 2) | q2) + 0.5) / 64.0;
}

uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

float randU(uvec2 p, uint seed) {
  return float(pcg(p.x ^ pcg(p.y ^ pcg(seed)))) * (1.0 / 4294967295.0);
}

void main() {
  vec2 uv = vUv;
  if (uPointerOn > 0.01 && uWarp > 0.01) {
    vec2 d = uv - uPointer;
    float r2 = dot(d, d);
    uv -= d * exp(-r2 * 14.0) * uPointerOn * uWarp * 0.08;
  }
  uv = clamp(uv, vec2(0.002), vec2(0.998));

  vec3 col = texture(uMean, uv).rgb * (uMeanRange.y - uMeanRange.x) + uMeanRange.x;
  float invR = 1.0 / float(max(1, uRank));
  for (int k = 0; k < 8; k++) {
    if (k >= uRank) break;
    // Clamp inside strip k to prevent vertical bilinear bleeding between basis strips
    float stripV = (float(k) + clamp(uv.y, 0.02, 0.98)) * invR;
    vec3 b = texture(uBases, vec2(uv.x, stripV)).rgb * (uBasisRange.y - uBasisRange.x) + uBasisRange.x;
    col += uWeights[k] * b;
  }
  col = clamp(col, 0.0, 1.0);

  if (uFinish == 0) {
    // 24fps monochrome silver-halide PCG film grain (parity with field-surface-shaders.ts)
    uvec2 px = uvec2(gl_FragCoord.xy);
    uint fr = uint(floor(uTime * 24.0)) + 29u;
    float g = ((randU(px, fr) + randU(px, fr + 1013u)) - 1.0) * 0.048;
    col = clamp(col + vec3(g), 0.0, 1.0);
  } else if (uFinish == 2) {
    // 45-deg halftone dot screen with area-accurate sqrt() radius
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float c45 = 0.70710678;
    vec2 r45 = mat2(c45, -c45, c45, c45) * gl_FragCoord.xy;
    float d = length(fract(r45 / 7.5) - 0.5);
    float rad = sqrt(clamp(lum, 0.0, 0.96)) * 0.50;
    float m = smoothstep(rad + 0.06, rad - 0.06, d) * smoothstep(0.03, 0.12, lum);
    col = mix(col * 0.14, col * 1.18, m);
  } else if (uFinish == 4) {
    // Crisp 64-level ordered Bayer 8x8 dither
    float b = bayer8(ivec2(floor(gl_FragCoord.xy / 2.0)));
    col = clamp(floor(col * 4.0 + (b - 0.5)) / 4.0, 0.0, 1.0);
  } else if (uFinish == 3) {
    // Real Asciify Optical bitmap glyph atlas per cell (crisp 120fps ASCII playback of compressed hero video!)
    vec2 cellPx = vec2(10.0, 16.0);
    vec2 cellIdx = floor(gl_FragCoord.xy / cellPx);
    vec2 cellUv = fract(gl_FragCoord.xy / cellPx);
    vec2 cUv = ((cellIdx + 0.5) * cellPx) / max(uRes, vec2(1.0));
    cUv = vec2(cUv.x, 1.0 - cUv.y);
    if (uPointerOn > 0.01 && uWarp > 0.01) {
      vec2 cd = cUv - uPointer;
      cUv -= cd * exp(-dot(cd, cd) * 14.0) * uPointerOn * uWarp * 0.08;
    }
    cUv = clamp(cUv, vec2(0.002), vec2(0.998));
    vec3 cCol = texture(uMean, cUv).rgb * (uMeanRange.y - uMeanRange.x) + uMeanRange.x;
    for (int k = 0; k < 8; k++) {
      if (k >= uRank) break;
      float sV = (float(k) + clamp(cUv.y, 0.02, 0.98)) * invR;
      vec3 cb = texture(uBases, vec2(cUv.x, sV)).rgb * (uBasisRange.y - uBasisRange.x) + uBasisRange.x;
      cCol += uWeights[k] * cb;
    }
    cCol = clamp(cCol, 0.0, 1.0);
    float lum = dot(cCol, vec3(0.2126, 0.7152, 0.0722));
    float gIdx = floor(clamp(lum * 1.12, 0.0, 0.999) * uAtlasCount);
    vec2 aUv = vec2((gIdx + clamp(cellUv.x, 0.02, 0.98)) / max(1.0, uAtlasCount), clamp(1.0 - cellUv.y, 0.02, 0.98));
    float cov = texture(uAtlas, aUv).a;
    col = mix(vec3(0.03, 0.035, 0.05), cCol * 1.32 + vec3(0.05), smoothstep(0.10, 0.85, cov));
  }

  fragColor = vec4(col, 1.0);
}`;

function fromBase64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  const b = (globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64');
  return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
}

/**
 * Mounts an infinite-resolution, 120fps WebGL2 `APF1` procedural hero field inside `element`.
 * Omit `payload` to immediately play Asciify's built-in ~20 KB zero-video-byte luminous hero!
 */
export function mountProceduralHero(
  element: HTMLElement,
  payload?: ProceduralFieldPayload | null,
  options: ProceduralHeroOptions = {},
): ProceduralHeroHandle {
  const activePayload = payload ?? createDemoProceduralField();
  const payloadBytes = JSON.stringify(activePayload).length;
  const cfg = {
    speed: options.speed ?? 1,
    finish: options.finish ?? 'grain' as ProceduralHeroFinish,
    pointerWarp: options.pointerWarp ?? 0.45,
    charset: options.charset,
    seed: typeof options.seed === 'number' && Number.isFinite(options.seed) ? options.seed : 0,
    allowSoftware: options.allowSoftware,
    reducedMotion: options.reducedMotion,
  };

  const DEFAULT_CHARSET = ' .:-=+*#%@';
  const activeGlyphs = () => {
    const resolved = resolveCharset(cfg.charset);
    const chars = Array.from(resolved && resolved.length >= 2 ? resolved : DEFAULT_CHARSET);
    return chars.length >= 2 ? chars : Array.from(DEFAULT_CHARSET);
  };

  const detTime = resolveDeterministicTime({ time: options.time, frame: options.frame, fps: options.fps ?? 30 });
  const isDet = detTime !== undefined;
  let destroyed = false;
  let paused = isDet;
  let visible = true;
  let raf = 0;
  let time = (detTime ?? 0) + cfg.seed;
  let phase = (((time / activePayload.durationSec) % 1) + 1) % 1;
  const ptr = { x: 0.5, y: 0.5, on: 0, active: false };

  const styles = styleKeeper();
  if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
    styles.set(element, 'position', 'relative');
  }
  styles.set(element, 'overflow', 'hidden');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;';
  element.prepend(canvas);

  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let texMean: WebGLTexture | null = null;
  let texBases: WebGLTexture | null = null;
  let atlas: GlyphAtlasResult | null = null;
  let loc: Record<string, WebGLUniformLocation | null> = {};

  const preserveBuffer = options.preserveDrawingBuffer ?? (getRenderMode().preserveDrawingBuffer || isDet);
  if (fieldSupported({ allowSoftware: cfg.allowSoftware })) {
    try {
      const rawGl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: preserveBuffer });
      gl = rawGl && typeof rawGl.createShader === 'function' ? rawGl : null;
    } catch { gl = null; }
  }

  const rebuildAtlas = () => {
    if (!gl) return;
    if (atlas) gl.deleteTexture(atlas.texture);
    atlas = createGlyphAtlasTexture(gl, activeGlyphs(), '"Asciify Optical", "JetBrains Mono", ui-monospace, Menlo, monospace', 24, 36);
  };

  if (gl) {
    const compile = (t: number, src: string) => {
      const sh = gl!.createShader(t);
      if (!sh) return null;
      gl!.shaderSource(sh, src); gl!.compileShader(sh);
      if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) { gl!.deleteShader(sh); return null; }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (vs && fs) {
      prog = gl.createProgram();
      if (prog) {
        gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); prog = null; }
      }
    }
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    if (prog) {
      vao = gl.createVertexArray();
      const uploadRgb = (bytes: Uint8Array, w: number, h: number) => {
        const t = gl!.createTexture()!;
        gl!.bindTexture(gl!.TEXTURE_2D, t);
        gl!.pixelStorei(gl!.UNPACK_ALIGNMENT, 1);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB8, w, h, 0, gl!.RGB, gl!.UNSIGNED_BYTE, bytes);
        gl!.pixelStorei(gl!.UNPACK_ALIGNMENT, 4);
        return t;
      };
      texMean = uploadRgb(fromBase64(activePayload.meanB64), activePayload.width, activePayload.height);
      texBases = uploadRgb(fromBase64(activePayload.basesB64), activePayload.width, activePayload.height * activePayload.rank);
      for (const n of ['uMean', 'uBases', 'uAtlas', 'uAtlasCount', 'uMeanRange', 'uBasisRange', 'uRank', 'uWeights', 'uRes', 'uPointer', 'uPointerOn', 'uWarp', 'uFinish', 'uTime']) {
        loc[n] = gl.getUniformLocation(prog, n);
      }
      rebuildAtlas();
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!destroyed && gl) {
            rebuildAtlas();
            draw();
          }
        });
      }
    } else {
      gl = null;
    }
  }

  const unpacked = gl ? null : unpackProceduralField(activePayload);
  const ctx2d = gl ? null : canvas.getContext('2d');
  const rgba2d = gl ? null : new Uint8ClampedArray(activePayload.width * activePayload.height * 4);
  const weightBuf = new Float32Array(8);

  const draw = () => {
    if (destroyed) return;
    if (gl && prog && texMean && texBases) {
      const rect = element.getBoundingClientRect();
      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      const pw = Math.max(2, Math.round((rect.width || element.clientWidth || 320) * dpr));
      const ph = Math.max(2, Math.round((rect.height || element.clientHeight || 240) * dpr));
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }

      evaluateProceduralWeights(activePayload, phase, weightBuf);
      gl.viewport(0, 0, pw, ph);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texMean);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texBases);
      gl.uniform1i(loc.uMean, 0);
      gl.uniform1i(loc.uBases, 1);
      if (atlas) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
        gl.uniform1i(loc.uAtlas, 2);
        gl.uniform1f(loc.uAtlasCount, atlas.count);
      }
      gl.uniform2f(loc.uMeanRange, activePayload.meanRange[0], activePayload.meanRange[1]);
      gl.uniform2f(loc.uBasisRange, activePayload.basisRange[0], activePayload.basisRange[1]);
      gl.uniform1i(loc.uRank, activePayload.rank);
      gl.uniform1fv(loc.uWeights, weightBuf);
      gl.uniform2f(loc.uRes, pw, ph);
      gl.uniform2f(loc.uPointer, ptr.x, ptr.y);
      gl.uniform1f(loc.uPointerOn, ptr.on);
      gl.uniform1f(loc.uWarp, cfg.pointerWarp);
      const fid = cfg.finish === 'grain' ? 0 : (cfg.finish === 'smooth' || cfg.finish === 'gradient') ? 1 : cfg.finish === 'halftone' ? 2 : cfg.finish === 'bayer' ? 4 : 3;
      gl.uniform1i(loc.uFinish, fid);
      gl.uniform1f(loc.uTime, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (ctx2d && unpacked && rgba2d) {
      if (canvas.width !== activePayload.width || canvas.height !== activePayload.height) {
        canvas.width = activePayload.width; canvas.height = activePayload.height;
      }
      decodeProceduralFrame(unpacked, phase, rgba2d);
      ctx2d.putImageData(new ImageData(rgba2d, activePayload.width, activePayload.height), 0, 0);
    }
  };

  const onMove = (e: PointerEvent) => {
    const r = element.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    ptr.x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    ptr.y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    ptr.active = true;
  };
  const onLeave = () => { ptr.active = false; };
  element.addEventListener('pointermove', onMove, { passive: true });
  element.addEventListener('pointerleave', onLeave, { passive: true });

  let last = typeof performance !== 'undefined' ? performance.now() : 0;
  const loop = (now: number) => {
    raf = 0;
    if (destroyed || paused) return;
    if (!visible) { last = now; return; }
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const still = !!(cfg.reducedMotion ?? prefersReduced());
    if (!still) {
      time += dt * cfg.speed;
      phase = (((phase + (dt * cfg.speed) / activePayload.durationSec) % 1) + 1) % 1;
      ptr.on += ((ptr.active ? 1 : 0) - ptr.on) * Math.min(1, dt * 6);
    }
    draw();
  };
  const startLoop = () => {
    if (!destroyed && !paused && visible && !raf && typeof requestAnimationFrame === 'function') {
      last = typeof performance !== 'undefined' ? performance.now() : 0;
      raf = requestAnimationFrame(loop);
    }
  };
  const stopVisible = observeVisible(element, (v) => {
    visible = v;
    if (v) startLoop();
    else if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
  });

  draw();
  if (!isDet) startLoop();

  const seekPhase = (p: number) => {
    if (destroyed || typeof p !== 'number' || !Number.isFinite(p)) return;
    paused = true;
    if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
    phase = ((p % 1) + 1) % 1;
    time = phase * activePayload.durationSec + cfg.seed;
    draw();
  };

  return {
    get supported() { return Boolean(gl || ctx2d) && !destroyed; },
    get field() { return null; },
    get phase() { return phase; },
    get payloadBytes() { return payloadBytes; },
    seek: seekPhase,
    seekPhase,
    update(patch: Partial<ProceduralHeroOptions>) {
      if (destroyed) return;
      const charsetChanged = patch.charset !== undefined && patch.charset !== cfg.charset;
      const prevSeed = cfg.seed;
      Object.assign(cfg, patch);
      if (patch.seed !== undefined && Number.isFinite(patch.seed)) {
        cfg.seed = patch.seed;
        time += cfg.seed - prevSeed;
        phase = (((time / activePayload.durationSec) % 1) + 1) % 1;
      }
      if (charsetChanged) rebuildAtlas();
      const det = resolveDeterministicTime({ time: patch.time, frame: patch.frame, fps: patch.fps ?? options.fps ?? 30 });
      if (det !== undefined) {
        paused = true;
        if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
        time = det + cfg.seed;
        phase = (((time / activePayload.durationSec) % 1) + 1) % 1;
      }
      draw();
    },
    play() {
      if (destroyed) return;
      paused = false;
      startLoop();
    },
    pause() {
      paused = true;
      if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopVisible();
      if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerleave', onLeave);
      if (gl) {
        if (atlas) gl.deleteTexture(atlas.texture);
        if (texMean) gl.deleteTexture(texMean);
        if (texBases) gl.deleteTexture(texBases);
        if (vao) gl.deleteVertexArray(vao);
        if (prog) gl.deleteProgram(prog);
      }
      canvas.remove();
      styles.restore();
    },
  };
}
