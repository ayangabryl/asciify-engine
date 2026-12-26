# Port of engine/src/terminal/{runtime,asciicast,svg}.ts
#
# Flicker-free DEC Mode 2026 synchronized terminal animation runtime, line-level diffing,
# ANSI stripping, reduced-motion / NO_COLOR detection, asciinema v2 (.cast) parser and
# zero-dependency VT100/ANSI screen emulator, 10 built-in terminal themes, and zero-JS
# CSS-animated SVG exporter.
import json
import math
import os
import re
import sys
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple, Union

from .._js import js_round
from ..diagram.width import grapheme_width, graphemes, text_width
from ..headless.dither import PALETTES
from ..headless.grid import AsciiGrid

_ANSI_ESCAPE_RE = re.compile(r'\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])')
_XML_ESCAPE_RE = re.compile(r'[&<>"\']')
_XML_ESCAPE_MAP = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}


def _escape_xml(value: str) -> str:
    return _XML_ESCAPE_RE.sub(lambda m: _XML_ESCAPE_MAP[m.group(0)], value)


def _fmt_num(value: float, digits: int = 2) -> str:
    rounded = round(float(value), digits)
    if rounded == 0:
        return '0'
    text = f'{rounded:.{digits}f}'
    if '.' in text:
        text = text.rstrip('0').rstrip('.')
    return text


def _rgb_to_hex(r: float, g: float, b: float) -> str:
    ri = max(0, min(255, js_round(r)))
    gi = max(0, min(255, js_round(g)))
    bi = max(0, min(255, js_round(b)))
    return f'#{ri:02x}{gi:02x}{bi:02x}'


def hex_to_rgb_tuple(hex_color: str) -> Tuple[int, int, int]:
    """Converts a `#rgb` or `#rrggbb` hex colour string into `(r, g, b)` ints."""
    clean = hex_color.strip().lstrip('#')
    if len(clean) == 3:
        clean = clean[0] * 2 + clean[1] * 2 + clean[2] * 2
    try:
        num = int(clean[:6], 16)
    except ValueError:
        return (255, 255, 255)
    return ((num >> 16) & 255, (num >> 8) & 255, num & 255)


def _stream_is_tty(stream: Any) -> Optional[bool]:
    if stream is None:
        return None
    if hasattr(stream, 'is_tty'):
        return bool(stream.is_tty)
    if hasattr(stream, 'isTTY'):
        return bool(stream.isTTY)
    isatty = getattr(stream, 'isatty', None)
    if callable(isatty):
        try:
            return bool(isatty())
        except Exception:
            return False
    return False


def _stream_size(stream: Any) -> Tuple[int, int]:
    cols = getattr(stream, 'columns', None)
    rows = getattr(stream, 'rows', None)
    if isinstance(cols, int) and cols > 0 and isinstance(rows, int) and rows > 0:
        return cols, rows
    try:
        sz = os.get_terminal_size(stream.fileno()) if hasattr(stream, 'fileno') else os.get_terminal_size()
        return sz.columns or 80, sz.lines or 24
    except Exception:
        return (int(cols) if isinstance(cols, int) and cols > 0 else 80,
                int(rows) if isinstance(rows, int) and rows > 0 else 24)


# ── Runtime helpers (engine/src/terminal/runtime.ts) ──

def strip_ansi(text: str) -> str:
    """Strips ANSI CSI/OSC escape sequences to plain readable text."""
    return _ANSI_ESCAPE_RE.sub('', text)


def prefers_reduced_terminal_motion(
    stream: Any = None,
    env: Optional[Mapping[str, Optional[str]]] = None,
) -> bool:
    """Determines whether the target environment prefers a single still frame over live terminal animation."""
    e = os.environ if env is None else env
    if e.get('REDUCE_MOTION') in ('1', 'true'):
        return True
    if e.get('PREFERS_REDUCED_MOTION') in ('1', 'reduce', 'true'):
        return True
    if e.get('TERM') == 'dumb':
        return True
    ci = e.get('CI')
    if ci and ci not in ('0', 'false'):
        return True
    tty = _stream_is_tty(stream)
    if tty is False:
        return True
    return False


def prefers_plain_terminal_text(
    stream: Any = None,
    env: Optional[Mapping[str, Optional[str]]] = None,
) -> bool:
    """Returns True when ANSI colour/style codes should be stripped for this environment."""
    e = os.environ if env is None else env
    if 'NO_COLOR' in e and e.get('NO_COLOR') not in (None, ''):
        return True
    if e.get('TERM') == 'dumb':
        return True
    fc = e.get('FORCE_COLOR')
    if fc and fc not in ('0', 'false'):
        return False
    tty = _stream_is_tty(stream)
    if tty is False:
        return True
    return False


def _normalize_lines(frame: Union[str, Sequence[str]]) -> List[str]:
    if isinstance(frame, str):
        return frame.replace('\r\n', '\n').split('\n')
    return [str(line) for line in frame]


def diff_terminal_frames(
    previous: Optional[Union[str, Sequence[str]]],
    next_lines: Union[str, Sequence[str]],
    fullscreen: bool = False,
) -> str:
    """Computes a flicker-free DEC Mode 2026 synchronized ANSI update from `previous` lines to `next_lines`.
    In inline mode, moves the cursor back up to row 0 and rewrites only lines that changed."""
    prev_list = None if previous is None else _normalize_lines(previous)
    next_list = _normalize_lines(next_lines)
    out: List[str] = ['\x1b[?2026h']
    if fullscreen:
        out.append('\x1b[H')
        for i, line in enumerate(next_list):
            out.append(line)
            out.append('\x1b[K')
            if i < len(next_list) - 1:
                out.append('\n')
        out.append('\x1b[J\x1b[?2026l')
        return ''.join(out)

    prev_count = len(prev_list) if prev_list is not None else 0
    if prev_count > 0:
        if prev_count > 1:
            out.append(f'\x1b[{prev_count - 1}A')
        out.append('\r')

    total = max(prev_count, len(next_list))
    for i in range(total):
        line = next_list[i] if i < len(next_list) else ''
        changed = prev_list is None or i >= prev_count or prev_list[i] != line
        if changed:
            out.append('\r')
            out.append(line)
            out.append('\x1b[K')
        if i < total - 1:
            out.append('\n')

    if prev_count > len(next_list) and len(next_list) > 0:
        out.append(f'\x1b[{prev_count - len(next_list)}A')
    out.append('\x1b[?2026l')
    return ''.join(out)


@dataclass
class TerminalFrameContext:
    frame: int
    elapsed_ms: float
    columns: int
    rows: int


class TerminalAnimationHandle:
    """Controller for a flicker-free, accessible terminal animation (`create_terminal_animation`)."""

    def __init__(
        self,
        frames: Union[Sequence[str], Callable[[TerminalFrameContext], Optional[Union[str, Sequence[str]]]]],
        *,
        fps: float = 12,
        loop: Optional[Union[bool, int]] = None,
        stream: Any = None,
        env: Optional[Mapping[str, Optional[str]]] = None,
        fullscreen: bool = False,
        reduced_motion: Optional[bool] = None,
        accessible_text: Optional[str] = None,
        strip_ansi_when_plain: bool = True,
        keep_final_frame: bool = True,
    ):
        self._frames = frames
        self._is_callable = callable(frames)
        self._frame_list = None if self._is_callable else list(frames)
        self._stream = sys.stdout if stream is None else stream
        self._env = os.environ if env is None else env
        self._fps = max(1.0, min(120.0, float(fps)))
        self._interval_s = 1.0 / self._fps
        self._fullscreen = bool(fullscreen)
        self._strip_plain = bool(strip_ansi_when_plain) and prefers_plain_terminal_text(self._stream, self._env)
        self._reduced = (
            prefers_reduced_terminal_motion(self._stream, self._env)
            if reduced_motion is None
            else bool(reduced_motion)
        )
        self._accessible_text = accessible_text
        self._keep_final = bool(keep_final_frame)

        default_loop = True if self._is_callable else False
        loop_opt = default_loop if loop is None else loop
        if loop_opt is True:
            self._max_loops = math.inf
        elif loop_opt is False:
            self._max_loops = 1
        else:
            self._max_loops = max(1, int(loop_opt))

        self._lock = threading.RLock()
        self._done_event = threading.Event()
        self._wake_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._frame_index = 0
        self._loops_done = 0
        self._started = False
        self._paused = False
        self._stopped = False
        self._entered_screen = False
        self._prev_lines: Optional[List[str]] = None
        self._start_mono = 0.0

    @property
    def paused(self) -> bool:
        return self._paused

    @property
    def stopped(self) -> bool:
        return self._stopped

    @property
    def done(self) -> bool:
        return self._done_event.is_set()

    def _write(self, chunk: str) -> None:
        self._stream.write(chunk)
        flush = getattr(self._stream, 'flush', None)
        if callable(flush):
            try:
                flush()
            except Exception:
                pass

    def _resolve_frame(self, index: int, elapsed_ms: float) -> Optional[List[str]]:
        cols, rows = _stream_size(self._stream)
        if not self._is_callable:
            assert self._frame_list is not None
            if not self._frame_list or index < 0 or index >= len(self._frame_list):
                return None
            lines = _normalize_lines(self._frame_list[index])
        else:
            ctx = TerminalFrameContext(frame=index, elapsed_ms=elapsed_ms, columns=cols, rows=rows)
            raw = self._frames(ctx)
            if raw is None:
                return None
            lines = _normalize_lines(raw)
        return [strip_ansi(line) for line in lines] if self._strip_plain else lines

    def _draw_frame(self, lines: List[str]) -> None:
        if not self._entered_screen and not self._reduced:
            self._entered_screen = True
            self._write('\x1b[?1049h\x1b[?25l\x1b[2J' if self._fullscreen else '\x1b[?25l')
        self._write(diff_terminal_frames(self._prev_lines, lines, self._fullscreen))
        self._prev_lines = lines

    def _cleanup(self) -> None:
        if self._entered_screen:
            self._entered_screen = False
            if self._fullscreen:
                self._write('\x1b[?25h\x1b[?1049l')
            else:
                if not self._keep_final and self._prev_lines:
                    self._write(diff_terminal_frames(self._prev_lines, [], False))
                elif self._prev_lines:
                    self._write('\n')
                self._write('\x1b[?25h')

    def _advance_once(self) -> bool:
        with self._lock:
            if self._stopped or self._paused:
                return False
            elapsed_ms = (time.monotonic() - self._start_mono) * 1000.0
            lines = self._resolve_frame(self._frame_index, elapsed_ms)
            if lines is None and not self._is_callable:
                self._loops_done += 1
                if self._loops_done < self._max_loops:
                    self._frame_index = 0
                    lines = self._resolve_frame(0, elapsed_ms)
            if lines is None:
                self.stop()
                return False
            self._draw_frame(lines)
            self._frame_index += 1
            return True

    def _run_loop(self) -> None:
        while not self._stopped:
            self._wake_event.wait(self._interval_s)
            self._wake_event.clear()
            if self._stopped:
                break
            if self._paused:
                continue
            self._advance_once()

    def start(self, *, blocking: bool = False) -> 'TerminalAnimationHandle':
        """Starts playback. In reduced-motion mode, writes one still frame (or `accessible_text`)
        and stops immediately. Draws frame 0 synchronously; set `blocking=True` to wait until completion."""
        with self._lock:
            if self._started or self._stopped:
                return self
            self._started = True
            self._start_mono = time.monotonic()

            if self._reduced:
                if self._accessible_text is not None:
                    text = strip_ansi(self._accessible_text) if self._strip_plain else self._accessible_text
                    self._write(text if text.endswith('\n') else f'{text}\n')
                else:
                    still_idx = max(0, len(self._frame_list) - 1) if (not self._is_callable and self._frame_list) else 0
                    lines = self._resolve_frame(still_idx, 0.0)
                    if lines:
                        self._write('\n'.join(lines) + '\n')
                self._stopped = True
                self._done_event.set()
                return self

            # Render initial frame synchronously (matching JS runtime.ts tick()).
            self._advance_once()
            if self._stopped:
                return self

            if blocking:
                pass
            else:
                self._thread = threading.Thread(target=self._run_loop, name='asciify-terminal-anim', daemon=True)
                self._thread.start()
                return self

        if blocking:
            try:
                self._run_loop()
            except KeyboardInterrupt:
                self.stop()
        return self

    def step(self, frame_index: Optional[int] = None) -> None:
        """Renders one specific frame synchronously."""
        with self._lock:
            if self._stopped:
                return
            target = self._frame_index if frame_index is None else int(frame_index)
            elapsed = (time.monotonic() - self._start_mono) * 1000.0 if self._start_mono else 0.0
            lines = self._resolve_frame(target, elapsed)
            if lines is None:
                return
            self._draw_frame(lines)
            self._frame_index = target + 1

    def pause(self) -> None:
        """Pauses frame advancement without closing terminal state."""
        with self._lock:
            if self._stopped or self._paused:
                return
            self._paused = True

    def resume(self) -> None:
        """Resumes frame advancement."""
        with self._lock:
            if self._stopped or not self._paused:
                return
            self._paused = False
            self._wake_event.set()

    def stop(self) -> None:
        """Stops playback, restores cursor / alternate screen state, and marks animation done."""
        with self._lock:
            if self._stopped:
                return
            self._stopped = True
            self._wake_event.set()
            self._cleanup()
            self._done_event.set()

    def wait(self, timeout: Optional[float] = None) -> bool:
        """Blocks until the animation finishes or stops (returns True if finished)."""
        return self._done_event.wait(timeout)

    def __enter__(self) -> 'TerminalAnimationHandle':
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.stop()


def create_terminal_animation(
    frames: Union[Sequence[str], Callable[[TerminalFrameContext], Optional[Union[str, Sequence[str]]]]],
    *,
    fps: float = 12,
    loop: Optional[Union[bool, int]] = None,
    stream: Any = None,
    env: Optional[Mapping[str, Optional[str]]] = None,
    fullscreen: bool = False,
    reduced_motion: Optional[bool] = None,
    accessible_text: Optional[str] = None,
    strip_ansi_when_plain: bool = True,
    keep_final_frame: bool = True,
) -> TerminalAnimationHandle:
    """Creates a flicker-free, DEC-2026 synchronized, accessible terminal animation controller."""
    return TerminalAnimationHandle(
        frames,
        fps=fps,
        loop=loop,
        stream=stream,
        env=env,
        fullscreen=fullscreen,
        reduced_motion=reduced_motion,
        accessible_text=accessible_text,
        strip_ansi_when_plain=strip_ansi_when_plain,
        keep_final_frame=keep_final_frame,
    )


# ── Asciinema v2 (.cast) parser, VT100 emulator & themes (engine/src/terminal/asciicast.ts) ──

@dataclass
class AsciicastHeader:
    version: int
    width: int
    height: int
    timestamp: Optional[int] = None
    duration: Optional[float] = None
    idle_time_limit: Optional[float] = None
    title: Optional[str] = None
    env: Optional[Dict[str, str]] = None
    theme: Optional[Dict[str, str]] = None


@dataclass
class AsciicastEvent:
    time: float
    type: str
    data: str


@dataclass
class Asciicast:
    header: AsciicastHeader
    events: List[AsciicastEvent]


@dataclass
class TerminalCell:
    char: str = ' '
    fg: Optional[str] = None
    bg: Optional[str] = None
    bold: bool = False
    dim: bool = False
    italic: bool = False
    underline: bool = False
    inverse: bool = False

    def copy(self) -> 'TerminalCell':
        return TerminalCell(self.char, self.fg, self.bg, self.bold, self.dim, self.italic, self.underline, self.inverse)


@dataclass
class TerminalFrame:
    time_ms: int
    duration_ms: int
    cols: int
    rows: int
    cells: List[List[TerminalCell]]
    cell_aspect: Optional[float] = None
    alpha: Optional[bytes] = None
    monochrome: Optional[bool] = None


@dataclass(frozen=True)
class TerminalTheme:
    name: str
    background: str
    foreground: str
    cursor: str
    palette: Tuple[str, ...]

    def __getitem__(self, key: str) -> Any:
        return getattr(self, key)


TERMINAL_THEMES: Dict[str, TerminalTheme] = {
    'dark': TerminalTheme(
        name='Dark',
        background='#0d0e11',
        foreground='#e8e6df',
        cursor='#f3ba32',
        palette=(
            '#1a1b20', '#ef5350', '#4caf50', '#f3ba32', '#5c9cff', '#c77dff', '#4dd0e1', '#d8d6cf',
            '#585b68', '#ff7976', '#81c784', '#ffd56b', '#8cb9ff', '#e0aaff', '#80deea', '#ffffff',
        ),
    ),
    'light': TerminalTheme(
        name='Light',
        background='#f7f6f2',
        foreground='#171715',
        cursor='#171715',
        palette=(
            '#171715', '#c62828', '#2e7d32', '#b26a00', '#1565c0', '#7b1fa2', '#00838f', '#6b6a64',
            '#575650', '#e53935', '#43a047', '#ef8c00', '#1e88e5', '#9c27b0', '#00acc1', '#171715',
        ),
    ),
    'dracula': TerminalTheme(
        name='Dracula',
        background=PALETTES['dracula'][0],
        foreground=PALETTES['dracula'][4],
        cursor='#ff79c6',
        palette=(
            '#21222c', '#ff5555', '#50fa7b', '#f1fa8c', '#bd93f9', '#ff79c6', '#8be9fd', '#f8f8f2',
            '#6272a4', '#ff6e6e', '#69ff94', '#ffffa5', '#d6acff', '#ff92df', '#a4ffff', '#ffffff',
        ),
    ),
    'nord': TerminalTheme(
        name='Nord',
        background=PALETTES['nord'][0],
        foreground=PALETTES['nord'][4],
        cursor=PALETTES['nord'][3],
        palette=(
            '#3b4252', '#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#88c0d0', '#e5e9f0',
            '#4c566a', '#d08770', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#8fbcbb', '#eceff4',
        ),
    ),
    'catppuccin': TerminalTheme(
        name='Catppuccin Mocha',
        background=PALETTES['catppuccin'][0],
        foreground=PALETTES['catppuccin'][4],
        cursor='#f5e0dc',
        palette=(
            '#45475a', '#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#f5c2e7', '#94e2d5', '#bac2de',
            '#585b70', '#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#cba6f7', '#94e2d5', '#cdd6f4',
        ),
    ),
    'tokyo-night': TerminalTheme(
        name='Tokyo Night',
        background='#1a1b26',
        foreground='#c0caf5',
        cursor='#c0caf5',
        palette=(
            '#15161e', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff', '#a9b1d6',
            '#414868', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff', '#c0caf5',
        ),
    ),
    'solarized-dark': TerminalTheme(
        name='Solarized Dark',
        background='#002b36',
        foreground='#839496',
        cursor='#93a1a1',
        palette=(
            '#073642', '#dc322f', '#859900', '#b58900', '#268bd2', '#d33682', '#2aa198', '#eee8d5',
            '#002b36', '#cb4b16', '#586e75', '#657b83', '#839496', '#6c71c4', '#93a1a1', '#fdf6e3',
        ),
    ),
    'gruvbox': TerminalTheme(
        name='Gruvbox Dark',
        background=PALETTES['gruvbox'][0],
        foreground=PALETTES['gruvbox'][4],
        cursor='#ebdbb2',
        palette=(
            '#282828', '#cc241d', '#98971a', '#d79921', '#458588', '#b16286', '#689d6a', '#a89984',
            '#928374', '#fb4934', '#b8bb26', '#fabd2f', '#83a598', '#d3869b', '#8ec07c', '#ebdbb2',
        ),
    ),
    'amber': TerminalTheme(
        name='Amber',
        background=PALETTES['amber'][0],
        foreground=PALETTES['amber'][3],
        cursor=PALETTES['amber'][4],
        palette=(
            '#241808', '#ff6b35', '#d4a017', PALETTES['amber'][3], PALETTES['amber'][2], '#e09132', '#f0b850', '#ffd875',
            PALETTES['amber'][1], '#ff8c5a', '#e8b931', '#ffcf5c', '#e69b1a', '#f2aa4c', '#ffcf70', PALETTES['amber'][4],
        ),
    ),
    'green': TerminalTheme(
        name='Phosphor',
        background='#060c08',
        foreground='#52ff96',
        cursor='#a6ffc7',
        palette=(
            '#0d1f13', '#27b85e', '#3ce67d', '#7affaa', '#1f9e50', '#48f08a', '#66ff9e', '#b8ffd2',
            '#1e452b', '#3ce67d', '#52ff96', '#99ffbe', '#2ecc6d', '#6bffa3', '#8cffb8', '#e6fff0',
        ),
    ),
}


def resolve_terminal_theme(theme: Optional[Union[str, TerminalTheme]] = None) -> TerminalTheme:
    """Resolves a theme name (from `TERMINAL_THEMES`) or custom `TerminalTheme`, defaulting to `'dark'`."""
    if theme is None:
        return TERMINAL_THEMES['dark']
    if isinstance(theme, TerminalTheme):
        return theme
    key = str(theme).strip().lower().replace('_', '-')
    if key == 'solarized':
        key = 'solarized-dark'
    return TERMINAL_THEMES.get(key, TERMINAL_THEMES['dark'])


def ansi256_to_hex(index: int, palette: Sequence[str]) -> str:
    """Resolves an xterm-256 colour index to a `#rrggbb` hex string."""
    n = max(0, min(255, int(math.floor(index))))
    if n < 16:
        return palette[n] if n < len(palette) else '#ffffff'
    if n >= 232:
        v = 8 + (n - 232) * 10
        return _rgb_to_hex(v, v, v)
    c = n - 16
    levels = (0, 95, 135, 175, 215, 255)
    r = levels[(c // 36) % 6]
    g = levels[(c // 6) % 6]
    b = levels[c % 6]
    return _rgb_to_hex(r, g, b)


def parse_asciicast(text: str) -> Asciicast:
    """Parses an asciinema v2 NDJSON recording (`.cast`)."""
    cleaned = text.lstrip('\ufeff')
    lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
    if not lines:
        raise ValueError('Empty asciicast input')
    try:
        raw_header = json.loads(lines[0])
    except json.JSONDecodeError as err:
        raise ValueError('Invalid asciicast header: expected JSON on line 1') from err
    if not isinstance(raw_header, dict):
        raise ValueError('Invalid asciicast header: expected JSON object on line 1')
    if raw_header.get('version') != 2:
        raise ValueError(f"Unsupported asciicast version: {raw_header.get('version')} (expected 2)")
    width = raw_header.get('width')
    height = raw_header.get('height')
    if (
        isinstance(width, bool) or isinstance(height, bool)
        or not isinstance(width, (int, float)) or not isinstance(height, (int, float))
        or not math.isfinite(width) or not math.isfinite(height)
        or width <= 0 or height <= 0
    ):
        raise ValueError('Invalid asciicast dimensions in header')

    header = AsciicastHeader(
        version=2,
        width=int(width),
        height=int(height),
        timestamp=raw_header.get('timestamp'),
        duration=raw_header.get('duration'),
        idle_time_limit=raw_header.get('idle_time_limit'),
        title=raw_header.get('title'),
        env=raw_header.get('env'),
        theme=raw_header.get('theme'),
    )
    events: List[AsciicastEvent] = []
    for line in lines[1:]:
        try:
            item = json.loads(line)
        except json.JSONDecodeError:
            continue
        if not isinstance(item, list) or len(item) < 3:
            continue
        ev_time, ev_type, ev_data = item[0], item[1], item[2]
        if isinstance(ev_time, bool) or not isinstance(ev_time, (int, float)) or not math.isfinite(ev_time):
            continue
        if ev_type not in ('o', 'i', 'r', 'm'):
            continue
        if not isinstance(ev_data, str):
            continue
        events.append(AsciicastEvent(time=float(ev_time), type=ev_type, data=ev_data))
    return Asciicast(header=header, events=events)


class _PenState:
    __slots__ = ('fg', 'bg', 'bold', 'dim', 'italic', 'underline', 'inverse')

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.fg: Optional[str] = None
        self.bg: Optional[str] = None
        self.bold = False
        self.dim = False
        self.italic = False
        self.underline = False
        self.inverse = False


class _VirtualTerminal:
    """Zero-dependency VT100/ANSI screen emulator matching engine/src/terminal/asciicast.ts."""

    def __init__(self, cols: int, rows: int, palette: Sequence[str]):
        self.cols = max(1, int(cols))
        self.rows = max(1, int(rows))
        self.cx = 0
        self.cy = 0
        self.saved_cx = 0
        self.saved_cy = 0
        self.pen = _PenState()
        self._palette = palette
        self._pending = ''
        self.grid: List[List[TerminalCell]] = [
            [TerminalCell() for _ in range(self.cols)] for _ in range(self.rows)
        ]

    def resize(self, cols: int, rows: int) -> None:
        nc = max(1, int(cols))
        nr = max(1, int(rows))
        nxt: List[List[TerminalCell]] = []
        for r in range(nr):
            row: List[TerminalCell] = []
            for c in range(nc):
                if r < len(self.grid) and c < len(self.grid[r]):
                    row.append(self.grid[r][c].copy())
                else:
                    row.append(TerminalCell())
            nxt.append(row)
        self.cols = nc
        self.rows = nr
        self.grid = nxt
        self.cx = min(self.cx, self.cols - 1)
        self.cy = min(self.cy, self.rows - 1)

    def _scroll_up(self) -> None:
        self.grid.pop(0)
        self.grid.append([TerminalCell() for _ in range(self.cols)])

    def _newline(self) -> None:
        if self.cy >= self.rows - 1:
            self._scroll_up()
        else:
            self.cy += 1

    def _put_char(self, ch: str) -> None:
        gw = grapheme_width(ch)
        if gw == 0:
            if self.cx > 0:
                prev_col = self.cx - 2 if (self.grid[self.cy][self.cx - 1].char == '' and self.cx > 1) else self.cx - 1
                if prev_col >= 0:
                    self.grid[self.cy][prev_col].char += ch
            return
        w = 2 if gw >= 2 else 1
        if self.cx >= self.cols or (w == 2 and self.cx + 1 >= self.cols and self.cols >= 2):
            self.cx = 0
            self._newline()
        row = self.grid[self.cy]
        if row[self.cx].char == '' and self.cx > 0:
            row[self.cx - 1] = TerminalCell()
        if row[self.cx].char and grapheme_width(row[self.cx].char) == 2 and self.cx + 1 < self.cols and row[self.cx + 1].char == '':
            row[self.cx + 1] = TerminalCell()
        p = self.pen
        row[self.cx] = TerminalCell(ch, p.fg, p.bg, p.bold, p.dim, p.italic, p.underline, p.inverse)
        if w == 2 and self.cx + 1 < self.cols:
            if row[self.cx + 1].char and grapheme_width(row[self.cx + 1].char) == 2 and self.cx + 2 < self.cols and row[self.cx + 2].char == '':
                row[self.cx + 2] = TerminalCell()
            row[self.cx + 1] = TerminalCell('', p.fg, p.bg, p.bold, p.dim, p.italic, p.underline, p.inverse)
        self.cx += w

    def _apply_sgr(self, params: List[int]) -> None:
        items = params if params else [0]
        i = 0
        n = len(items)
        while i < n:
            p = items[i]
            if p == 0:
                self.pen.reset()
            elif p == 1:
                self.pen.bold = True
            elif p == 2:
                self.pen.dim = True
            elif p == 3:
                self.pen.italic = True
            elif p == 4:
                self.pen.underline = True
            elif p == 7:
                self.pen.inverse = True
            elif p == 22:
                self.pen.bold = False
                self.pen.dim = False
            elif p == 23:
                self.pen.italic = False
            elif p == 24:
                self.pen.underline = False
            elif p == 27:
                self.pen.inverse = False
            elif 30 <= p <= 37:
                self.pen.fg = self._palette[p - 30]
            elif p == 39:
                self.pen.fg = None
            elif 40 <= p <= 47:
                self.pen.bg = self._palette[p - 40]
            elif p == 49:
                self.pen.bg = None
            elif 90 <= p <= 97:
                self.pen.fg = self._palette[p - 90 + 8]
            elif 100 <= p <= 107:
                self.pen.bg = self._palette[p - 100 + 8]
            elif p in (38, 48):
                is_fg = p == 38
                mode = items[i + 1] if i + 1 < n else -1
                if mode == 5 and i + 2 < n:
                    hx = ansi256_to_hex(items[i + 2], self._palette)
                    if is_fg:
                        self.pen.fg = hx
                    else:
                        self.pen.bg = hx
                    i += 2
                elif mode == 2 and i + 4 < n:
                    hx = _rgb_to_hex(items[i + 2], items[i + 3], items[i + 4])
                    if is_fg:
                        self.pen.fg = hx
                    else:
                        self.pen.bg = hx
                    i += 4
            i += 1

    def _clear_display(self, mode: int) -> None:
        if mode in (2, 3):
            for r in range(self.rows):
                self.grid[r] = [TerminalCell() for _ in range(self.cols)]
        elif mode == 0:
            self._clear_line(0)
            for r in range(self.cy + 1, self.rows):
                self.grid[r] = [TerminalCell() for _ in range(self.cols)]
        elif mode == 1:
            for r in range(self.cy):
                self.grid[r] = [TerminalCell() for _ in range(self.cols)]
            self._clear_line(1)

    def _clear_line(self, mode: int) -> None:
        row = self.grid[self.cy]
        if mode == 2:
            for c in range(self.cols):
                row[c] = TerminalCell()
        elif mode == 0:
            for c in range(self.cx, self.cols):
                row[c] = TerminalCell()
        elif mode == 1:
            for c in range(min(self.cols - 1, self.cx) + 1):
                row[c] = TerminalCell()

    def _apply_csi(self, raw_params: str, cmd: str) -> None:
        if raw_params.startswith('?') or raw_params.startswith('>'):
            if raw_params == '?1049' and cmd in ('h', 'l'):
                self._clear_display(2)
                self.cx = 0
                self.cy = 0
            return
        parts = []
        if raw_params:
            for seg in raw_params.split(';'):
                try:
                    parts.append(int(seg) if seg else 0)
                except ValueError:
                    parts.append(0)
        n1 = parts[0] if parts and parts[0] else 1
        if cmd == 'm':
            self._apply_sgr(parts)
        elif cmd in ('H', 'f'):
            row = max(1, parts[0] if parts and parts[0] else 1) - 1
            col = max(1, parts[1] if len(parts) > 1 and parts[1] else 1) - 1
            self.cy = min(self.rows - 1, row)
            self.cx = min(self.cols - 1, col)
        elif cmd == 'A':
            self.cy = max(0, self.cy - n1)
        elif cmd == 'B':
            self.cy = min(self.rows - 1, self.cy + n1)
        elif cmd == 'C':
            self.cx = min(self.cols - 1, self.cx + n1)
        elif cmd == 'D':
            self.cx = max(0, self.cx - n1)
        elif cmd == 'E':
            self.cy = min(self.rows - 1, self.cy + n1)
            self.cx = 0
        elif cmd == 'F':
            self.cy = max(0, self.cy - n1)
            self.cx = 0
        elif cmd == 'G':
            self.cx = max(0, min(self.cols - 1, n1 - 1))
        elif cmd == 'd':
            self.cy = max(0, min(self.rows - 1, n1 - 1))
        elif cmd == 'J':
            self._clear_display(parts[0] if parts else 0)
        elif cmd == 'K':
            self._clear_line(parts[0] if parts else 0)
        elif cmd == 's':
            self.saved_cx, self.saved_cy = self.cx, self.cy
        elif cmd == 'u':
            self.cx = min(self.cols - 1, self.saved_cx)
            self.cy = min(self.rows - 1, self.saved_cy)
        elif cmd == 'P':
            count = max(1, n1)
            row = self.grid[self.cy]
            del row[self.cx:self.cx + count]
            while len(row) < self.cols:
                row.append(TerminalCell())
        elif cmd == 'X':
            count = max(1, n1)
            for c in range(self.cx, min(self.cols, self.cx + count)):
                self.grid[self.cy][c] = TerminalCell()

    def feed(self, chunk: str) -> None:
        data = self._pending + chunk
        self._pending = ''
        i = 0
        n = len(data)
        while i < n:
            ch = data[i]
            code = ord(ch)
            if code == 0x1B:
                if i + 1 >= n:
                    self._pending = data[i:]
                    return
                nxt = data[i + 1]
                if nxt == '[':
                    j = i + 2
                    while j < n and not (0x40 <= ord(data[j]) <= 0x7E):
                        j += 1
                    if j >= n:
                        self._pending = data[i:]
                        return
                    self._apply_csi(data[i + 2:j], data[j])
                    i = j + 1
                    continue
                if nxt == ']':
                    j = i + 2
                    found = False
                    while j < n:
                        if ord(data[j]) == 0x07:
                            j += 1
                            found = True
                            break
                        if ord(data[j]) == 0x1B and j + 1 < n and data[j + 1] == '\\':
                            j += 2
                            found = True
                            break
                        j += 1
                    if not found:
                        self._pending = data[i:]
                        return
                    i = j
                    continue
                if nxt in ('(', ')'):
                    i += 3
                    continue
                if nxt == '7':
                    self.saved_cx, self.saved_cy = self.cx, self.cy
                elif nxt == '8':
                    self.cx = min(self.cols - 1, self.saved_cx)
                    self.cy = min(self.rows - 1, self.saved_cy)
                elif nxt == 'c':
                    self._clear_display(2)
                    self.cx = self.cy = 0
                    self.pen.reset()
                i += 2
                continue
            if code == 0x0D:
                self.cx = 0
                i += 1
                continue
            if code == 0x0A:
                self._newline()
                i += 1
                continue
            if code == 0x08:
                self.cx = max(0, self.cx - 1)
                i += 1
                continue
            if code == 0x09:
                self.cx = min(self.cols - 1, ((self.cx // 8) + 1) * 8)
                i += 1
                continue
            if code < 0x20 or code == 0x7F:
                i += 1
                continue
            if 0x20 <= code <= 0x7E:
                self._put_char(ch)
                i += 1
                continue
            j = i
            while j < n:
                c = ord(data[j])
                if c < 0x20 or c == 0x7F or c == 0x1B:
                    break
                j += 1
            for g in graphemes(data[i:j]):
                self._put_char(g)
            i = j

    def snapshot(self) -> List[List[TerminalCell]]:
        return [[cell.copy() for cell in row] for row in self.grid]

    def signature(self) -> str:
        parts = [f'{self.cols}x{self.rows}|']
        for row in self.grid:
            for cell in row:
                parts.append(cell.char)
                if cell.fg or cell.bg or cell.bold or cell.inverse:
                    parts.append(f"\x01{cell.fg or ''},{cell.bg or ''},{1 if cell.bold else 0}{1 if cell.inverse else 0}\x02")
            parts.append('\n')
        return ''.join(parts)


def replay_asciicast(
    cast_input: Union[str, Asciicast],
    *,
    speed: float = 1.0,
    max_idle: Optional[float] = None,
    min_frame_ms: int = 40,
    end_hold_ms: int = 1200,
    theme: Optional[Union[str, TerminalTheme]] = None,
    cols: Optional[int] = None,
    rows: Optional[int] = None,
) -> List[TerminalFrame]:
    """Replays an asciinema v2 recording into deduplicated, timed `TerminalFrame` instances."""
    cast = parse_asciicast(cast_input) if isinstance(cast_input, str) else cast_input
    spd = max(0.1, float(speed))
    idle_cap = max(0.05, float(max_idle if max_idle is not None else (cast.header.idle_time_limit or 2.5)))
    min_ms = max(0, int(min_frame_ms))
    hold_ms = max(100, int(end_hold_ms))
    resolved_theme = resolve_terminal_theme(theme)
    term_cols = int(cols) if cols is not None else cast.header.width
    term_rows = int(rows) if rows is not None else cast.header.height

    term = _VirtualTerminal(term_cols, term_rows, resolved_theme.palette)
    raw_frames: List[Dict[str, Any]] = []
    prev_raw_time = 0.0
    playback_ms = 0.0

    for ev in cast.events:
        raw_delta = max(0.0, ev.time - prev_raw_time)
        prev_raw_time = ev.time
        playback_ms += (min(raw_delta, idle_cap) / spd) * 1000.0

        if ev.type == 'r':
            parts = ev.data.split('x')
            if len(parts) == 2:
                try:
                    rw, rh = int(parts[0]), int(parts[1])
                    if rw > 0 and rh > 0:
                        term.resize(rw, rh)
                except ValueError:
                    pass
        elif ev.type == 'o':
            term.feed(ev.data)
        else:
            continue

        sig = term.signature()
        if raw_frames and raw_frames[-1]['sig'] == sig:
            continue
        if raw_frames and (playback_ms - raw_frames[-1]['time_ms']) < min_ms:
            raw_frames[-1]['cols'] = term.cols
            raw_frames[-1]['rows'] = term.rows
            raw_frames[-1]['cells'] = term.snapshot()
            raw_frames[-1]['sig'] = sig
        else:
            raw_frames.append({
                'time_ms': js_round(playback_ms),
                'cols': term.cols,
                'rows': term.rows,
                'cells': term.snapshot(),
                'sig': sig,
            })

    if not raw_frames:
        return [TerminalFrame(time_ms=0, duration_ms=hold_ms, cols=term.cols, rows=term.rows, cells=term.snapshot())]

    out: List[TerminalFrame] = []
    for i, f in enumerate(raw_frames):
        dur = max(20, raw_frames[i + 1]['time_ms'] - f['time_ms']) if i + 1 < len(raw_frames) else hold_ms
        out.append(TerminalFrame(
            time_ms=f['time_ms'],
            duration_ms=dur,
            cols=f['cols'],
            rows=f['rows'],
            cells=f['cells'],
        ))
    return out


def text_frames_to_terminal_frames(
    frames: Sequence[str],
    *,
    fps: float = 10,
    cols: Optional[int] = None,
    rows: Optional[int] = None,
    theme: Optional[Union[str, TerminalTheme]] = None,
) -> List[TerminalFrame]:
    """Converts plain or ANSI string frames into timed `TerminalFrame` objects."""
    spd_fps = max(1.0, float(fps))
    duration_ms = js_round(1000.0 / spd_fps)
    t = resolve_terminal_theme(theme)
    c_out = int(cols) if cols else 1
    r_out = int(rows) if rows else 1
    if not cols or not rows:
        for f in frames:
            lines = strip_ansi(f).replace('\r\n', '\n').split('\n')
            if not rows:
                r_out = max(r_out, len(lines))
            if not cols:
                for line in lines:
                    c_out = max(c_out, text_width(line))
    out: List[TerminalFrame] = []
    for i, f in enumerate(frames):
        term = _VirtualTerminal(c_out, r_out, t.palette)
        term.feed(f.replace('\r\n', '\n').replace('\n', '\r\n'))
        out.append(TerminalFrame(
            time_ms=i * duration_ms,
            duration_ms=duration_ms,
            cols=term.cols,
            rows=term.rows,
            cells=term.snapshot(),
        ))
    return out


def terminal_frame_to_text(frame: TerminalFrame) -> str:
    """Extracts plain text lines from a `TerminalFrame`."""
    return '\n'.join(''.join(cell.char for cell in row).rstrip() for row in frame.cells)


def terminal_frame_to_ascii_grid(
    frame: TerminalFrame,
    theme: Optional[Union[str, TerminalTheme]] = None,
) -> AsciiGrid:
    """Converts a `TerminalFrame` into an `AsciiGrid` for PNG/GIF rasterization or markup export."""
    t = resolve_terminal_theme(theme)
    default_fg = hex_to_rgb_tuple(t.foreground)
    default_bg = hex_to_rgb_tuple(t.background)
    has_fg = False
    has_bg = False
    for row in frame.cells:
        for cell in row:
            if cell.fg or cell.inverse:
                has_fg = True
            if cell.bg or cell.inverse:
                has_bg = True
    monochrome = frame.monochrome is True and not has_fg and not has_bg
    emit_colors = (not monochrome) and has_fg
    colors = bytearray(frame.cols * frame.rows * 3) if emit_colors else None
    backgrounds = bytearray(frame.cols * frame.rows * 3) if has_bg else None
    lines: List[str] = []
    for r in range(frame.rows):
        row = frame.cells[r]
        chars = []
        for c in range(frame.cols):
            cell = row[c]
            chars.append(cell.char)
            at = (r * frame.cols + c) * 3
            if colors is not None:
                fg_hex = (cell.bg or t.background) if cell.inverse else (cell.fg or t.foreground)
                fg = hex_to_rgb_tuple(fg_hex) if (cell.fg or cell.inverse) else default_fg
                colors[at], colors[at + 1], colors[at + 2] = fg
            if backgrounds is not None:
                bg_hex = (cell.fg or t.foreground) if cell.inverse else (cell.bg or t.background)
                bg = hex_to_rgb_tuple(bg_hex) if (cell.bg or cell.inverse) else default_bg
                backgrounds[at], backgrounds[at + 1], backgrounds[at + 2] = bg
        lines.append(''.join(chars))
    bg_lum = (default_bg[0] * 0.2126 + default_bg[1] * 0.7152 + default_bg[2] * 0.0722) / 255.0
    preserved_alpha = (
        bytes(frame.alpha)
        if frame.alpha is not None and len(frame.alpha) == frame.cols * frame.rows
        else None
    )
    aspect = frame.cell_aspect if (frame.cell_aspect is not None and frame.cell_aspect > 0) else 2.0
    return AsciiGrid(
        columns=frame.cols,
        rows=frame.rows,
        lines=lines,
        colors=bytes(colors) if colors is not None else None,
        background='light' if bg_lum > 0.5 else 'dark',
        cell_aspect=aspect,
        backgrounds=bytes(backgrounds) if backgrounds is not None else None,
        alpha=preserved_alpha,
    )


def ascii_grid_to_terminal_frame(
    grid: AsciiGrid,
    *,
    time_ms: int = 0,
    duration_ms: int = 100,
) -> TerminalFrame:
    """Converts an `AsciiGrid` into a `TerminalFrame` for animated terminal SVG export or replay pipelines."""
    cols, rows = int(grid.columns), int(grid.rows)
    dur = max(20, int(duration_ms))
    src_alpha = getattr(grid, 'alpha', None)
    colors = grid.colors
    backgrounds = getattr(grid, 'backgrounds', None)
    cells: List[List[TerminalCell]] = []

    for r in range(rows):
        row = [TerminalCell() for _ in range(cols)]
        line = grid.lines[r] if r < len(grid.lines) else ''
        glyphs = graphemes(line)
        wide_step = len(glyphs) < cols
        col = 0
        for ch in glyphs:
            if col >= cols:
                break
            step = max(1, grapheme_width(ch)) if wide_step else 1
            idx = r * cols + col
            at = idx * 3
            cov = src_alpha[idx] if src_alpha is not None else 255
            fg = _rgb_to_hex(colors[at], colors[at + 1], colors[at + 2]) if (colors is not None and cov > 0) else None
            bg = _rgb_to_hex(backgrounds[at], backgrounds[at + 1], backgrounds[at + 2]) if (backgrounds is not None and cov == 255) else None
            row[col] = TerminalCell(char=ch, fg=fg, bg=bg)
            if step == 2 and col + 1 < cols:
                row[col + 1] = TerminalCell(char='', fg=fg, bg=bg)
            col += step
        cells.append(row)

    aspect = getattr(grid, 'cell_aspect', None)
    return TerminalFrame(
        time_ms=int(time_ms),
        duration_ms=dur,
        cols=cols,
        rows=rows,
        cells=cells,
        cell_aspect=float(aspect) if aspect and aspect > 0 else None,
        alpha=bytes(src_alpha) if src_alpha is not None else None,
        monochrome=(colors is None and backgrounds is None),
    )


# ── Standalone CSS-animated SVG exporter (engine/src/terminal/svg.ts) ──

def _same_style(a: TerminalCell, b: TerminalCell) -> bool:
    return (
        a.fg == b.fg
        and a.bg == b.bg
        and a.bold == b.bold
        and a.dim == b.dim
        and a.italic == b.italic
        and a.underline == b.underline
        and a.inverse == b.inverse
    )


def _row_to_runs(row: Sequence[TerminalCell]) -> List[Dict[str, Any]]:
    runs: List[Dict[str, Any]] = []
    i = 0
    n = len(row)
    while i < n:
        start = row[i]
        j = i + 1
        chars = [start.char]
        while j < n and _same_style(start, row[j]):
            chars.append(row[j].char)
            j += 1
        text = ''.join(chars)
        has_bg = bool(start.bg or start.inverse)
        if has_bg or text.strip():
            runs.append({
                'col': i,
                'text': text if has_bg else text.rstrip(),
                'fg': start.fg,
                'bg': start.bg,
                'bold': start.bold,
                'dim': start.dim,
                'italic': start.italic,
                'underline': start.underline,
                'inverse': start.inverse,
            })
        i = j
    return runs


def frames_to_animated_svg(
    frames: Sequence[TerminalFrame],
    *,
    theme: Optional[Union[str, TerminalTheme]] = None,
    font_size: float = 14,
    line_height: float = 1.35,
    font_family: str = 'SFMono-Regular, Menlo, Consolas, Liberation Mono, monospace',
    padding: int = 18,
    window: bool = True,
    title: Optional[str] = None,
    border_radius: int = 10,
    loop: bool = True,
) -> str:
    """Renders timed `TerminalFrame` objects into a standalone, zero-JavaScript CSS-animated SVG."""
    if not frames:
        raise ValueError('frames_to_animated_svg requires at least one frame')

    resolved_theme = resolve_terminal_theme(theme)
    fs = max(8.0, float(font_size))
    char_w = round(fs * 0.602, 3)
    row_h = js_round(fs * float(line_height))
    pad = max(0, int(padding))
    header_h = 34 if window else 0
    radius = max(0, int(border_radius))

    cols = max(f.cols for f in frames)
    rows = max(f.rows for f in frames)
    width = math.ceil(cols * char_w + pad * 2)
    height = math.ceil(header_h + rows * row_h + pad * 2)

    total_ms = max(100, sum(max(20, f.duration_ms) for f in frames))
    total_sec = _fmt_num(total_ms / 1000.0, 3)

    safe_css = lambda s: str(s).replace('<', '')
    css_lines = [
        f'.t-txt{{font-family:{safe_css(font_family)};font-size:{_fmt_num(fs, 2)}px;fill:{safe_css(resolved_theme.foreground)};white-space:pre}}',
        '.t-b{font-weight:700}.t-i{font-style:italic}.t-u{text-decoration:underline}.t-d{opacity:.55}',
    ]

    animated = len(frames) > 1
    if animated:
        cursor = 0
        iter_css = 'infinite' if loop else '1 forwards'
        for idx, frame in enumerate(frames):
            dur = max(20, frame.duration_ms)
            start_pct = (cursor / total_ms) * 100.0
            end_pct = ((cursor + dur) / total_ms) * 100.0
            cursor += dur
            is_last = idx == len(frames) - 1
            s = f'{start_pct:.3f}'
            e = f'{min(100.0, end_pct):.3f}'
            if idx == 0:
                kf = f'0%,{e}%{{opacity:1}}{min(100.0, float(e) + 0.001):.3f}%,100%{{opacity:0}}'
            elif is_last and not loop:
                kf = f'0%,{max(0.0, float(s) - 0.001):.3f}%{{opacity:0}}{s}%,100%{{opacity:1}}'
            else:
                kf = (
                    f'0%,{max(0.0, float(s) - 0.001):.3f}%{{opacity:0}}'
                    f'{s}%,{e}%{{opacity:1}}'
                    f'{min(100.0, float(e) + 0.001):.3f}%,100%{{opacity:0}}'
                )
            css_lines.append(f'@keyframes f{idx}{{{kf}}}')
            css_lines.append(f'.f{idx}{{opacity:0;animation:f{idx} {total_sec}s step-end {iter_css}}}')
        css_lines.append(f'@media (prefers-reduced-motion: reduce){{.t-f{{animation:none;opacity:0}}.f{len(frames) - 1}{{opacity:1}}}}')

    frame_groups: List[str] = []
    for idx, frame in enumerate(frames):
        rects: List[str] = []
        texts: List[str] = []
        for r in range(frame.rows):
            runs = _row_to_runs(frame.cells[r])
            if not runs:
                continue
            y_top = header_h + pad + r * row_h
            y_base = _fmt_num(y_top + fs * 0.98, 2)
            tspans: List[str] = []
            for run in runs:
                x = _fmt_num(pad + run['col'] * char_w, 2)
                bg_color = (run['fg'] or resolved_theme.foreground) if run['inverse'] else run['bg']
                fg_color = (run['bg'] or resolved_theme.background) if run['inverse'] else run['fg']
                if bg_color:
                    w = _fmt_num(text_width(run['text']) * char_w, 2)
                    rects.append(f'<rect x="{x}" y="{y_top}" width="{w}" height="{row_h}" fill="{_escape_xml(bg_color)}"/>')
                if run['text'].strip():
                    classes = ' '.join(
                        cls for flag, cls in (
                            (run['bold'], 't-b'),
                            (run['dim'], 't-d'),
                            (run['italic'], 't-i'),
                            (run['underline'], 't-u'),
                        ) if flag
                    )
                    cls_attr = f' class="{classes}"' if classes else ''
                    fill_attr = f' fill="{_escape_xml(fg_color)}"' if (fg_color and fg_color != resolved_theme.foreground) else ''
                    tspans.append(f'<tspan x="{x}"{cls_attr}{fill_attr}>{_escape_xml(run["text"])}</tspan>')
            if tspans:
                texts.append(f'<text y="{y_base}" class="t-txt" xml:space="preserve">{"".join(tspans)}</text>')
        cls = f' class="f{idx} t-f"' if animated else ''
        frame_groups.append(f'<g{cls}>{"".join(rects)}{"".join(texts)}</g>')

    chrome = ''
    if window:
        title_el = (
            f'<text x="{js_round(width / 2)}" y="21" text-anchor="middle" '
            f'font-family="system-ui, -apple-system, sans-serif" font-size="12" '
            f'fill="{_escape_xml(resolved_theme.foreground)}" opacity="0.65">{_escape_xml(title)}</text>'
        ) if title else ''
        chrome = (
            '<g>'
            '<circle cx="18" cy="17" r="5" fill="#ff5f56"/>'
            '<circle cx="34" cy="17" r="5" fill="#ffbd2e"/>'
            '<circle cx="50" cy="17" r="5" fill="#27c93f"/>'
            f'{title_el}</g>'
        )

    aria = f' aria-label="{_escape_xml(title)}"' if title else ''
    return ''.join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img"{aria}>',
        f'<style>{"".join(css_lines).replace("<", "")}</style>',
        f'<rect width="{width}" height="{height}" rx="{radius}" fill="{_escape_xml(resolved_theme.background)}"/>',
        chrome,
        *frame_groups,
        '</svg>',
    ])


def asciicast_to_svg(
    cast_input: Union[str, Asciicast],
    *,
    speed: float = 1.0,
    max_idle: Optional[float] = None,
    min_frame_ms: int = 40,
    end_hold_ms: int = 1200,
    theme: Optional[Union[str, TerminalTheme]] = None,
    cols: Optional[int] = None,
    rows: Optional[int] = None,
    font_size: float = 14,
    line_height: float = 1.35,
    font_family: str = 'SFMono-Regular, Menlo, Consolas, Liberation Mono, monospace',
    padding: int = 18,
    window: bool = True,
    title: Optional[str] = None,
    border_radius: int = 10,
    loop: bool = True,
) -> str:
    """Converts an asciinema v2 (`.cast`) recording directly into a standalone CSS-animated SVG."""
    cast = parse_asciicast(cast_input) if isinstance(cast_input, str) else cast_input
    frames = replay_asciicast(
        cast,
        speed=speed,
        max_idle=max_idle,
        min_frame_ms=min_frame_ms,
        end_hold_ms=end_hold_ms,
        theme=theme,
        cols=cols,
        rows=rows,
    )
    resolved_title = title if title is not None else cast.header.title
    return frames_to_animated_svg(
        frames,
        theme=theme,
        font_size=font_size,
        line_height=line_height,
        font_family=font_family,
        padding=padding,
        window=window,
        title=resolved_title,
        border_radius=border_radius,
        loop=loop,
    )


__all__ = (
    'Asciicast',
    'AsciicastEvent',
    'AsciicastHeader',
    'TERMINAL_THEMES',
    'TerminalAnimationHandle',
    'TerminalCell',
    'TerminalFrame',
    'TerminalFrameContext',
    'TerminalTheme',
    'ansi256_to_hex',
    'ascii_grid_to_terminal_frame',
    'asciicast_to_svg',
    'create_terminal_animation',
    'diff_terminal_frames',
    'frames_to_animated_svg',
    'hex_to_rgb_tuple',
    'parse_asciicast',
    'prefers_plain_terminal_text',
    'prefers_reduced_terminal_motion',
    'replay_asciicast',
    'resolve_terminal_theme',
    'strip_ansi',
    'terminal_frame_to_ascii_grid',
    'terminal_frame_to_text',
    'text_frames_to_terminal_frames',
)
