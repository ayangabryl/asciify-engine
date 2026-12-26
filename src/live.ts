/**
 * `asciify-engine/live`: per-cell live-coding API for generative ASCII art
 * in browsers, Node, and workers (zero dependencies, zero side effects at import).
 */
export {
  LIVE_PRESETS,
  asciiGridToLiveFrame,
  evaluateCellFrame,
  liveFrameToAnsi,
  liveFrameToAsciiGrid,
  liveFrameToText,
  mountCellProgram,
  type CellContext,
  type CellCoord,
  type CellMain,
  type CellOutput,
  type CellPointer,
  type LiveFrame,
  type LivePreset,
  type LiveProgramHandle,
  type MountCellProgramOptions,
  type StyledCell,
} from './live/program';
