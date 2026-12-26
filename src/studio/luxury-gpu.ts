/**
 * Zero-lag WebGL2 GPU fast-path for Studio's Physically-Based Optical Material styles
 * (`mercury`, `prism`, `foil`, `silk`). Shares the exact GLSL core and 3D beveled glyph
 * atlas with `luxuryField` and `infiniteAsciiCanvas` so Studio runs at 120–240 FPS with
 * zero per-cell JavaScript loops.
 */
import {
  LUXURY_GLSL_CORE,
  LUXURY_GLYPH_RAMP,
  materialToId,
  type LuxuryMaterial,
} from '../kit/luxury-field';
import { createBeveledGlyphAtlasTexture, type GlyphAtlasResult } from '../kit/wave2-gl';
import { isWideGlyph, resolveCharset, WIDE_FONT } from './characters';

export const STUDIO_LUXURY_STYLES = new Set<string>(['mercury', 'prism', 'foil', 'silk']);
export const isStudioLuxuryStyle = (style: string): style is LuxuryMaterial => STUDIO_LUXURY_STYLES.has(style);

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

uniform sampler2D uPhoto;
uniform sampler2D uAtlas;
uniform float uAtlasCount;
uniform vec2 uRes;
uniform vec2 uCellPx;
uniform vec2 uLight;
uniform float uTime;
uniform int uMaterial;
uniform float uLightTheme;
uniform vec3 uTint;
uniform float uIntensity;

${LUXURY_GLSL_CORE}

void main() {
  vec2 localPx = vUv * uRes;
  vec3 col = evalLuxuryMaterial(
    uMaterial,
    uPhoto,
    uAtlas,
    uAtlasCount,
    vUv,
    localPx,
    uRes,
    uCellPx.x,
    uCellPx.y,
    uLight,
    uTime,
    uLightTheme,
    uTint,
    uIntensity
  );
  fragColor = vec4(col, 1.0);
}`;

export interface StudioGpuLuxuryParams {
  readonly style: LuxuryMaterial;
  readonly source: HTMLCanvasElement | OffscreenCanvas;
  readonly width: number;
  readonly height: number;
  readonly cellW: number;
  readonly cellH: number;
  readonly time: number;
  readonly lightTheme: boolean;
  readonly tint: readonly [number, number, number];
  readonly lightX: number;
  readonly lightY: number;
  readonly intensity?: number;
  readonly charset?: string;
}

export interface StudioGpuLuxury {
  render(params: StudioGpuLuxuryParams): HTMLCanvasElement | OffscreenCanvas | null;
  destroy(): void;
}

function createWorkerBeveledAtlas(
  gl: WebGL2RenderingContext,
  chars: readonly string[],
  fontFamily = '"Asciify Optical", "JetBrains Mono", ui-monospace, Menlo, monospace',
  cellW = 32,
  cellH = 48,
): GlyphAtlasResult | null {
  if (typeof OffscreenCanvas === 'undefined' || !chars.length) return null;
  const count = chars.length;
  const w = cellW * count;
  const h = cellH;
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  const normalFont = `600 ${Math.round(cellH * 0.78)}px ${fontFamily}`;
  const wideFont = `600 ${Math.max(4, Math.min(Math.round(cellH * 0.78), Math.round((cellW - 2) * 0.92)))}px ${WIDE_FONT}`;
  ctx.font = normalFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < count; i++) {
    const ch = chars[i];
    if (ch && ch !== ' ') {
      const wide = isWideGlyph(ch);
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * cellW + 1, 1, Math.max(1, cellW - 2), Math.max(1, cellH - 2));
      ctx.clip();
      ctx.font = wide ? wideFont : normalFont;
      ctx.fillText(ch, (i + 0.5) * cellW, cellH * 0.52);
      ctx.restore();
    }
  }
  const src = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const mask = new Float32Array(n);
  for (let i = 0; i < n; i++) mask[i] = src[i * 4 + 3] / 255;
  const tmp = new Float32Array(n);
  const height = new Float32Array(n);
  const kw = [0.12, 0.22, 0.32, 0.22, 0.12];
  for (let g = 0; g < count; g++) {
    const xMin = g * cellW, xMax = xMin + cellW - 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = xMin; x <= xMax; x++) {
        let s = 0;
        for (let k = -2; k <= 2; k++) s += mask[row + (x + k < xMin ? xMin : x + k > xMax ? xMax : x + k)]! * kw[k + 2]!;
        tmp[row + x] = s;
      }
    }
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = xMin; x <= xMax; x++) {
        let s = 0;
        for (let k = -2; k <= 2; k++) s += tmp[(y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k) * w + x]! * kw[k + 2]!;
        height[row + x] = s;
      }
    }
  }
  const out = new Uint8Array(n * 4);
  for (let g = 0; g < count; g++) {
    const xMin = g * cellW, xMax = xMin + cellW - 1;
    for (let y = 0; y < h; y++) {
      const ym = y > 0 ? y - 1 : 0, yp = y < h - 1 ? y + 1 : h - 1;
      for (let x = xMin; x <= xMax; x++) {
        const xm = x > xMin ? x - 1 : xMin, xp = x < xMax ? x + 1 : xMax;
        const idx = y * w + x;
        const gx = (height[y * w + xp]! - height[y * w + xm]!) * 2.8;
        const gy = (height[yp * w + x]! - height[ym * w + x]!) * 2.8;
        const invLen = 1 / Math.hypot(gx, gy, 1);
        const o = idx * 4;
        out[o] = Math.round(mask[idx]! * 255);
        out[o + 1] = Math.round(Math.min(1, height[idx]! * 1.15) * 255);
        out[o + 2] = Math.round(((-gx * invLen) * 0.5 + 0.5) * 255);
        out[o + 3] = Math.round(((-gy * invLen) * 0.5 + 0.5) * 255);
      }
    }
  }
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.generateMipmap(gl.TEXTURE_2D);
  return { texture: tex, count, cellW, cellH };
}

function buildBeveledAtlas(gl: WebGL2RenderingContext, glyphs: readonly string[]): GlyphAtlasResult | null {
  return typeof document !== 'undefined'
    ? createBeveledGlyphAtlasTexture(gl, glyphs)
    : createWorkerBeveledAtlas(gl, glyphs);
}

export function createStudioGpuLuxury(): StudioGpuLuxury | null {
  const canvas: HTMLCanvasElement | OffscreenCanvas | null =
    typeof document !== 'undefined'
      ? document.createElement('canvas')
      : typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(1, 1)
        : null;
  if (!canvas) return null;
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  }) as WebGL2RenderingContext | null;
  if (!gl || typeof gl.createShader !== 'function') return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  let atlas: GlyphAtlasResult | null = buildBeveledAtlas(gl, LUXURY_GLYPH_RAMP);
  let atlasCharsetKey = '';
  const photoTex = gl.createTexture();
  if (!atlas || !photoTex) {
    gl.deleteProgram(prog);
    if (atlas) gl.deleteTexture(atlas.texture);
    if (photoTex) gl.deleteTexture(photoTex);
    return null;
  }

  // Pre-cached uniform locations (0 lookups per frame)
  const uPhoto = gl.getUniformLocation(prog, 'uPhoto');
  const uAtlas = gl.getUniformLocation(prog, 'uAtlas');
  const uAtlasCount = gl.getUniformLocation(prog, 'uAtlasCount');
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uCellPx = gl.getUniformLocation(prog, 'uCellPx');
  const uLight = gl.getUniformLocation(prog, 'uLight');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uMaterial = gl.getUniformLocation(prog, 'uMaterial');
  const uLightTheme = gl.getUniformLocation(prog, 'uLightTheme');
  const uTint = gl.getUniformLocation(prog, 'uTint');
  const uIntensity = gl.getUniformLocation(prog, 'uIntensity');

  return {
    render(p) {
      if (p.width < 1 || p.height < 1 || gl.isContextLost?.()) return null;
      if (canvas.width !== p.width || canvas.height !== p.height) {
        canvas.width = p.width;
        canvas.height = p.height;
      }
      gl.viewport(0, 0, p.width, p.height);
      gl.useProgram(prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, photoTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.source);
      gl.uniform1i(uPhoto, 0);

      const wantedKey = p.charset ? (resolveCharset(p.charset) ?? p.charset) : '';
      if (wantedKey !== atlasCharsetKey) {
        const glyphs = wantedKey ? Array.from(wantedKey) : LUXURY_GLYPH_RAMP;
        const nextAtlas = glyphs.length >= 2 ? buildBeveledAtlas(gl, glyphs) : null;
        if (nextAtlas) {
          if (atlas) gl.deleteTexture(atlas.texture);
          atlas = nextAtlas;
          atlasCharsetKey = wantedKey;
        }
      }
      if (!atlas) return null;

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
      gl.uniform1i(uAtlas, 1);

      gl.uniform1f(uAtlasCount, atlas.count);
      gl.uniform2f(uRes, p.width, p.height);
      gl.uniform2f(uCellPx, Math.max(4, p.cellW), Math.max(6, p.cellH));
      gl.uniform2f(uLight, p.lightX, p.lightY);
      gl.uniform1f(uTime, p.time);
      gl.uniform1i(uMaterial, materialToId(p.style));
      gl.uniform1f(uLightTheme, p.lightTheme ? 1 : 0);
      gl.uniform3f(uTint, p.tint[0], p.tint[1], p.tint[2]);
      gl.uniform1f(uIntensity, p.intensity ?? 1.15);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas;
    },
    destroy() {
      gl.deleteTexture(photoTex);
      if (atlas) gl.deleteTexture(atlas.texture);
      gl.deleteProgram(prog);
    },
  };
}
