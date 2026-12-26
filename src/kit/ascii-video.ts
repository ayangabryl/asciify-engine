import type { FieldSource, GlyphFieldOptions } from '../field';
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
  /** Called whenever the underlying playback state changes (including autoplay rejection or native play/pause). */
  onPlayChange?: (playing: boolean) => void;
}

export interface AsciiVideoHandle extends KitHandle<AsciiVideoOptions> {
  /** Plays when paused, pauses when playing; returns whether it now plays. */
  toggle(): boolean;
  readonly playing: boolean;
  /** The underlying `<video>` element when bound or owned, or `null`. */
  readonly video: HTMLVideoElement | null;
}

const COVER = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;pointer-events:none';
// Full-size near-zero opacity keeps WebKit / iOS Safari treating the video as visible in-viewport
// so inline autoplay & `requestVideoFrameCallback` never throttle, while remaining visually invisible behind the canvas.
const HIDDEN_VIDEO = `${COVER};opacity:0.001`;
const isVideoEl = (v: unknown): v is HTMLVideoElement => typeof HTMLVideoElement !== 'undefined' && v instanceof HTMLVideoElement;
const isVideoFrameReady = (v: HTMLVideoElement): boolean =>
  typeof v.readyState === 'number' && v.readyState >= 2 && (v.videoWidth ?? 0) > 0;
const isWebKit = (): boolean =>
  typeof navigator !== 'undefined' &&
  typeof navigator.userAgent === 'string' &&
  /AppleWebKit/i.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg|Android/i.test(navigator.userAgent);

/**
 * Configures every WebKit / iOS Safari inline autoplay attribute & property BEFORE `src` is assigned
 * so muted inline playback never stalls with `readyState === 0` or CORS tainting.
 */
function configureVideo(video: HTMLVideoElement, srcUrl?: string, wantAutoplay = false): void {
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute?.('muted', '');
  video.setAttribute?.('playsinline', '');
  video.setAttribute?.('webkit-playsinline', '');
  video.setAttribute?.('crossorigin', 'anonymous');
  if (wantAutoplay) {
    video.autoplay = true;
    video.setAttribute?.('autoplay', '');
  }
  if (srcUrl !== undefined && video.getAttribute?.('src') !== srcUrl) {
    video.src = srcUrl;
  }
}

function disposeVideo(el: HTMLVideoElement): void {
  try { el.pause?.(); } catch {}
  try { el.removeAttribute?.('src'); } catch {}
  try { el.load?.(); } catch {}
}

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
    let unbindFlowEvents = () => {};
    const wantInitialPlay = state.current.autoplay ?? !reduced();
    let playing = wantInitialPlay;

    const notifyFlow = (next: boolean) => {
      if (playing === next) return;
      playing = next;
      state.current.onPlayChange?.(next);
    };

    const bindFlowEvents = (el: HTMLVideoElement) => {
      unbindFlowEvents();
      const onPlay = () => { if (!destroyed) { notifyFlow(true); flowHandle?.play(); } };
      const onPause = () => {
        if (destroyed || (el.ended && el.loop)) return;
        notifyFlow(false);
        flowHandle?.pause();
      };
      el.addEventListener?.('play', onPlay);
      el.addEventListener?.('playing', onPlay);
      el.addEventListener?.('pause', onPause);
      el.addEventListener?.('ended', onPause);
      unbindFlowEvents = () => {
        el.removeEventListener?.('play', onPlay);
        el.removeEventListener?.('playing', onPlay);
        el.removeEventListener?.('pause', onPause);
        el.removeEventListener?.('ended', onPause);
      };
    };

    const attemptFlowPlay = (el: HTMLVideoElement) => {
      try {
        const p = el.play?.();
        if (p && typeof p.catch === 'function') {
          void p.catch(() => {
            if (destroyed || vid !== el) return;
            if (el.paused !== false) {
              notifyFlow(false);
              flowHandle?.pause();
            }
          });
        }
      } catch {
        if (!destroyed && vid === el && el.paused !== false) {
          notifyFlow(false);
          flowHandle?.pause();
        }
      }
    };

    const bindVideo = (nextSrc: string | HTMLVideoElement): HTMLVideoElement => {
      if (isVideoEl(nextSrc)) {
        if (ownsVideo && vid) { disposeVideo(vid); vid.remove(); }
        ownsVideo = false;
        if (element.contains(nextSrc)) styles.set(nextSrc, 'opacity', '0');
        configureVideo(nextSrc, undefined, playing);
        return nextSrc;
      }
      if (ownsVideo && vid) {
        configureVideo(vid, nextSrc, playing);
        return vid;
      }
      const created = document.createElement('video');
      configureVideo(created, nextSrc, playing);
      created.setAttribute?.('aria-hidden', 'true');
      created.tabIndex = -1;
      created.style.cssText = HIDDEN_VIDEO;
      if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
        styles.set(element, 'position', 'relative');
      }
      element.appendChild(created);
      added.push(created);
      ownsVideo = true;
      return created;
    };
    vid = bindVideo(src);

    const flowHandle: FlowLockedAsciiHandle = flowLockedAscii(element, {
      source: vid,
      color: state.current.color ?? true,
      charset: state.current.charset,
      ink: pickInk(state.current.ink, isDark(element)),
      reducedMotion: state.current.reducedMotion,
      flowLock: true,
    });
    bindFlowEvents(vid);
    if (playing) attemptFlowPlay(vid);
    else flowHandle.pause();

    return {
      get supported() { return !destroyed && flowHandle.supported; },
      field: null,
      get playing() { return playing; },
      get video() { return destroyed ? null : vid; },
      toggle() {
        if (destroyed) return playing;
        if (playing) {
          playing = false;
          vid.pause?.();
          flowHandle.pause();
          state.current.onPlayChange?.(false);
        } else {
          playing = true;
          vid.muted = true;
          vid.playsInline = true;
          attemptFlowPlay(vid);
          flowHandle.play();
          state.current.onPlayChange?.(true);
        }
        return playing;
      },
      play() {
        if (destroyed) return;
        playing = true;
        vid.muted = true;
        vid.playsInline = true;
        attemptFlowPlay(vid);
        flowHandle.play();
        state.current.onPlayChange?.(true);
      },
      pause() {
        if (destroyed) return;
        playing = false;
        vid.pause?.();
        flowHandle.pause();
        state.current.onPlayChange?.(false);
      },
      update(next) {
        if (destroyed) return;
        Object.assign(state.current, next);
        const nextSrc = next.src !== undefined ? next.src : next.source;
        if (nextSrc !== undefined) {
          vid = bindVideo(nextSrc);
          bindFlowEvents(vid);
          if (playing) attemptFlowPlay(vid);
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
        unbindFlowEvents();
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
  let destroyed = false;
  let released = false;
  let drawn = false;
  let videoSwapped = false;
  let activeVideo: HTMLVideoElement | null = null;
  let ownsVideo = false;
  let unbindVideoEvents = () => {};
  let playing = state.current.autoplay ?? !reduced();

  let poster: HTMLImageElement | null = null;
  if (state.current.poster && src) {
    poster = Object.assign(document.createElement('img'), { alt: '', decoding: 'async' });
    poster.crossOrigin = 'anonymous';
    poster.className = 'ascii-video-poster';
    poster.setAttribute('aria-hidden', 'true');
    poster.style.cssText = `${COVER};transition:opacity 280ms cubic-bezier(.16, 1, .3, 1)`;
    poster.src = state.current.poster;
  }

  const ensurePositioned = () => {
    if (typeof getComputedStyle === 'function' && getComputedStyle(element).position === 'static') {
      styles.set(element, 'position', 'relative');
    }
  };

  const createOwnedVideo = (url: string, wantPlay: boolean): HTMLVideoElement => {
    const v = document.createElement('video');
    configureVideo(v, url, wantPlay);
    v.setAttribute?.('aria-hidden', 'true');
    v.tabIndex = -1;
    v.style.cssText = HIDDEN_VIDEO;
    return v;
  };

  const attachOwnedVideo = (v: HTMLVideoElement, before?: Element | null) => {
    ensurePositioned();
    if (before && before.parentElement === element) element.insertBefore(v, before);
    else element.appendChild(v);
    if (!added.includes(v)) added.push(v);
  };

  const releaseOwnedVideo = () => {
    unbindVideoEvents();
    if (ownsVideo && activeVideo) {
      disposeVideo(activeVideo);
      activeVideo.remove();
    }
    activeVideo = null;
    ownsVideo = false;
    videoSwapped = false;
  };

  // Feed the poster into GlyphField on Frame 0 whenever available and the video has not decoded yet,
  // so visitors (especially on iOS Safari / Low Power Mode) immediately see live ASCII glyphs instead of a raw photo.
  let initialSource: FieldSource | null = null;
  let precreatedVideo: HTMLVideoElement | null = null;
  if (src) {
    if (isVideoEl(src)) {
      configureVideo(src, undefined, playing);
      initialSource = poster && !isVideoFrameReady(src) ? poster : src;
    } else if (poster) {
      initialSource = poster;
    } else if (isWebKit()) {
      precreatedVideo = createOwnedVideo(src, playing);
      initialSource = precreatedVideo;
    } else {
      initialSource = src;
    }
  }

  const syncPoster = () => {
    if (poster) poster.style.opacity = page && drawn && (playing || !reduced()) ? '0' : '1';
  };

  const notifyPlay = (next: boolean) => {
    if (playing === next) return;
    playing = next;
    state.current.onPlayChange?.(next);
  };

  const attemptPlay = (video: HTMLVideoElement) => {
    try {
      const p = video.play?.();
      if (p && typeof p.catch === 'function') {
        void p.catch(() => {
          if (destroyed || released || activeVideo !== video) return;
          if (video.paused !== false) {
            notifyPlay(false);
            page?.field.pause();
            syncPoster();
          }
        });
      }
    } catch {
      if (!destroyed && !released && activeVideo === video && video.paused !== false) {
        notifyPlay(false);
        page?.field.pause();
        syncPoster();
      }
    }
  };

  const trySwapToVideo = () => {
    if (destroyed || !page || !activeVideo || videoSwapped) return;
    if (!isVideoFrameReady(activeVideo)) return;
    const vid = activeVideo;
    videoSwapped = true;
    void page.field.setSource(vid).then(() => {
      if (destroyed || !page || activeVideo !== vid) return;
      drawn = true;
      if (playing && vid.paused !== true) page.field.play();
      else {
        page.field.pause();
        page.field.redraw();
      }
      syncPoster();
    });
  };

  const bindVideoEvents = (video: HTMLVideoElement) => {
    unbindVideoEvents();
    const onFrameReady = () => { trySwapToVideo(); };
    const onPlay = () => {
      if (destroyed || released || activeVideo !== video) return;
      notifyPlay(true);
      trySwapToVideo();
      page?.field.play();
      syncPoster();
    };
    const onPause = () => {
      if (destroyed || released || activeVideo !== video) return;
      if (video.ended && video.loop) return;
      notifyPlay(false);
      page?.field.pause();
      syncPoster();
    };
    video.addEventListener?.('loadeddata', onFrameReady);
    video.addEventListener?.('canplay', onFrameReady);
    video.addEventListener?.('playing', onPlay);
    video.addEventListener?.('timeupdate', onFrameReady);
    video.addEventListener?.('play', onPlay);
    video.addEventListener?.('pause', onPause);
    video.addEventListener?.('ended', onPause);
    unbindVideoEvents = () => {
      video.removeEventListener?.('loadeddata', onFrameReady);
      video.removeEventListener?.('canplay', onFrameReady);
      video.removeEventListener?.('playing', onPlay);
      video.removeEventListener?.('timeupdate', onFrameReady);
      video.removeEventListener?.('play', onPlay);
      video.removeEventListener?.('pause', onPause);
      video.removeEventListener?.('ended', onPause);
    };
  };

  let page: PageField | null = null, mounts = 0;
  page = !src ? null : mountPageField({
    host: element,
    layer: 'over',
    look,
    ink: () => state.current.ink ?? '--ascii-ink-strong',
    source: initialSource,
    label: state.current.label ?? 'Video, drawn in characters',
    kit: state,
    ownPoster: true,
    reducedMotion: () => state.current.reducedMotion,
    onFail: () => {
      page = null;
      releaseOwnedVideo();
      styles.restore();
      fallback();
    },
    // Released far off screen: the video rests and the poster holds the frame until the field draws again.
    onRelease: () => {
      released = true;
      drawn = false;
      syncPoster();
      activeVideo?.pause?.();
    },
    onMount: () => {
      released = false;
      if (!mounts++) return;
      void page?.field.ready.then(() => { drawn = true; syncPoster(); });
      if (playing && activeVideo) attemptPlay(activeVideo);
    },
  });

  if (page && src) {
    if (isVideoEl(src)) {
      if (element.contains(src)) styles.set(src, 'opacity', '0');
      configureVideo(src, undefined, playing);
      activeVideo = src;
      ownsVideo = false;
      videoSwapped = initialSource === src;
    } else if (precreatedVideo) {
      activeVideo = precreatedVideo;
      ownsVideo = true;
      videoSwapped = true;
      attachOwnedVideo(precreatedVideo, page.canvas);
    } else if (poster) {
      activeVideo = createOwnedVideo(src, playing);
      ownsVideo = true;
      videoSwapped = false;
      attachOwnedVideo(activeVideo, page.canvas);
    }
    if (activeVideo) bindVideoEvents(activeVideo);
  } else if (precreatedVideo) {
    disposeVideo(precreatedVideo);
    precreatedVideo = null;
  }

  if (poster) {
    ensurePositioned();
    element.appendChild(poster);
    added.push(poster);
  }

  // Without the field the video itself plays in the element.
  let plain: HTMLVideoElement | null = null;
  let ownsPlain = false;
  let currentLabel = state.current.label;
  function fallback() {
    if (plain || !currentSrc) return;
    if (isVideoEl(currentSrc)) { plain = currentSrc; ownsPlain = false; }
    else {
      plain = document.createElement('video');
      configureVideo(plain, currentSrc, playing);
      plain.style.cssText = COVER;
      plain.setAttribute('aria-label', state.current.label ?? 'Video');
      ensurePositioned();
      if (poster) element.insertBefore(plain, poster); else element.appendChild(plain);
      added.push(plain);
      ownsPlain = true;
    }
    if (state.current.poster && !plain.poster) plain.poster = state.current.poster;
    configureVideo(plain, undefined, playing);
    if (poster) poster.style.opacity = '0';
    if (playing) void plain.play?.()?.catch?.(() => {});
  }

  playing = state.current.autoplay ?? !(page ? page.still() : reduced());
  if (!page) fallback();
  else {
    void page.field.ready.then(() => {
      if (destroyed) return;
      drawn = true;
      if (!playing) page?.field.pause();
      syncPoster();
    });
    if (activeVideo) {
      if (playing) attemptPlay(activeVideo);
      trySwapToVideo();
    }
    syncPoster();
  }

  const h = pageHandle(() => page, state, next => {
    const nextSrc = next.src ?? next.source ?? inner ?? null;
    if (nextSrc !== currentSrc) {
      currentSrc = nextSrc;
      if (page) {
        releaseOwnedVideo();
        if (isVideoEl(nextSrc)) {
          if (element.contains(nextSrc)) styles.set(nextSrc, 'opacity', '0');
          configureVideo(nextSrc, undefined, playing);
          activeVideo = nextSrc;
          ownsVideo = false;
          bindVideoEvents(nextSrc);
          if (poster && !isVideoFrameReady(nextSrc)) {
            videoSwapped = false;
            void page.field.setSource(poster);
          } else {
            videoSwapped = true;
            void page.field.setSource(nextSrc);
          }
          if (playing) attemptPlay(nextSrc);
          trySwapToVideo();
        } else if (typeof nextSrc === 'string') {
          if (poster || isWebKit()) {
            activeVideo = createOwnedVideo(nextSrc, playing);
            ownsVideo = true;
            attachOwnedVideo(activeVideo, page.canvas);
            bindVideoEvents(activeVideo);
            if (poster) {
              videoSwapped = false;
              void page.field.setSource(poster);
            } else {
              videoSwapped = true;
              void page.field.setSource(activeVideo);
            }
            if (playing) attemptPlay(activeVideo);
            trySwapToVideo();
          } else {
            void page.field.setSource(nextSrc);
          }
        } else {
          void page.field.setSource(null);
        }
      } else if (plain && typeof nextSrc === 'string') {
        configureVideo(plain, nextSrc, playing);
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
    if (poster && next.poster && poster.getAttribute('src') !== next.poster) {
      poster.src = next.poster;
      if (page && !videoSwapped) void page.field.setSource(poster);
    }
    if (plain && next.poster) plain.poster = next.poster;
  }, {
    toggle(): boolean { if (playing) h.pause(); else h.play(); return playing; },
    get playing() { return playing; },
    get video() { return destroyed ? null : activeVideo ?? plain; },
  }, () => {
    destroyed = true;
    releaseOwnedVideo();
    if (plain) {
      try { plain.pause?.(); } catch {}
      if (ownsPlain) disposeVideo(plain);
    }
    added.forEach(el => el.remove());
    styles.restore();
  });
  const play = h.play, pause = h.pause, baseUpdate = h.update;
  h.play = () => {
    if (destroyed || (page && !h.supported)) return;
    notifyPlay(true);
    if (activeVideo) {
      // Call video.play() synchronously inside the user-gesture stack so iOS Safari unlocks playback.
      activeVideo.muted = true;
      activeVideo.defaultMuted = true;
      activeVideo.playsInline = true;
      if (activeVideo.error) {
        try { activeVideo.load?.(); } catch {}
      }
      if (activeVideo.paused !== false) attemptPlay(activeVideo);
      trySwapToVideo();
    } else if (page && typeof currentSrc === 'string' && !drawn) {
      // Emergency recovery if a string-delegated video stalled before first frame.
      activeVideo = createOwnedVideo(currentSrc, true);
      ownsVideo = true;
      attachOwnedVideo(activeVideo, page.canvas);
      bindVideoEvents(activeVideo);
      if (activeVideo.paused !== false) attemptPlay(activeVideo);
      trySwapToVideo();
    }
    if (page) play(); else if (plain) void plain.play?.()?.catch?.(() => {});
    syncPoster();
  };
  h.pause = () => {
    if (destroyed || (page && !h.supported)) return;
    notifyPlay(false);
    if (activeVideo) {
      try { activeVideo.pause?.(); } catch {}
    }
    if (page) pause(); else plain?.pause?.();
    syncPoster();
  };
  h.update = (next) => {
    baseUpdate(next);
    // Guarantee an immediate redraw when switching mark/ink/look while paused (e.g. Low Power Mode).
    if (!destroyed && page && !playing) page.field.redraw();
  };
  return h;
}
