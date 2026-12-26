import { encodeStudioFrames } from "./encode";
import { DEFAULT_STUDIO_SETTINGS, normalizeStudioSettings, studioDimensions, studioGrid, type StudioInput, type StudioSettings } from "./model";
import { createStudioRenderer, drawStudioScene, studioSourceSize, type StudioSource } from "./renderer";
import { CHARACTER_SETS, resolveCharset } from "./characters";
import { toAsciiGrid, type AsciiGrid, type AsciiPixels } from "../headless/grid";
import { toBlockGrid } from "../headless/blocks";
import { gridToAnsi, gridToHtml, gridToSvg, gridToText, type AnsiOptions, type MarkupOptions } from "../headless/format";
export type StudioExportFormat = "png" | "jpeg" | "mp4" | "webm" | "gif";
export interface StudioExportOptions {
  format: StudioExportFormat;
  width: number;
  height: number;
  duration?: number;
  /** Timeline position for a still image. Animations start at zero. */
  time?: number;
  /** For still exports, use the mounted preview's motionTime after speed edits. */
  motionTime?: number;
  fps?: number;
  quality?: number;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  maxCells?: number;
  /** Preview canvas width, for identical cell density when upscaling. */
  referenceWidth?: number;
}
export interface StudioExportSource {
  frame(
    time: number,
    signal?: AbortSignal,
  ): StudioSource | Promise<StudioSource>;
}
/** A separate renderer preserves preview state. Video sources must also be independent. */
export async function exportStudio(source:StudioExportSource,settings:StudioSettings,options:StudioExportOptions):Promise<Blob> {
  let renderer:ReturnType<typeof createStudioRenderer>|undefined;
  const snapshot=normalizeStudioSettings(settings),animated=options.format!=="png"&&options.format!=="jpeg";
  try {
    return await encodeStudioFrames(async(canvas,time,width,height,signal,motionTime)=>{
      renderer??=createStudioRenderer(canvas,snapshot,{maxDimension:4096,maxCells:options.maxCells??12000,
        pixelRatio:width/(options.referenceWidth??Math.min(width,960))});
      if(animated)renderer.invalidate();
      renderer.render(await source.frame(time,signal),time,width,height,motionTime);
    },options);
  } finally {renderer?.destroy();}
}

export interface StudioGridExportOptions {
  /** Target output width in px (used to derive columns when `columns`/`cols` is omitted). */
  width?: number;
  /** Target output height in px (used to derive rows when `rows` is omitted). */
  height?: number;
  /** Characters across. Alias: `cols`. */
  columns?: number;
  /** Alias for `columns`. */
  cols?: number;
  /** Characters down. */
  rows?: number;
  /** Preserve per-cell source RGB colors. Default: true when `settings.colorMode === 'source'`. */
  color?: boolean;
  /** Ground tone override (`'dark'` or `'light'`). Default inferred from `settings.backdrop.color`. */
  background?: "dark" | "light";
  /** Matching mode for `toAsciiGrid` (`'shape'` or `'tone'`). Default `'shape'`. */
  mode?: "shape" | "tone";
}

const STYLE_RAMP_KEYS: Record<string, keyof typeof CHARACTER_SETS> = {
  blocks: "blocks",
  braille: "braille",
  lines: "lines",
  cross: "cross",
  diagonal: "diagonal",
  diamond: "diamond",
  mixed: "mixed",
};

function isAsciiPixels(value: unknown): value is AsciiPixels {
  return !!value && typeof value === "object" && "data" in value && "width" in value && "height" in value;
}

function backdropIsLight(hex: string): boolean {
  const s = hex.replace("#", "");
  if (s.length !== 6) return false;
  const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 140;
}

function sourceToPixels(source: StudioSource | AsciiPixels, snapshot: StudioSettings, options: StudioGridExportOptions): AsciiPixels {
  if (isAsciiPixels(source)) return source;
  if (typeof document === "undefined") {
    throw new Error("Studio text/SVG/HTML/ANSI export from a DOM media source requires a browser document, or pass raw AsciiPixels `{ data, width, height }`.");
  }
  const [sw, sh] = studioSourceSize(source);
  const [dw, dh] = studioDimensions(options.width ?? sw, options.height ?? sh, snapshot);
  const w = Math.max(2, Math.min(1920, Math.round(dw)));
  const h = Math.max(2, Math.min(1920, Math.round(dh)));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  drawStudioScene(ctx, source, w, h, snapshot.crop);
  const data = ctx.getImageData(0, 0, w, h).data;
  return { data, width: w, height: h, channels: 4 };
}

function studioGridForExport(
  source: StudioSource | AsciiPixels,
  settings: StudioInput | StudioSettings = {},
  options: StudioGridExportOptions = {},
): { grid: AsciiGrid; snapshot: StudioSettings } {
  const snapshot = normalizeStudioSettings(settings);
  const pixels = sourceToPixels(source, snapshot, options);
  const bg: "dark" | "light" = options.background ?? (backdropIsLight(snapshot.backdrop.color) ? "light" : "dark");
  const wantColor = options.color ?? snapshot.colorMode === "source";
  const layout = studioGrid(options.width ?? pixels.width, options.height ?? pixels.height, snapshot);
  const columns = options.columns ?? options.cols ?? Math.min(200, Math.max(8, layout.columns));
  const useDefaultRamp = snapshot.style in STYLE_RAMP_KEYS && snapshot.charset === DEFAULT_STUDIO_SETTINGS.charset;

  if (snapshot.style === "braille" && useDefaultRamp) {
    const grid = toBlockGrid(pixels, {
      columns,
      rows: options.rows,
      mode: "braille",
      color: wantColor,
      background: bg,
      levels: snapshot.color.levels ?? "auto",
    });
    return { grid, snapshot };
  }

  const charset = useDefaultRamp
    ? CHARACTER_SETS[STYLE_RAMP_KEYS[snapshot.style]].chars
    : (resolveCharset(snapshot.charset) ?? snapshot.charset);

  const grid = toAsciiGrid(pixels, {
    columns,
    rows: options.rows,
    charset,
    mode: options.mode ?? "shape",
    color: wantColor,
    background: bg,
    levels: snapshot.color.levels ?? "auto",
    contrast: snapshot.color.contrast,
    brightness: snapshot.color.brightness,
    gamma: snapshot.color.gamma ?? 1,
  });
  return { grid, snapshot };
}

export type StudioAnsiExportOptions = Omit<StudioGridExportOptions, "color"> & {
  /** ANSI color mode (`'truecolor'`, `'256'`, `true` for truecolor, or `false` for monochrome). */
  color?: boolean | AnsiOptions["color"];
};

export type StudioMarkupExportOptions = Omit<StudioGridExportOptions, "background"> & MarkupOptions & {
  /** Tone ground (`'dark'` or `'light'`) when distinct from CSS `background` fill. */
  ground?: "dark" | "light";
};

/** Export a Studio composition (browser media or raw `AsciiPixels`) as plain text. */
export function exportStudioText(
  source: StudioSource | AsciiPixels,
  settings?: StudioInput | StudioSettings,
  options?: StudioGridExportOptions,
): string {
  return gridToText(studioGridForExport(source, settings, options).grid);
}

/** Export a Studio composition (browser media or raw `AsciiPixels`) as ANSI terminal escape text. */
export function exportStudioAnsi(
  source: StudioSource | AsciiPixels,
  settings?: StudioInput | StudioSettings,
  options?: StudioAnsiExportOptions,
): string {
  const wantColor = options?.color === false ? false : options?.color !== undefined ? true : undefined;
  const { grid } = studioGridForExport(source, settings, { ...options, color: wantColor });
  const ansiMode: AnsiOptions["color"] =
    options?.color === false ? false
    : options?.color === "256" ? "256"
    : options?.color === "truecolor" || options?.color === true ? "truecolor"
    : undefined;
  return gridToAnsi(grid, { color: ansiMode });
}

/** Export a Studio composition (browser media or raw `AsciiPixels`) as standalone vector SVG. */
export function exportStudioSvg(
  source: StudioSource | AsciiPixels,
  settings?: StudioInput | StudioSettings,
  options?: StudioMarkupExportOptions,
): string {
  const gridBg = options?.ground ?? (options?.background === "dark" || options?.background === "light" ? options.background : undefined);
  const { grid, snapshot } = studioGridForExport(source, settings, { ...options, background: gridBg });
  const bgFill = options?.background && options.background !== "dark" && options.background !== "light"
    ? options.background
    : (snapshot.backdrop.mode === "transparent" ? undefined : snapshot.backdrop.color);
  return gridToSvg(grid, {
    ...options,
    fontFamily: options?.fontFamily ?? snapshot.font,
    ink: options?.ink ?? snapshot.ink,
    background: bgFill,
  });
}

/** Export a Studio composition (browser media or raw `AsciiPixels`) as a styled HTML `<pre>` snippet. */
export function exportStudioHtml(
  source: StudioSource | AsciiPixels,
  settings?: StudioInput | StudioSettings,
  options?: StudioMarkupExportOptions,
): string {
  const gridBg = options?.ground ?? (options?.background === "dark" || options?.background === "light" ? options.background : undefined);
  const { grid, snapshot } = studioGridForExport(source, settings, { ...options, background: gridBg });
  const bgFill = options?.background && options.background !== "dark" && options.background !== "light"
    ? options.background
    : (snapshot.backdrop.mode === "transparent" ? undefined : snapshot.backdrop.color);
  return gridToHtml(grid, {
    ...options,
    fontFamily: options?.fontFamily ?? snapshot.font,
    ink: options?.ink ?? snapshot.ink,
    background: bgFill,
  });
}
