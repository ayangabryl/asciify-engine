import type { BackgroundHandle } from './background';
import { mountBackground, type BackgroundConfig, type BackgroundSource, type ConfiguredBackground } from './background-config';

/**
 * `<asciify-background>`: a kit background as an HTML element, for any framework or none (React 19, Vue, Svelte, Astro,
 * Angular, a CMS template, plain HTML). Defined only when asked, with `defineAsciifyBackground()`, so importing does nothing
 * and server rendering is safe: before it is defined, and without WebGL2, it is a plain block holding its children.
 *
 * ```html
 * <asciify-background preset="halo" palette="--brand" speed="0.8" clear="h1" clear-shape="text">
 *   <h1>Ship faster</h1>
 * </asciify-background>
 * ```
 *
 * Every attribute is a `BackgroundConfig` key in kebab case (`cell-size` is `cellSize`); `palette-light` and `palette-dark`
 * set an ink per ground, `look` takes JSON, and `config` takes a whole config as JSON (single attributes win over it). The
 * `config` property sets one as an object and wins over both. The background draws under the element's own children.
 */
export interface AsciifyBackgroundElement extends HTMLElement {
  /** A config set as a property, merged over the attributes. Reading it gives what was set, not the attributes. */
  config: Partial<BackgroundConfig> | null;
  /** Your own presets by id, for `preset="yours"`. Set it before the element connects, or it mounts again. */
  presets: Record<string, BackgroundSource> | null;
  /** The mounted background, or null before it mounts and after the element leaves the page. */
  readonly handle: BackgroundHandle | null;
  /** What was dropped from the config on screen. Also sent as an `issues` event (`event.detail`). */
  readonly issues: readonly string[];
  /** Resolves true once the background is on screen, false when it cannot draw. A `ready` event follows a true. */
  readonly ready: Promise<boolean>;
  play(): void;
  pause(): void;
}

const NUMBERS = new Set(['speed', 'cellSize', 'fontWeight', 'opacity', 'dither', 'clearPadding', 'clearSoftness', 'clearStrength', 'brightness', 'contrast', 'gamma', 'saturation', 'vignette', 'time', 'frame', 'fps', 'seed']);
const BOOLEANS = new Set(['lazy', 'reducedMotion', 'cpuFallback', 'depth', 'invert', 'globalLook', 'allowSoftware']);
const TEXTS = new Set(['preset', 'accent', 'color', 'ink', 'charset', 'font', 'text', 'poster', 'mark', 'texture', 'finish', 'surface', 'scope', 'sample', 'glyphOrder', 'clearShape']);
const ATTRIBUTES = ['config', 'palette', 'palette-light', 'palette-dark', 'cursor', 'hover', 'hover-options', 'tap', 'click', 'click-options', 'post', 'audio', 'clear', 'look',
  ...[...NUMBERS, ...BOOLEANS, ...TEXTS].map(key => key.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`))];

const camel = (name: string) => name.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
const flag = (value: string) => value.trim() === '' || value.trim() === 'true' ? true : value.trim() === 'false' ? false : value;
const json = (value: string): unknown => { try { return JSON.parse(value); } catch { return value; } };

/** The config an element's attributes ask for, unchecked (`mountBackground` checks it). @internal */
export function backgroundConfigFromAttributes(element: Element): Record<string, unknown> {
  const base = element.getAttribute('config');
  const parsed = base ? json(base) : null;
  const out: Record<string, unknown> = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...(parsed as object) } : {};
  const light = element.getAttribute('palette-light'), dark = element.getAttribute('palette-dark');
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (value === null || name === 'config' || name === 'palette-light' || name === 'palette-dark') continue;
    const key = camel(name);
    if (NUMBERS.has(key)) out[key] = value;
    else if (BOOLEANS.has(key) || key === 'cursor' || key === 'hover' || key === 'tap' || key === 'click') out[key] = flag(value);
    else if (key === 'clear') out.clear = value.trim() === 'false' ? false : value;
    else if (key === 'look' || key === 'post' || key === 'hoverOptions' || key === 'clickOptions') out[key] = json(value);
    else if (key === 'audio') out.audio = value.trim() === 'false' ? false : /^\s*\{/.test(value) ? json(value) : value;
    else if (key === 'palette') out.palette = /^\s*[\[{]/.test(value) ? json(value) : value;
    else out[key] = value;
  }
  if (light !== null || dark !== null) {
    const one = typeof out.palette === 'string' ? out.palette : undefined, both = out.palette && typeof out.palette === 'object' ? out.palette as { light?: string; dark?: string } : {};
    out.palette = { light: light ?? both.light ?? one, dark: dark ?? both.dark ?? one };
  }
  return out;
}

/**
 * Registers `<asciify-background>` (or `tag`) with the page's custom elements. Safe to call more than once and where there
 * is no DOM (it returns false there). Returns true once the element is defined.
 */
export function defineAsciifyBackground(tag = 'asciify-background'): boolean {
  if (typeof window === 'undefined' || typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') return false;
  if (customElements.get(tag)) return true;

  class AsciifyBackground extends HTMLElement implements AsciifyBackgroundElement {
    static observedAttributes = ATTRIBUTES;
    #mounted: ConfiguredBackground | null = null;
    #config: Partial<BackgroundConfig> | null = null;
    #presets: Record<string, BackgroundSource> | null = null;
    #pending = false;
    #paused = false;
    #block = false;
    #ready: { promise: Promise<boolean>; resolve: (drawn: boolean) => void };

    constructor() {
      super();
      this.#ready = this.#deferred();
    }

    #deferred() {
      let resolve!: (drawn: boolean) => void;
      return { promise: new Promise<boolean>(r => { resolve = r; }), resolve };
    }

    get handle() { return this.#mounted?.handle ?? null; }
    get issues() { return this.#mounted?.issues ?? []; }
    get ready() { return this.#ready.promise; }
    get config() { return this.#config; }
    set config(value: Partial<BackgroundConfig> | null) { this.#config = value ?? null; this.#sync(); }
    get presets() { return this.#presets; }
    set presets(value: Record<string, BackgroundSource> | null) {
      this.#presets = value ?? null;
      if (this.#mounted) this.#unmount();
      this.#sync();
    }
    play() { this.#paused = false; this.#mounted?.play(); }
    pause() { this.#paused = true; this.#mounted?.pause(); }

    connectedCallback() {
      // Properties set before the element was defined shadow the accessors: take them over.
      for (const name of ['config', 'presets'] as const) {
        if (!Object.prototype.hasOwnProperty.call(this, name)) continue;
        const value = (this as unknown as Record<string, unknown>)[name];
        delete (this as unknown as Record<string, unknown>)[name];
        (this as unknown as Record<string, unknown>)[name] = value;
      }
      // A custom element is inline by default, which has no box for a background. Set through the CSSOM, so a strict CSP allows it.
      if (!this.#block && getComputedStyle(this).display === 'inline') { this.style.display = 'block'; this.#block = true; }
      this.#sync();
    }

    disconnectedCallback() {
      // Moved within the page: connected again in the same task, so the background stays.
      queueMicrotask(() => { if (!this.isConnected) this.#unmount(); });
    }

    attributeChangedCallback() { this.#sync(); }

    #want(): Record<string, unknown> { return { ...backgroundConfigFromAttributes(this), ...this.#config }; }

    // Attribute and property changes, gathered into one update a microtask later.
    #sync() {
      if (this.#pending || !this.isConnected) return;
      this.#pending = true;
      queueMicrotask(() => {
        this.#pending = false;
        if (!this.isConnected) return;
        const want = this.#want();
        if (!this.#mounted) {
          if (!want.preset) return;
          this.#mounted = mountBackground(this, want, {
            presets: this.#presets ?? undefined,
            onIssues: issues => this.dispatchEvent(new CustomEvent('issues', { detail: issues })),
          });
          if (this.#paused) this.#mounted.pause();
          this.#settle(this.#mounted, this.#mounted.ready);
        } else this.#settle(this.#mounted, this.#mounted.set(want));
      });
    }

    #settle(mounted: ConfiguredBackground, drawn: Promise<boolean>) {
      void drawn.then(ok => {
        // A later config or an unmount has taken over: its own settle answers.
        if (this.#mounted !== mounted || mounted.ready !== drawn) return;
        this.#ready.resolve(ok);
        if (ok) this.dispatchEvent(new Event('ready'));
      });
    }

    #unmount() {
      this.#mounted?.destroy();
      this.#mounted = null;
      this.#ready.resolve(false);
      this.#ready = this.#deferred();
    }
  }

  customElements.define(tag, AsciifyBackground);
  return true;
}
