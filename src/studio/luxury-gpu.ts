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
import { resolveCharset } from './characters';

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
  readonly source: HTMLCanvasElement;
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
  render(params: StudioGpuLuxuryParams): HTMLCanvasElement | null;
  destroy(): void;
}

export function createStudioGpuLuxury(): StudioGpuLuxury | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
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
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  let atlas: GlyphAtlasResult | null = createBeveledGlyphAtlasTexture(gl, LUXURY_GLYPH_RAMP);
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
      if (p.width < 1 || p.height < 1) return null;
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
        const nextAtlas = glyphs.length >= 2 ? createBeveledGlyphAtlasTexture(gl, glyphs) : null;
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
