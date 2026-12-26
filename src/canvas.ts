/**
 * asciify-engine/canvas: lightweight, zero-dependency, DOM-free ASCII art canvas, layer compositor,
 * drawing primitives, undo/redo history, incremental grid diffing, and animation timeline.
 *
 * Ideal for building ASCII art editors, terminal UIs, roguelikes, sprite tools, and creative coding libraries.
 */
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
