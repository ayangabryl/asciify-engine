/**
 * asciify-engine/headless: pixels in, characters out, with no DOM and no dependencies. For Node, Deno, Bun, workers and edge
 * runtimes (OG images, CLIs, emails, READMEs, server-rendered pages) as well as the browser. Importing it never touches the page.
 */
export { toAsciiGrid, glyphInk, ASCII_SYMBOLS } from './headless/grid';
export type { AsciiPixels, AsciiGridOptions, AsciiGrid, AsciiGlyphs } from './headless/grid';
export { measureGlyphs } from './headless/measure-glyphs';
export type { MeasureGlyphsOptions } from './headless/measure-glyphs';
export { GLYPH_FONT_PRESETS, getGlyphPreset } from './headless/glyph-presets';
export type { GlyphFontPresetName } from './headless/glyph-presets';
export { imageToAsciiGrid } from './headless/image';
export type { AsciiImageSource } from './headless/image';
export { createAsciiGpu, imageToAsciiGridGPU } from './headless/gpu-main';
export type { AsciiGpuOptions } from './headless/gpu-main';
export type { AsciiGpu } from './headless/gpu';
export { toBlockGrid } from './headless/blocks';
export type { BlockMode, BlockGridOptions } from './headless/blocks';
export { toUnicodeShapeGrid, getUnicodeShapePreset, UNICODE_SHAPE_PRESETS } from './headless/unicode-shapes';
export type { UnicodeShapePresetName, UnicodeShapePreset, UnicodeShapeGridOptions } from './headless/unicode-shapes';
export { gridToText, gridToAnsi, gridToSvg, gridsToAnimatedSvg, gridToHtml } from './headless/format';
export type { AnsiOptions, MarkupOptions, AnimatedSvgOptions } from './headless/format';
export {
  encodeProceduralField,
  unpackProceduralField,
  evaluateProceduralWeights,
  decodeProceduralFrame,
  createDemoProceduralField,
} from './headless/procedural-codec';
export type {
  ProceduralFieldPayload,
  EncodeProceduralOptions,
  DemoProceduralPreset,
  RawRgbaFrame,
  DecodedProceduralField,
} from './headless/procedural-codec';
export {
  createAsciiCanvas,
  canvasFromGrid,
  canvasFromText,
  deserializeAsciiCanvas,
  diffAsciiGrids,
  createAsciiTimeline,
  deserializeAsciiTimeline,
} from './headless/canvas';
export type {
  RgbColor,
  ColorInput,
  CanvasBlendMode,
  CanvasBorderStyle,
  CanvasCellStyle,
  CanvasCell,
  CanvasRect,
  CanvasLayerInfo,
  CanvasLayerOptions,
  AsciiCanvasOptions,
  DrawLineOptions,
  DrawRectOptions,
  DrawEllipseOptions,
  DrawTextOptions,
  BlitOptions,
  CanvasRegion,
  AsciiCellPatch,
  AsciiGridDiff,
  SerializedCanvasLayer,
  SerializedAsciiCanvas,
  AsciiTimelineFrame,
  SerializedAsciiTimeline,
  AsciiCanvas,
  AsciiTimeline,
} from './headless/canvas';
export {
  renderBackgroundFrame,
  renderBackgroundGif,
  renderBackgroundAnimatedSvg,
  BACKGROUND_FRAME_PRESETS,
  ditherPixels,
  STUDIO_PALETTES,
  DITHER_ALGORITHMS,
  rasterizeGrid,
  encodePng,
  encodeGif,
  textBanner,
  BANNER_FONTS,
  STUDIO_TEXT_FONTS,
  FIGLET_FONTS,
  resolveFigletFont,
} from './headless/frame-render';
export type {
  BackgroundFrameOptions,
  BackgroundFrameFormat,
  BackgroundFrameFinish,
  BackgroundGifOptions,
  BackgroundAnimatedSvgOptions,
  DitherAlgorithm,
  Raster,
  RasterSettings,
  TextBannerOptions,
  FigletFontEntry,
  StudioTextFont,
} from './headless/frame-render';
export { asciiGridToLiveFrame } from './live/program';
export { asciiGridToTerminalFrame } from './terminal/asciicast';
