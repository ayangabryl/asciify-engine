import type { GlyphFieldOptions } from '../field';
import { isDark, pickInk, prefersReduced, styleKeeper, type KitHandle, type KitOptions } from './core';
import { flowLockedAscii, type FlowLockedAsciiHandle, type FlowLockedAsciiOptions } from './flow-locked-ascii';
import { mountPageField, pageHandle, type PageField } from './page-field';

export interface AsciiVideoOptions extends KitOptions {
  /** A video URL, or a `<video>` element. Default the first `<video>` inside the element, which is hidden while the field draws it. */
  src?: string | HTMLVideoElement;
  /** Alias for `src`. */
  source?: string | HTMLVideoElement;
  /** Starts playing at once. Default true, or false when the visitor prefers reduced motion, which shows the first frame. */
  autoplay?: boolean;
  /** An image URL shown before the first frame is drawn, and in place of the video while it is paused under reduced motion. */
  poster?: string;
  /** The canvas's accessible name. Default `Video, drawn in characters`. */
  label?: string;
  /** Enable optical-flow glyph advection to cut temporal flicker on moving video & camera feeds. Default `false`. */
  flowLock?: boolean;
  /** Render in true source RGB color when `flowLock` is enabled. Default `true`. */
  color?: boolean;
}

export interface AsciiVideoHandle extends KitHandle<AsciiVideoOptions> {
  /** Plays when paused, pauses when playing; returns whether it now plays. */
  toggle(): boolean;
  readonly playing: boolean;
}

const COVER = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;pointer-events:none';
const isVideoEl = (v: unknown): v is HTMLVideoElement => typeof HTMLVideoElement !== 'undefined' && v instanceof HTMLVideoElement;

/**
 * A video drawn in characters, muted and looping, with play and pause. Without WebGL2 the video itself plays in the element,
 * with the poster until it starts.
 */
export function asciiVideo(element: HTMLElement, options: AsciiVideoOptions = {}): AsciiVideoHandle {
  const state = { current: { ...options } };
  const styles = styleKeeper();
  const added: Element[] = [];
  const inner = element.querySelector('video');
  const src = state.current.src ?? state.current.source ?? inner ?? null;
  const reduced = () => state.current.reducedMotion ?? prefersReduced();

  // Production Flow-Locked Video path: mounts optical-flow stabilized Optical ASCII directly on `<video>`!
  if (state.current.flowLock && src) {
    let vid: HTMLVideoElement;
    let ownsVideo = false;
    let destroyed = false;
    const disposeVideo = (el: HTMLVideoElement) => {
      try { el.pause?.(); } catch {}
      try { el.removeAttribute?.('src'); } catch {}
      try { el.load?.(); } catch {}
    };
    const bindVideo = (nextSrc: string | HTMLVideoElement): HTMLVideoElement => {
      if (isVideoEl(nextSrc)) {
        if (ownsVideo && vid) { disposeVideo(vid); vid.remove(); }
        ownsVideo = false;
        if (element.contains(nextSrc)) styles.set(nextSrc, 'opacity', '0');
        nextSrc.muted = true;
        nextSrc.loop = true;
        nextSrc.playsInline = true;
        return nextSrc;
      }
      if (ownsVideo && vid) {
        vid.src = nextSrc;
        return vid;
      }
      const created = document.createElement('video');
      created.src = nextSrc;
      created.crossOrigin = 'anonymous';
      created.muted = true;
      created.loop = true;
      created.playsInline = true;
      created.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;';
      element.appendChild(created);
      added.push(created);
      ownsVideo = true;
      return created;
    };
    vid = bindVideo(src);

    let playing = state.current.autoplay ?? !reduced();
    if (playing) void vid.play?.()?.catch?.(() => {});

    const flowHandle: FlowLockedAsciiHandle = flowLockedAscii(element, {
      source: vid,
      color: state.current.color ?? true,
      charset: state.current.charset,
      ink: pickInk(state.current.ink, isDark(element)),
      reducedMotion: state.current.reducedMotion,
      flowLock: true,
    });
    if (!playing) flowHandle.pause();

    return {
      get supported() { return !destroyed && flowHandle.supported; },
      field: null,
      get playing() { return playing; },
      toggle() {
        if (destroyed) return playing;
        if (playing) { playing = false; vid.pause?.(); flowHandle.pause(); }
        else { playing = true; void vid.play?.()?.catch?.(() => {}); flowHandle.play(); }
        return playing;
      },
      play() { if (destroyed) return; playing = true; void vid.play?.()?.catch?.(() => {}); flowHandle.play(); },
      pause() { if (destroyed) return; playing = false; vid.pause?.(); flowHandle.pause(); },
      update(next) {
        if (destroyed) return;
        Object.assign(state.current, next);
        const nextSrc = next.src !== undefined ? next.src : next.source;
        if (nextSrc !== undefined) {
          vid = bindVideo(nextSrc);
          if (playing) void vid.play?.()?.catch?.(() => {});
          flowHandle.setSource(vid);
        }
        const patch: Partial<FlowLockedAsciiOptions> = {};
        if (next.color !== undefined) patch.color = next.color;
        if (next.charset !== undefined) patch.charset = next.charset;
        if (next.ink !== undefined) patch.ink = pickInk(next.ink, isDark(element));
        if (next.flowLock !== undefined) patch.flowLock = next.flowLock;
        if (next.reducedMotion !== undefined) patch.reducedMotion = next.reducedMotion;
        if (Object.keys(patch).length) flowHandle.update(patch);
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        flowHandle.destroy();
        if (ownsVideo) disposeVideo(vid);
        added.forEach(el => el.remove());
        styles.restore();
      },
    };
  }
  const look = (): GlyphFieldOptions => ({
    mark: 'glyph', scene: 'none', charset: ' .:-=+*#%@', font: '"Geist", Arial, sans-serif', fontWeight: 500, cellSize: 6, cellAspect: 0.8, glyphScale: 0.8,
    color: state.current.color ? 'source' : 'ink', shade: 0, contrast: 1.25, levels: 'auto', fit: 'cover', focus: { x: 0.5, y: 0.5 }, hover: 'trail', trail: { strength: 0.9, radius: 0.35 },
    ...state.current.look,
  });

  let currentSrc = src;
  let page: PageField | null = null, mounts = 0;
  page = !src ? null : mountPageField({
    host: element,
    layer: 'over',
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    source: src,
    label: state.current.label ?? 'Video, drawn in characters',
    kit: state,
    ownPoster: true,
    reducedMotion: () => state.current.reducedMotion,
    onFail: () => { page = null; styles.restore(); fallback(); },
    // Released far off screen: the video rests and the poster holds the frame until the field draws again.
    onRelease: () => { drawn = false; syncPoster(); if (isVideoEl(currentSrc)) currentSrc.pause?.(); },
    onMount: () => {
      if (!mounts++) return;
      void page?.field.ready.then(() => { drawn = true; syncPoster(); });
      if (playing && isVideoEl(currentSrc)) void currentSrc.play?.()?.catch?.(() => {});
    },
  });
  if (page && isVideoEl(src)) {
    if (element.contains(src)) styles.set(src, 'opacity', '0');
    src.muted = true; src.loop = true; src.playsInline = true;
  }

  let poster: HTMLImageElement | null = null;
  if (state.current.poster && src) {
    poster = Object.assign(document.createElement('img'), { alt: '', decoding: 'async' });
    poster.className = 'ascii-video-poster';
    poster.setAttribute('aria-hidden', 'true');
    poster.style.cssText = `${COVER};transition:opacity 280ms cubic-bezier(.16, 1, .3, 1)`;
    poster.src = state.current.poster;
    if (getComputedStyle(element).position === 'static') styles.set(element, 'position', 'relative');
    element.appendChild(poster);
    added.push(poster);
  }
  let drawn = false;
  /** The poster shows until the first frame lands, and while a reduced-motion visitor has not pressed play. */
  const syncPoster = () => { if (poster) poster.style.opacity = page && drawn && (playing || !reduced()) ? '0' : '1'; };

  // Without the field the video itself plays in the element.
  let plain: HTMLVideoElement | null = null;
  let ownsPlain = false;
  let currentLabel = state.current.label;
  function fallback() {
    if (plain || !currentSrc) return;
    if (isVideoEl(currentSrc)) { plain = currentSrc; ownsPlain = false; }
    else {
      plain = document.createElement('video');
      plain.src = currentSrc;
      plain.style.cssText = COVER;
      plain.setAttribute('aria-label', state.current.label ?? 'Video');
      if (getComputedStyle(element).position === 'static') styles.set(element, 'position', 'relative');
      if (poster) element.insertBefore(plain, poster); else element.appendChild(plain);
      added.push(plain);
      ownsPlain = true;
    }
    if (state.current.poster && !plain.poster) plain.poster = state.current.poster;
    plain.muted = true; plain.loop = true; plain.playsInline = true;
    if (poster) poster.style.opacity = '0';
    if (playing) void plain.play?.()?.catch?.(() => {});
  }

  let playing = state.current.autoplay ?? !(page ? page.still() : reduced());
  if (!page) fallback();
  else {
    void page.field.ready.then(() => { drawn = true; if (!playing) page?.field.pause(); syncPoster(); });
    if (playing && isVideoEl(src)) void src.play?.()?.catch?.(() => {});
    syncPoster();
  }

  const h = pageHandle(() => page, state, next => {
    const nextSrc = next.src ?? next.source ?? inner ?? null;
    if (nextSrc !== currentSrc) {
      currentSrc = nextSrc;
      if (page) {
        if (isVideoEl(nextSrc)) {
          if (element.contains(nextSrc)) styles.set(nextSrc, 'opacity', '0');
          nextSrc.muted = true; nextSrc.loop = true; nextSrc.playsInline = true;
          if (playing) void nextSrc.play?.()?.catch?.(() => {});
        }
        void page.field.setSource(nextSrc);
      } else if (plain && typeof nextSrc === 'string') {
        plain.src = nextSrc;
        if (playing) void plain.play?.()?.catch?.(() => {});
      }
    }
    if (next.label !== currentLabel) {
      currentLabel = next.label;
      if (page) {
        const lbl = next.label ?? 'Video, drawn in characters';
        page.field.update({ label: lbl });
        if (lbl) {
          page.canvas.removeAttribute?.('aria-hidden');
          page.canvas.setAttribute?.('role', 'img');
          page.canvas.setAttribute?.('aria-label', lbl);
        } else {
          page.canvas.removeAttribute?.('role');
          page.canvas.removeAttribute?.('aria-label');
          page.canvas.setAttribute?.('aria-hidden', 'true');
        }
      } else if (plain && ownsPlain) {
        plain.setAttribute?.('aria-label', next.label ?? 'Video');
      }
    }
    // A new poster, such as the other theme's, swaps in place.
    if (poster && next.poster && poster.getAttribute('src') !== next.poster) poster.src = next.poster;
    if (plain && next.poster) plain.poster = next.poster;
  }, {
    toggle(): boolean { if (playing) h.pause(); else h.play(); return playing; },
    get playing() { return playing; },
  }, () => {
    if (plain) {
      try { plain.pause?.(); } catch {}
      if (ownsPlain) {
        try { plain.removeAttribute?.('src'); } catch {}
        try { plain.load?.(); } catch {}
      }
    }
    added.forEach(el => el.remove());
    styles.restore();
  });
  const play = h.play, pause = h.pause;
  h.play = () => {
    if (page && !h.supported) return;
    playing = true;
    if (page) play(); else void plain?.play?.()?.catch?.(() => {});
    syncPoster();
  };
  h.pause = () => {
    if (page && !h.supported) return;
    playing = false;
    if (page) pause(); else plain?.pause?.();
    syncPoster();
  };
  return h;
}
