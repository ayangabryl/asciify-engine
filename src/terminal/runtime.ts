/**
 * Flicker-free, accessible terminal animation runtime.
 *
 * Uses DEC Mode 2026 synchronized output and line-level diffing so frames never tear or flash,
 * and falls back cleanly to a single still frame (or accessible summary) in non-TTY pipes,
 * CI environments, dumb terminals, and reduced-motion setups.
 */

export interface TerminalWritable {
  write(chunk: string): boolean | void;
  isTTY?: boolean;
  columns?: number;
  rows?: number;
}

export interface TerminalEnv {
  NO_COLOR?: string;
  FORCE_COLOR?: string;
  TERM?: string;
  CI?: string;
  REDUCE_MOTION?: string;
  PREFERS_REDUCED_MOTION?: string;
  [key: string]: string | undefined;
}

export interface TerminalFrameContext {
  /** Zero-based frame index. */
  frame: number;
  /** Elapsed playback time in milliseconds. */
  elapsedMs: number;
  /** Current terminal width in columns. */
  columns: number;
  /** Current terminal height in rows. */
  rows: number;
}

export type TerminalFrameSource =
  | readonly string[]
  | ((ctx: TerminalFrameContext) => string | readonly string[] | null | undefined);

export interface TerminalAnimationOptions {
  /** Static array of frames, or a generator returning the next frame string / lines (return null to end). */
  frames: TerminalFrameSource;
  /** Target frames per second. Default: 12. */
  fps?: number;
  /** Number of loops, or true to loop indefinitely. Default: true for generators, false for finite arrays. */
  loop?: boolean | number;
  /** Target stream. Default: process.stdout when available. */
  stream?: TerminalWritable;
  /** Environment variables for TTY / reduced-motion detection. Default: process.env when available. */
  env?: TerminalEnv;
  /** Render in the alternate screen buffer instead of inline in scrollback. Default: false (inline). */
  fullscreen?: boolean;
  /** Override reduced-motion detection (true forces a single still frame). */
  reducedMotion?: boolean;
  /** Plain-text accessible fallback printed when reduced-motion or non-TTY mode is active. */
  accessibleText?: string;
  /** Strip ANSI escape sequences when NO_COLOR or dumb terminal is active. Default: true. */
  stripAnsiWhenPlain?: boolean;
  /** Keep the final rendered frame on screen when stopping in inline mode. Default: true. */
  keepFinalFrame?: boolean;
}

export interface TerminalAnimationHandle {
  /** Start playback (safe to call once; resolves when animation finishes or stops). */
  start(): Promise<void>;
  /** Render one specific frame synchronously. */
  step(frameIndex?: number): void;
  /** Pause frame advancement without closing the terminal state. */
  pause(): void;
  /** Resume frame advancement. */
  resume(): void;
  /** Stop playback, restore cursor / screen state, and resolve `done`. */
  stop(): void;
  /** Whether playback is currently paused. */
  readonly paused: boolean;
  /** Whether the animation has stopped. */
  readonly stopped: boolean;
  /** Resolves when the animation finishes or is stopped. */
  readonly done: Promise<void>;
}

const ANSI_ESCAPE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g;

/** Strip ANSI CSI/OSC escape sequences to plain readable text. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE, '');
}

/** Determine whether the target environment prefers a single still frame over live terminal animation. */
export function prefersReducedTerminalMotion(
  stream?: Pick<TerminalWritable, 'isTTY'>,
  env?: TerminalEnv,
): boolean {
  const e = env ?? (typeof process !== 'undefined' ? (process.env as TerminalEnv) : {});
  if (e.REDUCE_MOTION === '1' || e.REDUCE_MOTION === 'true') return true;
  if (e.PREFERS_REDUCED_MOTION === '1' || e.PREFERS_REDUCED_MOTION === 'reduce' || e.PREFERS_REDUCED_MOTION === 'true') return true;
  if (e.TERM === 'dumb') return true;
  if (e.CI && e.CI !== '0' && e.CI !== 'false') return true;
  if (stream && !stream.isTTY) return true;
  return false;
}

/** Whether ANSI color/style codes should be stripped for this environment. */
export function prefersPlainTerminalText(
  stream?: Pick<TerminalWritable, 'isTTY'>,
  env?: TerminalEnv,
): boolean {
  const e = env ?? (typeof process !== 'undefined' ? (process.env as TerminalEnv) : {});
  if ('NO_COLOR' in e && e.NO_COLOR !== '') return true;
  if (e.TERM === 'dumb') return true;
  if (e.FORCE_COLOR && e.FORCE_COLOR !== '0' && e.FORCE_COLOR !== 'false') return false;
  if (stream && !stream.isTTY) return true;
  return false;
}

/**
 * Compute a flicker-free DEC-2026 synchronized ANSI update from `previous` lines to `next` lines.
 * In inline mode, moves the cursor back up to row 0 and rewrites only the lines that changed.
 */
export function diffTerminalFrames(
  previous: readonly string[] | null,
  next: readonly string[],
  fullscreen = false,
): string {
  const out: string[] = ['\x1b[?2026h'];
  if (fullscreen) {
    out.push('\x1b[H');
    for (let i = 0; i < next.length; i++) {
      out.push(next[i], '\x1b[K');
      if (i < next.length - 1) out.push('\n');
    }
    out.push('\x1b[J\x1b[?2026l');
    return out.join('');
  }

  const prevCount = previous?.length ?? 0;
  if (prevCount > 0) {
    if (prevCount > 1) out.push(`\x1b[${prevCount - 1}A`);
    out.push('\r');
  }

  const total = Math.max(prevCount, next.length);
  for (let i = 0; i < total; i++) {
    const line = i < next.length ? next[i] : '';
    const changed = !previous || previous[i] !== line;
    if (changed) {
      out.push('\r', line, '\x1b[K');
    }
    if (i < total - 1) out.push('\n');
  }
  // If frame shrunk, move cursor back up to the bottom of the new frame so next diff aligns cleanly.
  if (prevCount > next.length && next.length > 0) {
    out.push(`\x1b[${prevCount - next.length}A`);
  }
  out.push('\x1b[?2026l');
  return out.join('');
}

function normalizeLines(frame: string | readonly string[]): string[] {
  if (typeof frame === 'string') return frame.replace(/\r\n/g, '\n').split('\n');
  return [...frame];
}

/**
 * Create a flicker-free, accessible terminal animation controller.
 */
export function createTerminalAnimation(options: TerminalAnimationOptions): TerminalAnimationHandle {
  const stream: TerminalWritable = options.stream ?? (typeof process !== 'undefined' ? process.stdout : { write: () => {} });
  const env: TerminalEnv = options.env ?? (typeof process !== 'undefined' ? (process.env as TerminalEnv) : {});
  const fps = Math.max(1, Math.min(120, options.fps ?? 12));
  const frameIntervalMs = 1000 / fps;
  const fullscreen = Boolean(options.fullscreen);
  const stripPlain = options.stripAnsiWhenPlain !== false && prefersPlainTerminalText(stream, env);
  const reduced = options.reducedMotion ?? prefersReducedTerminalMotion(stream, env);
  const keepFinal = options.keepFinalFrame !== false;

  const isArray = Array.isArray(options.frames);
  const defaultLoop = isArray ? false : true;
  const loopOpt = options.loop ?? defaultLoop;
  const maxLoops = loopOpt === true ? Infinity : loopOpt === false ? 1 : Math.max(1, Math.floor(loopOpt));

  let frameIndex = 0;
  let loopsDone = 0;
  let started = false;
  let isPaused = false;
  let isStopped = false;
  let enteredScreen = false;
  let prevLines: string[] | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let startTime = 0;
  let finish!: () => void;
  const done = new Promise<void>(resolve => { finish = resolve; });

  const resolveFrame = (index: number, elapsedMs: number): string[] | null => {
    const columns = stream.columns || 80;
    const rows = stream.rows || 24;
    if (isArray) {
      const list = options.frames as readonly string[];
      if (!list.length) return null;
      if (index >= list.length) return null;
      const lines = normalizeLines(list[index]);
      return stripPlain ? lines.map(stripAnsi) : lines;
    }
    const fn = options.frames as (ctx: TerminalFrameContext) => string | readonly string[] | null | undefined;
    const raw = fn({ frame: index, elapsedMs, columns, rows });
    if (raw == null) return null;
    const lines = normalizeLines(raw);
    return stripPlain ? lines.map(stripAnsi) : lines;
  };

  const cleanup = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (enteredScreen) {
      enteredScreen = false;
      if (fullscreen) {
        stream.write('\x1b[?25h\x1b[?1049l');
      } else {
        if (!keepFinal && prevLines && prevLines.length > 0) {
          stream.write(diffTerminalFrames(prevLines, [], false));
        } else if (prevLines && prevLines.length > 0) {
          stream.write('\n');
        }
        stream.write('\x1b[?25h');
      }
    }
  };

  const onSignal = () => handle.stop();

  const attachSignals = () => {
    if (typeof process === 'undefined' || !process.once) return;
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
  };
  const detachSignals = () => {
    if (typeof process === 'undefined' || !process.off) return;
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  };

  const drawFrame = (lines: string[]) => {
    if (!enteredScreen && !reduced) {
      enteredScreen = true;
      stream.write(fullscreen ? '\x1b[?1049h\x1b[?25l\x1b[2J' : '\x1b[?25l');
    }
    stream.write(diffTerminalFrames(prevLines, lines, fullscreen));
    prevLines = lines;
  };

  const tick = () => {
    if (isStopped || isPaused) return;
    const elapsedMs = Date.now() - startTime;
    let lines = resolveFrame(frameIndex, elapsedMs);
    if (!lines && isArray) {
      loopsDone += 1;
      if (loopsDone < maxLoops) {
        frameIndex = 0;
        lines = resolveFrame(0, elapsedMs);
      }
    }
    if (!lines) {
      handle.stop();
      return;
    }
    drawFrame(lines);
    frameIndex += 1;
    timer = setTimeout(tick, frameIntervalMs);
  };

  const handle: TerminalAnimationHandle = {
    get paused() { return isPaused; },
    get stopped() { return isStopped; },
    done,
    start() {
      if (started || isStopped) return done;
      started = true;
      startTime = Date.now();

      if (reduced) {
        if (options.accessibleText !== undefined) {
          const text = stripPlain ? stripAnsi(options.accessibleText) : options.accessibleText;
          stream.write(text.endsWith('\n') ? text : `${text}\n`);
        } else {
          const stillIndex = isArray ? Math.max(0, (options.frames as readonly string[]).length - 1) : 0;
          const lines = resolveFrame(stillIndex, 0);
          if (lines && lines.length) stream.write(`${lines.join('\n')}\n`);
        }
        isStopped = true;
        finish();
        return done;
      }

      attachSignals();
      tick();
      return done;
    },
    step(index?: number) {
      if (isStopped) return;
      const target = index ?? frameIndex;
      const lines = resolveFrame(target, startTime ? Date.now() - startTime : 0);
      if (!lines) return;
      drawFrame(lines);
      frameIndex = target + 1;
    },
    pause() {
      if (isStopped || isPaused) return;
      isPaused = true;
      if (timer) { clearTimeout(timer); timer = null; }
    },
    resume() {
      if (isStopped || !isPaused) return;
      isPaused = false;
      if (started && !reduced) tick();
    },
    stop() {
      if (isStopped) return;
      isStopped = true;
      detachSignals();
      cleanup();
      finish();
    },
  };

  return handle;
}
