/**
 * `asciify-engine/terminal`: flicker-free, accessible terminal animation runtime
 * and asciinema v2 (.cast) → animated SVG / AsciiGrid converter.
 *
 * Works in Node and browsers (zero runtime dependencies, no side effects at import).
 */
export {
  createTerminalAnimation,
  diffTerminalFrames,
  prefersPlainTerminalText,
  prefersReducedTerminalMotion,
  stripAnsi,
  type TerminalAnimationHandle,
  type TerminalAnimationOptions,
  type TerminalEnv,
  type TerminalFrameContext,
  type TerminalFrameSource,
  type TerminalWritable,
} from './terminal/runtime';
export {
  TERMINAL_THEMES,
  ansi256ToHex,
  asciiGridToTerminalFrame,
  hexToRgbTuple,
  parseAsciicast,
  replayAsciicast,
  resolveTerminalTheme,
  terminalFrameToAsciiGrid,
  terminalFrameToText,
  textFramesToTerminalFrames,
  type Asciicast,
  type AsciicastEvent,
  type AsciicastHeader,
  type ReplayAsciicastOptions,
  type TerminalCell,
  type TerminalFrame,
  type TerminalTheme,
} from './terminal/asciicast';
export {
  asciicastToSvg,
  framesToAnimatedSvg,
  type AnimatedSvgOptions,
} from './terminal/svg';
