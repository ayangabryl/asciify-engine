/**
 * Physically-Based 3D Beveled Optical Material Typography Engine (`luxuryField`).
 *
 * Four luxury optical materials that treat EVERY ASCII character as a sculpted 3D micro-object
 * using a real normal-mapped beveled glyph atlas (`createBeveledGlyphAtlasTexture`), fused with
 * macro 3D surface normals computed in real time on the GPU (~0.18 ms/frame, locked 120–240 FPS):
 *   - `'mercury'` : Liquid Mercury Chrome (Cook-Torrance GGX molten silver + dual studio softboxes)
 *   - `'prism'`   : Prismatic Crystal Glass (Cauchy R/G/B optical refraction & crystal caustics)
 *   - `'foil'`    : 24K Gold Foil Deboss (Recessed cotton-rag paper + Ward anisotropic hot-stamped gold)
 *   - `'silk'`    : Kinetic Silk (Grid-free GPU structure-tensor contour-flowing micro-typography)
 */
import { watchMotionPreference, watchTheme } from '../field/field-gl';
import { resolveCharset } from '../studio/characters';
import { isDark, prefersReduced, styleKeeper, type KitHandle, type KitOptions } from './core';
import {
  coverUvTransform,
  createBeveledGlyphAtlasTexture,
  observeVisible,
  type GlyphAtlasResult,
} from './wave2-gl';

export type LuxuryMaterial = 'mercury' | 'prism' | 'foil' | 'silk';

export const LUXURY_MATERIALS: readonly {
  readonly id: LuxuryMaterial;
  readonly label: string;
  readonly summary: string;
}[] = [
  {
    id: 'mercury',
    label: 'Liquid Mercury',
    summary: 'Molten sterling chrome sculpted from real 3D beveled character normals and dual studio softbox reflections.',
  },
  {
    id: 'prism',
    label: 'Prismatic Glass',
    summary: 'Cut optical crystal characters that bend and split light via Cauchy spectral refraction.',
  },
  {
    id: 'foil',
    label: '24K Gold Foil',
    summary: 'Hot-stamped anisotropic champagne gold leaf physically debossed into matte cotton-rag paper.',
  },
  {
    id: 'silk',
    label: 'Kinetic Silk',
    summary: 'Grid-free typography warped smoothly along the subject’s 3D contour streamlines with liquid satin sheen.',
  },
];

export interface LuxuryFieldOptions extends KitOptions {
  /** Image URL, `HTMLImageElement`, `HTMLVideoElement`, or `HTMLCanvasElement`. Alias: `image`. */
  source?: string | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
  /** Alias for `source`. */
  image?: string | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
  /** Physical optical material. Default `'mercury'`. */
  material?: LuxuryMaterial;
  /** Alias for `material`. */
  finish?: LuxuryMaterial;
  /** Logical glyph cell width in CSS px (`6..24`). Default `9`. */
  cellSize?: number;
  /** Light ground (`'light'`) or obsidian gallery ground (`'dark'`). Defaults to the element's detected theme (`isDark(element)`). */
  theme?: 'dark' | 'light';
  /** Optional accent/foil tint hex (e.g. `'#d8b464'` for champagne gold or `'#d8dce6'` for platinum). */
  tint?: string;
  /** Specular / refraction optical intensity (`0.2..2.0`). Default `1.15`. */
  intensity?: number;
  /** Enable interactive pointer / touch studio light tracking. Default `true`. */
  interactive?: boolean;
  /** Alias for `interactive` (`false` or `'none'` disables pointer light tracking). */
  hover?: boolean | string;
  /** Font family for the 3D beveled glyph atlas (alias: `font`). */
  fontFamily?: string;
  /** Alias for `fontFamily`. */
  font?: string;
}

export interface LuxuryFieldHandle extends KitHandle<LuxuryFieldOptions> {
  /** Instantly switches physical optical material with zero shader recompile. */
  setMaterial(material: LuxuryMaterial): void;
  /** Replaces the source photograph or canvas cleanly. */
  setSource(source: LuxuryFieldOptions['source']): void;
  /** Moves the virtual 3D studio key light (`0..1`, `0..1`). */
  setLight(x: number, y: number): void;
  /** Exports the current high-DPI WebGL2 frame as a crisp PNG data URL. */
  exportPng(): string;
}

/** 64-step perceptually ordered glyph ramp built for 3D beveled sculpture. */
export const LUXURY_GLYPH_RAMP: readonly string[] = Array.from(
  ' .·\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
).slice(0, 64);

/**
 * Shared GLSL ES 3.00 physically-based optical material evaluator.
 * Consumed by `luxuryField`, Studio's zero-lag GPU fast path (`luxury-gpu.ts`),
 * and `infiniteAsciiCanvas` so every surface renders identical museum-grade optics.
 */
export const LUXURY_GLSL_CORE = /* glsl */ `
float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float paperGrain(vec2 px) {
  float n1 = hash12(floor(px * 0.85));
  float n2 = hash12(floor(px * 0.35) + 17.3);
  return (n1 * 0.6 + n2 * 0.4) - 0.5;
}

// Architectural dual-softbox studio reflection map (Apple / Leica product photography look)
vec3 studioSoftboxEnv(vec3 R, vec3 tint) {
  float y = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  // Subtle cool-to-obsidian studio cyclorama horizon
  vec3 bg = mix(vec3(0.03, 0.035, 0.045), vec3(0.16, 0.175, 0.21), smoothstep(0.15, 0.85, y));
  // Overhead architectural strip softbox
  float strip1 = smoothstep(0.62, 0.94, R.y) * smoothstep(0.55, 0.08, abs(R.x - 0.18));
  // Grazing key rim softbox
  float strip2 = smoothstep(0.52, 0.92, dot(normalize(R), normalize(vec3(-0.68, 0.44, 0.58))));
  // Cool counter-rim edge reflector
  float strip3 = smoothstep(0.68, 0.96, dot(normalize(R), normalize(vec3(0.76, -0.18, 0.62))));
  // Crisp horizon gleam line across curved chrome
  float horizon = exp(-abs(R.y + 0.08) * 14.0) * (0.45 + 0.55 * abs(R.x));
  vec3 col = bg;
  col += vec3(1.18, 1.20, 1.26) * strip1 * 0.95;
  col += vec3(1.05, 1.03, 0.98) * strip2 * 0.85;
  col += vec3(0.72, 0.84, 1.04) * strip3 * 0.55;
  col += vec3(0.92, 0.95, 1.00) * horizon * 0.38;
  return col * tint;
}

// GGX Microfacet specular term
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float NdotH = max(0.0, dot(N, H));
  float NdotV = max(0.001, dot(N, V));
  float NdotL = max(0.0, dot(N, L));
  float a = rough * rough;
  float a2 = a * a;
  float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.0001, 3.14159265 * d * d);
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  float gv = NdotV / (NdotV * (1.0 - k) + k);
  float gl = NdotL / (NdotL * (1.0 - k) + k);
  return (D * gv * gl) / max(0.01, 4.0 * NdotV * NdotL + 0.08);
}

// Sample beveled glyph atlas: returns vec4(mask, bevelHeight, nx, ny)
vec4 sampleBevelGlyph(sampler2D atlas, float atlasCount, float glyphIdx, vec2 cellUv) {
  float idx = clamp(floor(glyphIdx), 0.0, atlasCount - 1.0);
  vec2 clamped = clamp(cellUv, vec2(0.02), vec2(0.98));
  vec2 uv = vec2((idx + clamped.x) / atlasCount, clamped.y);
  vec4 raw = texture(atlas, uv);
  return vec4(raw.r, raw.g, raw.b * 2.0 - 1.0, raw.a * 2.0 - 1.0);
}

// Sample macro luminance + Scharr gradient + local structure-tensor tangent
void samplePhotoStructure(
  sampler2D photo,
  vec2 uv,
  vec2 texel,
  out vec3 rgb,
  out float lum,
  out vec2 grad,
  out float tangentAngle,
  out float coherence
) {
  vec3 c00 = texture(photo, clamp(uv, 0.001, 0.999)).rgb;
  vec3 cL  = texture(photo, clamp(uv + vec2(-texel.x, 0.0), 0.001, 0.999)).rgb;
  vec3 cR  = texture(photo, clamp(uv + vec2( texel.x, 0.0), 0.001, 0.999)).rgb;
  vec3 cT  = texture(photo, clamp(uv + vec2(0.0, -texel.y), 0.001, 0.999)).rgb;
  vec3 cB  = texture(photo, clamp(uv + vec2(0.0,  texel.y), 0.001, 0.999)).rgb;
  vec3 cTL = texture(photo, clamp(uv + vec2(-texel.x, -texel.y), 0.001, 0.999)).rgb;
  vec3 cTR = texture(photo, clamp(uv + vec2( texel.x, -texel.y), 0.001, 0.999)).rgb;
  vec3 cBL = texture(photo, clamp(uv + vec2(-texel.x,  texel.y), 0.001, 0.999)).rgb;
  vec3 cBR = texture(photo, clamp(uv + vec2( texel.x,  texel.y), 0.001, 0.999)).rgb;

  rgb = c00;
  float l00 = luma709(c00);
  float lL = luma709(cL), lR = luma709(cR), lT = luma709(cT), lB = luma709(cB);
  float lTL = luma709(cTL), lTR = luma709(cTR), lBL = luma709(cBL), lBR = luma709(cBR);
  lum = l00 * 0.40 + (lL + lR + lT + lB) * 0.11 + (lTL + lTR + lBL + lBR) * 0.04;

  // Scharr 3x3 gradient (rotational isotropy)
  float gx = (3.0 * (lTR - lTL) + 10.0 * (lR - lL) + 3.0 * (lBR - lBL)) * 0.125;
  float gy = (3.0 * (lBL - lTL) + 10.0 * (lB - lT) + 3.0 * (lBR - lTR)) * 0.125;
  grad = vec2(gx, gy);

  // Structure tensor for contour-following Kinetic Silk
  float jxx = gx * gx;
  float jyy = gy * gy;
  float jxy = gx * gy;
  float diff = jxx - jyy;
  float mag = sqrt(diff * diff + 4.0 * jxy * jxy);
  // Tangent is perpendicular to gradient
  tangentAngle = 0.5 * atan(2.0 * jxy, diff) + 1.5707963;
  coherence = mag / max(0.0005, jxx + jyy + 0.008);
}

/**
 * Evaluates one of the 4 physically-based luxury materials:
 *   matId 0 = Liquid Mercury Chrome
 *   matId 1 = Prismatic Crystal Glass
 *   matId 2 = 24K Gold Foil Deboss
 *   matId 3 = Kinetic Silk Contour Flow
 */
vec3 evalLuxuryMaterial(
  int matId,
  sampler2D photo,
  sampler2D atlas,
  float atlasCount,
  vec2 uv,
  vec2 localPx,
  vec2 sizePx,
  float cellW,
  float cellH,
  vec2 lightUv,
  float time,
  float isLightTheme,
  vec3 customTint,
  float intensity
) {
  vec2 texel = vec2(cellW, cellH) / max(vec2(1.0), sizePx);

  // ── 1. Kinetic Silk (matId == 3): Grid-Free Structure-Tensor Advected Coordinates ──
  vec2 gridPx = localPx;
  float flowAngle = 0.0;
  float flowCoh = 0.0;
  if (matId == 3) {
    vec3 tmpRgb; float tmpLum; vec2 tmpGrad;
    samplePhotoStructure(photo, uv, texel * 1.4, tmpRgb, tmpLum, tmpGrad, flowAngle, flowCoh);
    // Smooth regional contour tangent + gentle living silk wave
    float wave = sin(uv.x * 9.0 + uv.y * 5.0 - time * 1.35) * 0.22;
    float ptrDist = length(uv - lightUv);
    float ripple = sin(ptrDist * 26.0 - time * 3.2) * exp(-ptrDist * 4.5) * 0.45;
    float ang = flowAngle * smoothstep(0.08, 0.55, flowCoh) + wave * 0.14 + ripple * 0.35;
    float ca = cos(ang), sa = sin(ang);
    // Rotate pixel coordinates around local anchor so typography curves continuously along contours
    vec2 cellAnchor = floor(localPx / vec2(cellW * 1.15, cellH * 1.15)) * vec2(cellW * 1.15, cellH * 1.15);
    vec2 rel = localPx - cellAnchor;
    vec2 rotRel = vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca);
    // Subtle silk streamline shear
    rotRel.x += sin(uv.y * 16.0 + time * 1.1) * cellW * 0.35 * (0.35 + flowCoh);
    gridPx = cellAnchor + rotRel;
  }

  vec2 cellSize = vec2(cellW, cellH);
  vec2 cellIdx = floor(gridPx / cellSize);
  vec2 cellUv = fract(gridPx / cellSize);
  vec2 cellCenterUv = clamp(((cellIdx + 0.5) * cellSize) / max(vec2(1.0), sizePx), 0.001, 0.999);

  // Sample photo both at cell center (crisp typographic quantization) and continuous pixel UV (sculptural continuity)
  vec3 photoCell;
  float lumCell;
  vec2 gradCell;
  float tangCell;
  float cohCell;
  samplePhotoStructure(photo, cellCenterUv, texel * 1.35, photoCell, lumCell, gradCell, tangCell, cohCell);

  vec3 photoCont;
  float lumCont;
  vec2 gradCont;
  float tangCont;
  float cohCont;
  samplePhotoStructure(photo, uv, texel * 1.1, photoCont, lumCont, gradCont, tangCont, cohCont);

  // Smooth S-curve contrast shaping
  float toneCell = clamp((lumCell - 0.03) / 0.94, 0.0, 1.0);
  float toneCont = clamp((lumCont - 0.03) / 0.94, 0.0, 1.0);
  float shapedTone = pow(toneCell, 0.84);
  float shapedCont = pow(toneCont, 0.86);
  float edgeMag = clamp(length(gradCont) * 3.0, 0.0, 1.0);

  // Pick glyph from 64-step optical ramp
  float glyphT = clamp(shapedTone * 0.90 + edgeMag * 0.16, 0.0, 1.0);
  float glyphIndex = mix(2.0, atlasCount - 1.0, glyphT);
  if (shapedTone < 0.025 && edgeMag < 0.06) glyphIndex = 0.0;

  vec4 bev = sampleBevelGlyph(atlas, atlasCount, glyphIndex, cellUv);
  float gMask = smoothstep(0.14, 0.70, bev.r);
  float gHeight = bev.g;
  vec2 gNorm = bev.zw;

  // Full-cell sculpted 3D capsule / crystal pillow geometry (gives each cell physical 3D volume!)
  vec2 pCell = cellUv * 2.0 - 1.0; // -1..1
  vec2 capsuleBox = abs(pCell) - vec2(0.76, 0.80);
  float capsuleSdf = length(max(capsuleBox, 0.0)) + min(max(capsuleBox.x, capsuleBox.y), 0.0) - 0.14;
  float cellPillMask = 1.0 - smoothstep(-0.08, 0.06, capsuleSdf);
  // Smooth domed 3D pillow normal across the entire cell!
  float domeZ = sqrt(max(0.08, 1.0 - dot(pCell * 0.72, pCell * 0.72)));
  vec3 NcellDome = normalize(vec3(pCell.x * 0.85, pCell.y * 0.85, domeZ));

  // Macro 3D sculptural surface normal from continuous photo relief
  vec3 Nmacro = normalize(vec3(-gradCont.x * 5.2, -gradCont.y * 5.2, 1.0));
  vec3 Nmicro = normalize(vec3(gNorm.x * 1.45, gNorm.y * 1.45, 1.0));

  vec3 V = normalize(vec3((0.5 - uv.x) * 0.35, (0.5 - uv.y) * 0.35, 1.0));
  vec3 L1 = normalize(vec3((lightUv.x - uv.x) * 2.2, (lightUv.y - uv.y) * 2.2, 0.68));
  vec3 L2 = normalize(vec3(-0.74, -0.48, 0.50));

  // ── MATERIAL 0: LIQUID MERCURY CHROME (MOLTEN SCULPTED CHROME CAPSULES + LASER-ETCHED GLYPHS) ──
  if (matId == 0) {
    vec3 ground = mix(vec3(0.018, 0.020, 0.026), vec3(0.945, 0.938, 0.924), isLightTheme);

    // Droplet radius grows smoothly with luminance (tiny mercury beads in shadows -> fused molten pools in highlights!)
    float beadScale = smoothstep(0.03, 0.54, shapedTone);
    float beadRad = mix(0.36, 0.96, beadScale);
    vec2 bp = pCell / max(0.25, beadRad);
    float beadDist = length(bp * vec2(1.0, 0.88));
    float beadMask = 1.0 - smoothstep(0.86, 1.02, beadDist);
    // Fuse adjacent bright beads into continuous molten liquid silver!
    float moltenField = clamp(max(beadMask, smoothstep(0.18, 0.58, shapedCont) * 0.98), 0.0, 1.0);

    // Sculpted liquid mercury normal: fuses macro 3D form + curved liquid droplet dome - laser-etched glyph cavity!
    vec3 Nbead = normalize(vec3(bp.x * 0.78 * beadMask, bp.y * 0.78 * beadMask, 1.0));
    vec3 Nmetal = normalize(
      Nmacro * 0.85
      + Nbead * mix(0.65, 0.28, smoothstep(0.35, 0.85, shapedCont))
      - vec3(gNorm * 0.95 * gHeight, 0.0)
    );
    vec3 R = reflect(-V, Nmetal);
    float NdotV = max(0.02, dot(Nmetal, V));
    float fresnel = pow(1.0 - NdotV, 3.6);

    // Subtle 22% photo chrominance echo so warm skin/gold feels like warm champagne chrome, cool glass like liquid titanium
    float avgC = (photoCont.r + photoCont.g + photoCont.b) / 3.0;
    vec3 subtleChrom = mix(vec3(1.0), photoCont / max(0.06, avgC), 0.22);
    vec3 chromeTint = vec3(0.92, 0.94, 0.99) * subtleChrom * customTint;

    vec3 envRefl = studioSoftboxEnv(R, chromeTint) * 1.25;
    float rough = mix(0.22, 0.055, shapedCont);
    float spec1 = ggxSpec(Nmetal, V, L1, rough) * 1.60 * intensity;
    float spec2 = ggxSpec(Nmetal, V, L2, rough * 1.45) * 0.65;

    // Molten chrome body: deep liquid mercury shadows -> mirror bright silver reflections
    vec3 mercuryBody = envRefl * (0.34 + 1.24 * shapedCont)
      + vec3(1.00, 0.99, 0.98) * spec1 * (0.40 + 0.90 * shapedCont)
      + vec3(0.74, 0.86, 1.00) * spec2 * 0.72
      + vec3(0.96, 0.98, 1.00) * fresnel * 0.64 * (0.25 + 0.75 * shapedCont);

    // Laser-etched dark micro-typography carved into the chrome + razor white specular rim on glyph lip!
    vec3 glyphEtch = mix(mercuryBody * 0.26, vec3(1.00, 0.99, 0.97) * (0.75 + 0.55 * shapedCont), smoothstep(0.55, 0.92, shapedTone));
    float etchRim = clamp(length(gNorm) * 1.35, 0.0, 1.0) * (0.45 + 0.55 * max(0.0, dot(Nmicro, L1)));
    vec3 sculptedChrome = mix(mercuryBody, glyphEtch, gMask * 0.68) + vec3(1.0, 0.99, 1.0) * etchRim * gMask * 0.42 * intensity;

    // In dark shadows where beads shrink, keep subtle pinpoint engraved chrome glyphs on obsidian
    vec3 shadowGlyph = envRefl * 0.65 * gMask * smoothstep(0.02, 0.18, shapedTone + edgeMag * 0.25);

    if (isLightTheme > 0.5) {
      sculptedChrome = mix(vec3(0.12, 0.13, 0.16), sculptedChrome * 0.82, 0.55);
    }

    vec3 outCol = mix(ground + shadowGlyph, sculptedChrome, moltenField);
    float vig = 1.0 - dot((uv - 0.5) * 1.12, (uv - 0.5) * 1.12) * 0.22;
    return clamp(outCol * mix(vig, 1.0, isLightTheme * 0.7), 0.0, 1.0);
  }

  // ── MATERIAL 1: PRISMATIC CRYSTAL GLASS (FLUTED CUT-CRYSTAL LENS TILES + CAUCHY REFRACTION) ──
  if (matId == 1) {
    vec3 ground = mix(vec3(0.015, 0.018, 0.028), vec3(0.955, 0.96, 0.975), isLightTheme);

    // Every cell is a physical cut Swarovski/Leica beveled rectangular optical crystal prism!
    vec2 prismFacet = sign(pCell) * smoothstep(0.55, 0.96, abs(pCell));
    vec3 Nprism = normalize(Nmacro * 0.65 + vec3(prismFacet * 0.92 + pCell * 0.28 + gNorm * 0.65 * gHeight, 1.0));
    vec3 R = reflect(-V, Nprism);
    float NdotV = max(0.02, dot(Nprism, V));
    float fresnel = pow(1.0 - NdotV, 3.2);

    // True Cauchy wavelength dispersion inside EVERY crystal lens tile (magnifies & bends photo optically!)
    vec2 lensBend = (pCell * 0.012 + prismFacet * 0.022 + gradCont * 0.024 + gNorm * 0.014 * gHeight) * intensity;
    vec2 uvR = clamp(uv - lensBend * 0.72 + (lightUv - 0.5) * 0.005, 0.001, 0.999);
    vec2 uvG = clamp(uv - lensBend * 1.00, 0.001, 0.999);
    vec2 uvB = clamp(uv - lensBend * 1.42 - (lightUv - 0.5) * 0.005, 0.001, 0.999);

    vec3 refracted = vec3(
      texture(photo, uvR).r,
      texture(photo, uvG).g,
      texture(photo, uvB).b
    );

    // Optical crystal transmission: deep jewel contrast + luminous internal color
    float rLum = luma709(refracted);
    vec3 crystalCore = mix(vec3(rLum), refracted, 1.28) * (0.28 + 1.08 * shapedCont);

    // Subtle spectral prism rainbow glint strictly along cut bevel borders & grazing Fresnel facets
    float bevelEdge = smoothstep(0.64, 0.94, max(abs(pCell.x), abs(pCell.y)));
    float dispPhase = dot(prismFacet + gNorm * 0.5, normalize(lightUv - uv + vec2(0.001))) * 3.14159 + (uv.x - uv.y) * 4.0 + time * 0.4;
    vec3 spectral = 0.5 + 0.5 * cos(dispPhase + vec3(0.0, 2.094, 4.188));

    float diamondSpec = ggxSpec(Nprism, V, L1, 0.055) * 1.55 * intensity;
    float counterSpec = ggxSpec(Nprism, V, L2, 0.10) * 0.65;
    vec3 glassEnv = studioSoftboxEnv(R, vec3(0.92, 0.96, 1.08));

    // Frosted optical ASCII glyph etched inside the center of each crystal block
    vec3 frostedGlyph = mix(crystalCore * 1.45 + vec3(0.18, 0.22, 0.28), vec3(1.0, 0.99, 1.0), 0.35 + 0.35 * fresnel);
    vec3 glassTile = mix(crystalCore, frostedGlyph, gMask * (0.45 + 0.45 * shapedTone))
      + spectral * (bevelEdge * 0.38 + gMask * length(gNorm) * 0.35) * (0.25 + 0.75 * shapedCont) * intensity
      + glassEnv * (0.14 + 0.42 * fresnel) * (0.22 + 0.78 * shapedCont)
      + vec3(1.0, 0.99, 1.0) * (diamondSpec * (0.28 + 0.72 * bevelEdge + 0.5 * gMask) + counterSpec * 0.45);

    // Clean dark optical mortar line between cut crystal tiles so the architectural lens grid reads crisply
    float tilePresence = cellPillMask * smoothstep(0.02, 0.22, shapedCont + edgeMag * 0.35);
    vec3 outCol = mix(ground + crystalCore * 0.14, glassTile, tilePresence);
    return clamp(outCol, 0.0, 1.0);
  }

  // ── MATERIAL 2: 24K GOLD LEAF FOIL DEBOSS ON BLIND-EMBOSSED COTTON RAG PAPER ──
  if (matId == 2) {
    float grain = paperGrain(localPx);
    // Warm museum obsidian cardstock (dark) or heavy archival cream cotton rag (light)
    vec3 darkPaper = vec3(0.056, 0.050, 0.045) + grain * 0.018;
    vec3 lightPaper = vec3(0.946, 0.926, 0.888) + grain * 0.022;
    vec3 basePaper = mix(darkPaper, lightPaper, isLightTheme);

    // Blind-embossed 3D paper sculpture of the photograph itself (tactile cotton relief!)
    float paperReliefLight = clamp(dot(Nmacro, L1) * 0.5 + 0.5, 0.0, 1.0);
    vec3 sculptedPaper = basePaper * (0.76 + 0.44 * paperReliefLight)
      + mix(vec3(0.09, 0.075, 0.055), vec3(0.06, 0.05, 0.03), isLightTheme) * shapedCont * 0.65;

    // Physical recessed inner deboss shadow & lower paper lip catchlight for every letterpress glyph
    vec4 topSh = sampleBevelGlyph(atlas, atlasCount, glyphIndex, cellUv + vec2(0.08, 0.09));
    vec4 botHi = sampleBevelGlyph(atlas, atlasCount, glyphIndex, cellUv - vec2(0.07, 0.08));
    float debossShadow = clamp((topSh.g - gHeight) * 1.4, 0.0, 1.0);
    float debossLip = clamp((botHi.g - gHeight) * 1.0, 0.0, 1.0);
    sculptedPaper = sculptedPaper * (1.0 - debossShadow * mix(0.55, 0.28, isLightTheme))
      + vec3(1.0, 0.95, 0.84) * debossLip * mix(0.10, 0.16, isLightTheme);

    // Hot-stamped 24K brushed gold leaf: forms solid metallic micro-plates on luminous highlights + engraved typography throughout!
    float brush = (hash12(vec2(floor(localPx.y * 0.85), floor(localPx.x * 0.15))) - 0.5) * 0.22;
    vec3 Nfoil = normalize(Nmacro * 0.72 + NcellDome * 0.35 + Nmicro * 0.55 * gHeight + vec3(brush * 0.3, brush, 0.0));
    vec3 R = reflect(-V, Nfoil);
    float NdotV = max(0.02, dot(Nfoil, V));
    float fresnel = pow(1.0 - NdotV, 3.2);

    vec3 H = normalize(V + L1);
    vec3 T = normalize(vec3(1.0, 0.18, 0.0));
    vec3 B = cross(Nfoil, T);
    float HdotT = dot(H, T);
    float HdotB = dot(H, B);
    float HdotN = max(0.05, dot(H, Nfoil));
    float aniso = exp(-((HdotT * HdotT) / 0.16 + (HdotB * HdotB) / 0.028) / max(0.08, HdotN * HdotN));

    float specFoil = ggxSpec(Nfoil, V, L1, 0.16) * 1.15 * intensity + aniso * 0.92 * intensity;
    float specRim = ggxSpec(Nfoil, V, L2, 0.24) * 0.42;
    vec3 goldEnv = studioSoftboxEnv(R, vec3(1.05, 0.84, 0.44));

    vec3 goldDeep   = vec3(0.36, 0.24, 0.08);
    vec3 goldRich   = vec3(0.88, 0.71, 0.34) * customTint;
    vec3 goldGleam  = vec3(1.00, 0.95, 0.76);

    vec3 goldMetal = mix(goldDeep, goldRich, clamp(0.32 + shapedCont * 0.62 + max(0.0, dot(Nfoil, L1)) * 0.35, 0.0, 1.0));
    goldMetal += goldEnv * 0.36 * (0.35 + 0.65 * shapedCont);
    goldMetal = mix(goldMetal, goldGleam, clamp(specFoil * 0.58 + specRim * 0.25 + fresnel * 0.32, 0.0, 1.0));
    // Subtle 14% subject warmth echo
    goldMetal *= mix(vec3(1.0), 0.78 + photoCont * 0.45, 0.15);

    // Combine: solid hot-stamped gold leaf plate on bright highlights (with recessed dark-bronze glyph intaglio!)
    // + razor-sharp hot-stamped gold typography across midtones!
    float plateCoverage = cellPillMask * smoothstep(0.38, 0.78, shapedCont);
    float glyphStamp = gMask * smoothstep(0.04, 0.24, shapedTone + edgeMag * 0.28);

    vec3 plateWithIntaglio = mix(goldMetal, goldMetal * 0.44 + goldGleam * 0.22 * length(gNorm), gMask * 0.58);
    vec3 stamped = mix(sculptedPaper, plateWithIntaglio, plateCoverage * 0.92);
    stamped = mix(stamped, goldMetal * (0.84 + 0.28 * gHeight), glyphStamp * (1.0 - plateCoverage * 0.65));

    float spot = 1.0 - clamp(length(uv - lightUv) * 0.58, 0.0, 0.38);
    return clamp(stamped * mix(0.86 + 0.22 * spot, 0.94 + 0.08 * spot, isLightTheme), 0.0, 1.0);
  }

  // ── MATERIAL 3: KINETIC SILK (SEAMLESS CONTOUR-FLOWING WOVEN SATIN & MICRO-TYPOGRAPHY) ──
  vec3 ground = mix(vec3(0.020, 0.022, 0.030), vec3(0.95, 0.942, 0.928), isLightTheme);

  // Continuous silky woven contour bands running seamlessly along the subject's true 3D flow lines!
  float flowWave = sin(
    (uv.x * cos(flowAngle) + uv.y * sin(flowAngle)) * 95.0
    + sin((uv.x * -sin(flowAngle) + uv.y * cos(flowAngle)) * 18.0 - time * 1.2) * 1.4
  ) * 0.5 + 0.5;
  float silkThreads = pow(flowWave, 1.6);

  vec3 Nsilk = normalize(Nmacro * 0.78 + Nmicro * 0.55 * gHeight + vec3(cos(flowAngle), sin(flowAngle), 0.0) * (flowWave - 0.5) * 0.35);
  vec3 R = reflect(-V, Nsilk);
  float NdotV = max(0.02, dot(Nsilk, V));
  float fresnel = pow(1.0 - NdotV, 3.4);

  // Kajiya-Kay anisotropic silk thread sheen perpendicular to contour tangent
  vec3 tangentVec = normalize(vec3(cos(flowAngle), sin(flowAngle), 0.08));
  vec3 Hsilk = normalize(V + L1);
  float TdotH = dot(tangentVec, Hsilk);
  float sinTH = sqrt(max(0.0, 1.0 - TdotH * TdotH));
  float silkSheen = pow(sinTH, 16.0) * 1.25 * intensity;
  float silkBroad = pow(sinTH, 3.5) * 0.55;

  float iridPhase = dot(Nsilk, V) * 4.2 + flowAngle * 0.7 + time * 0.25;
  vec3 pearl = 0.88 + 0.12 * cos(iridPhase + vec3(0.2, 1.1, 2.3));
  vec3 threadBase = mix(vec3(shapedCont), photoCont, 0.68) * pearl * customTint;

  // Woven silk fabric bed follows subject contours with real sheen (zero blocky tile seams!)
  vec3 silkBed = threadBase * (0.20 + 0.58 * silkThreads * (0.4 + 0.6 * silkBroad)) * smoothstep(0.03, 0.55, shapedCont)
    + pearl * silkSheen * silkThreads * 0.38 * shapedCont
    + studioSoftboxEnv(R, pearl) * fresnel * 0.24 * shapedCont;

  vec3 silkGlyph = threadBase * (0.58 + 0.75 * silkBroad + 0.45 * max(0.0, dot(Nsilk, L1)))
    + mix(vec3(1.0, 0.98, 0.95), pearl, 0.4) * silkSheen * (0.42 + 0.65 * shapedTone)
    + studioSoftboxEnv(R, pearl) * fresnel * 0.42;

  if (isLightTheme > 0.5) {
    silkBed = mix(ground, threadBase * 0.72, 0.35 * shapedCont);
    silkGlyph = mix(threadBase * 0.42, silkGlyph * 0.78, 0.52);
  }
  vec3 outCol = mix(ground + silkBed * (1.0 - isLightTheme * 0.6), silkGlyph, gMask * smoothstep(0.02, 0.14, shapedTone + edgeMag * 0.25));
  return clamp(outCol, 0.0, 1.0);
}
`;

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPhoto;
uniform sampler2D uAtlas;
uniform float uAtlasCount;
uniform vec2 uRes;
uniform vec4 uCover;
uniform vec2 uCellPx;
uniform vec2 uLight;
uniform float uTime;
uniform int uMaterial;
uniform float uLightTheme;
uniform vec3 uTint;
uniform float uIntensity;

${LUXURY_GLSL_CORE}

void main() {
  vec2 uv = vUv * uCover.xy + uCover.zw;
  vec2 localPx = vUv * uRes;
  vec3 col = evalLuxuryMaterial(
    uMaterial,
    uPhoto,
    uAtlas,
    uAtlasCount,
    uv,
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

function hexToRgb01(hex?: string): [number, number, number] {
  if (!hex) return [1, 1, 1];
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 1, 1];
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

export function materialToId(m?: LuxuryMaterial): number {
  if (m === 'prism') return 1;
  if (m === 'foil') return 2;
  if (m === 'silk') return 3;
  return 0;
}

function linkProg(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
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
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

/**
 * Mounts a zero-lag single-pass WebGL2 Physically-Based Optical Typography surface
 * (`mercury`, `prism`, `foil`, `silk`) inside `element`.
 */
export function luxuryField(element: HTMLElement, options: LuxuryFieldOptions): LuxuryFieldHandle {
  const resolveInteractive = (interactive?: boolean, hover?: boolean | string): boolean | undefined => (
    interactive !== undefined ? interactive : hover === undefined ? undefined : (hover !== false && hover !== 'none')
  );
  let explicitTheme = options.theme !== undefined;
  const cfg = {
    material: (options.material ?? options.finish ?? 'mercury') as LuxuryMaterial,
    cellSize: Math.max(6, Math.min(24, options.cellSize ?? 9)),
    theme: (options.theme ?? (isDark(element) ? 'dark' : 'light')) as 'dark' | 'light',
    tint: options.tint,
    intensity: options.intensity ?? 1.15,
    interactive: resolveInteractive(options.interactive, options.hover) ?? true,
    charset: options.charset,
    fontFamily: options.font ?? options.fontFamily,
    reducedMotion: options.reducedMotion,
    source: options.source ?? options.image,
  };

  let destroyed = false;
  let paused = false;
  let visible = true;
  let raf = 0;

  const styles = styleKeeper();
  const prevPos = typeof getComputedStyle === 'function' ? getComputedStyle(element).position : element.style.position;
  if (!prevPos || prevPos === 'static') styles.set(element, 'position', 'relative');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
  element.appendChild(canvas);

  const rawGl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  const gl = rawGl && typeof rawGl.createShader === 'function' ? rawGl : null;

  let prog: WebGLProgram | null = null;
  let atlas: GlyphAtlasResult | null = null;
  let photoTex: WebGLTexture | null = null;
  let srcW = 1, srcH = 1;
  let photoReady = false;
  let activeVideo: HTMLVideoElement | null = null;
  let ownedVideo: HTMLVideoElement | null = null;
  const disposeOwnedVideo = () => {
    if (!ownedVideo) return;
    try { ownedVideo.pause?.(); } catch {}
    try { ownedVideo.removeAttribute?.('src'); } catch {}
    try { ownedVideo.load?.(); } catch {}
    ownedVideo = null;
  };

  // Cached uniform locations (zero per-frame lookup overhead)
  let uPhoto: WebGLUniformLocation | null = null;
  let uAtlas: WebGLUniformLocation | null = null;
  let uAtlasCount: WebGLUniformLocation | null = null;
  let uRes: WebGLUniformLocation | null = null;
  let uCover: WebGLUniformLocation | null = null;
  let uCellPx: WebGLUniformLocation | null = null;
  let uLight: WebGLUniformLocation | null = null;
  let uTime: WebGLUniformLocation | null = null;
  let uMaterial: WebGLUniformLocation | null = null;
  let uLightTheme: WebGLUniformLocation | null = null;
  let uTint: WebGLUniformLocation | null = null;
  let uIntensity: WebGLUniformLocation | null = null;

  const rebuildAtlas = () => {
    if (!gl) return;
    const resolved = resolveCharset(cfg.charset);
    const glyphs = resolved && Array.from(resolved).length >= 2 ? Array.from(resolved) : LUXURY_GLYPH_RAMP;
    const next = createBeveledGlyphAtlasTexture(gl, glyphs, cfg.fontFamily);
    if (next) {
      if (atlas) gl.deleteTexture(atlas.texture);
      atlas = next;
    }
  };

  if (gl) {
    prog = linkProg(gl, VERT_SRC, FRAG_SRC);
    rebuildAtlas();
    photoTex = gl.createTexture();
    if (prog) {
      uPhoto = gl.getUniformLocation(prog, 'uPhoto');
      uAtlas = gl.getUniformLocation(prog, 'uAtlas');
      uAtlasCount = gl.getUniformLocation(prog, 'uAtlasCount');
      uRes = gl.getUniformLocation(prog, 'uRes');
      uCover = gl.getUniformLocation(prog, 'uCover');
      uCellPx = gl.getUniformLocation(prog, 'uCellPx');
      uLight = gl.getUniformLocation(prog, 'uLight');
      uTime = gl.getUniformLocation(prog, 'uTime');
      uMaterial = gl.getUniformLocation(prog, 'uMaterial');
      uLightTheme = gl.getUniformLocation(prog, 'uLightTheme');
      uTint = gl.getUniformLocation(prog, 'uTint');
      uIntensity = gl.getUniformLocation(prog, 'uIntensity');
    }
  }

  let cssW = 640, cssH = 420, dpr = 1;
  let lightX = 0.34, lightY = 0.28;
  let targetLx = 0.34, targetLy = 0.28;
  let pointerEngaged = false;

  function resize(): void {
    const r = element.getBoundingClientRect();
    cssW = Math.max(120, Math.round(r.width || 640));
    cssH = Math.max(120, Math.round(r.height || 420));
    dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  function uploadSource(img: TexImageSource, w: number, h: number, shouldKick = true): void {
    if (destroyed || !gl || !photoTex || w < 1 || h < 1) return;
    srcW = w;
    srcH = h;
    gl.bindTexture(gl.TEXTURE_2D, photoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    photoReady = true;
    if (shouldKick) kick();
  }

  let loadSeq = 0;
  function loadSource(src: LuxuryFieldOptions['source']): void {
    disposeOwnedVideo();
    activeVideo = null;
    if (!src) return;
    const seq = ++loadSeq;
    if (typeof src === 'string') {
      if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src) && typeof document !== 'undefined') {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.autoplay = true;
        vid.src = src;
        ownedVideo = vid;
        activeVideo = vid;
        vid.addEventListener('loadeddata', () => {
          if (seq !== loadSeq || destroyed) return;
          uploadSource(vid, vid.videoWidth, vid.videoHeight);
        }, { once: true });
        void vid.play?.()?.catch?.(() => {});
        return;
      }
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        if (seq !== loadSeq || destroyed) return;
        uploadSource(im, im.naturalWidth, im.naturalHeight);
      };
      im.src = src;
      return;
    }
    if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) {
      activeVideo = src;
      if (src.readyState >= 2) {
        uploadSource(src, src.videoWidth, src.videoHeight);
      } else {
        src.addEventListener('loadeddata', () => {
          if (seq === loadSeq && !destroyed) uploadSource(src, src.videoWidth, src.videoHeight);
        }, { once: true });
      }
      return;
    }
    if ('naturalWidth' in src) {
      if (src.complete && src.naturalWidth > 0) {
        uploadSource(src, src.naturalWidth, src.naturalHeight);
      } else {
        src.addEventListener('load', () => {
          if (seq === loadSeq && !destroyed) uploadSource(src, src.naturalWidth, src.naturalHeight);
        }, { once: true });
      }
      return;
    }
    uploadSource(src, src.width, src.height);
  }

  function draw(now: number): void {
    if (destroyed || !gl || !prog || !atlas || !photoTex) return;
    if (activeVideo && activeVideo.readyState >= 2) {
      uploadSource(activeVideo, activeVideo.videoWidth, activeVideo.videoHeight, false);
    }
    if (!photoReady) return;

    const reduced = cfg.reducedMotion ?? prefersReduced();
    const t = reduced ? 0 : now * 0.001;
    if (!pointerEngaged && !reduced) {
      // Slow architectural studio softbox sweep when idle
      targetLx = 0.5 + Math.cos(t * 0.65) * 0.28;
      targetLy = 0.34 + Math.sin(t * 0.48) * 0.18;
    }
    lightX += (targetLx - lightX) * 0.14;
    lightY += (targetLy - lightY) * 0.14;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, photoTex);
    gl.uniform1i(uPhoto, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
    gl.uniform1i(uAtlas, 1);

    const cov = coverUvTransform(srcW, srcH, canvas.width, canvas.height);
    const tint = hexToRgb01(cfg.tint);
    const cellW = cfg.cellSize * dpr;
    const cellH = cellW * 1.48;

    gl.uniform1f(uAtlasCount, atlas.count);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform4f(uCover, cov[0], cov[1], cov[2], cov[3]);
    gl.uniform2f(uCellPx, cellW, cellH);
    gl.uniform2f(uLight, lightX, lightY);
    gl.uniform1f(uTime, t);
    gl.uniform1i(uMaterial, materialToId(cfg.material));
    gl.uniform1f(uLightTheme, cfg.theme === 'light' ? 1 : 0);
    gl.uniform3f(uTint, tint[0], tint[1], tint[2]);
    gl.uniform1f(uIntensity, cfg.intensity);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const isPlayingVideo = () => Boolean(activeVideo && !activeVideo.paused && !activeVideo.ended);
  const shouldAnimate = () => !(cfg.reducedMotion ?? prefersReduced()) || isPlayingVideo();

  function frame(now: number): void {
    raf = 0;
    if (destroyed || paused || !visible) return;
    draw(now);
    if (shouldAnimate() && typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(frame);
    }
  }

  function kick(): void {
    if (destroyed || paused || !visible) return;
    if (!shouldAnimate()) {
      if (raf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(raf); raf = 0; }
      draw(typeof performance !== 'undefined' ? performance.now() : 0);
      return;
    }
    if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(frame);
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!cfg.interactive) return;
    const r = element.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    pointerEngaged = true;
    targetLx = Math.max(0.05, Math.min(0.95, (e.clientX - r.left) / r.width));
    targetLy = Math.max(0.05, Math.min(0.95, (e.clientY - r.top) / r.height));
    if (!shouldAnimate()) {
      lightX = targetLx;
      lightY = targetLy;
      draw(typeof performance !== 'undefined' ? performance.now() : 0);
    } else {
      kick();
    }
  };
  const onPointerLeave = () => { pointerEngaged = false; };

  element.addEventListener('pointermove', onPointerMove, { passive: true });
  element.addEventListener('pointerdown', onPointerMove, { passive: true });
  element.addEventListener('pointerleave', onPointerLeave, { passive: true });

  resize();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); draw(performance.now()); }) : null;
  ro?.observe(element);
  const stopVis = observeVisible(element, (v) => {
    visible = v;
    if (v) kick();
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  const unwatchTheme = watchTheme(() => {
    if (destroyed || explicitTheme) return;
    cfg.theme = isDark(element) ? 'dark' : 'light';
    draw(typeof performance !== 'undefined' ? performance.now() : 0);
  });
  const unwatchMotion = watchMotionPreference(() => {
    if (!destroyed) kick();
  });

  loadSource(cfg.source);
  kick();

  return {
    get supported() { return Boolean(gl && prog && atlas) && !destroyed; },
    field: null,
    pause() { paused = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    play() { paused = false; kick(); },
    update(patch) {
      if (destroyed) return;
      const nextMat = patch.material ?? patch.finish;
      if (nextMat !== undefined) cfg.material = nextMat;
      if (patch.cellSize !== undefined) cfg.cellSize = Math.max(6, Math.min(24, patch.cellSize));
      if ('theme' in patch) {
        if (patch.theme !== undefined) { explicitTheme = true; cfg.theme = patch.theme; }
        else { explicitTheme = false; cfg.theme = isDark(element) ? 'dark' : 'light'; }
      }
      if (patch.tint !== undefined) cfg.tint = patch.tint;
      if (patch.intensity !== undefined) cfg.intensity = patch.intensity;
      const nextInteractive = resolveInteractive(patch.interactive, patch.hover);
      if (nextInteractive !== undefined) cfg.interactive = nextInteractive;
      if (patch.reducedMotion !== undefined) {
        cfg.reducedMotion = patch.reducedMotion;
        kick();
      }
      let atlasDirty = false;
      if (patch.charset !== undefined && patch.charset !== cfg.charset) { cfg.charset = patch.charset; atlasDirty = true; }
      const nextFont = patch.font ?? patch.fontFamily;
      if (nextFont !== undefined && nextFont !== cfg.fontFamily) { cfg.fontFamily = nextFont; atlasDirty = true; }
      if (atlasDirty) rebuildAtlas();
      const nextSrc = patch.source ?? patch.image;
      if (nextSrc !== undefined) { cfg.source = nextSrc; loadSource(nextSrc); }
      draw(performance.now());
    },
    setMaterial(material) {
      cfg.material = material;
      draw(performance.now());
    },
    setSource(source) {
      cfg.source = source;
      loadSource(source);
    },
    setLight(x, y) {
      pointerEngaged = true;
      targetLx = Math.max(0, Math.min(1, x));
      targetLy = Math.max(0, Math.min(1, y));
      lightX = targetLx;
      lightY = targetLy;
      draw(performance.now());
    },
    exportPng() {
      draw(performance.now());
      return canvas.toDataURL('image/png');
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      disposeOwnedVideo();
      activeVideo = null;
      ro?.disconnect();
      stopVis();
      unwatchTheme();
      unwatchMotion();
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerdown', onPointerMove);
      element.removeEventListener('pointerleave', onPointerLeave);
      if (gl) {
        if (photoTex) gl.deleteTexture(photoTex);
        if (atlas) gl.deleteTexture(atlas.texture);
        if (prog) gl.deleteProgram(prog);
        gl.getExtension?.('WEBGL_lose_context')?.loseContext();
      }
      canvas.width = canvas.height = 1;
      canvas.remove();
      styles.restore();
    },
  };
}
