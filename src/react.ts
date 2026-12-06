/**
 * asciify-engine/react: the kit and the glyph field in React. One hook mounts any kit function (or `background`, or
 * `mountGlyphField`) on an element, keeps its options in step with your props, and destroys it on unmount; StrictMode's
 * double mount and server rendering are both safe. React is a peer dependency of this entry only.
 *
 * ```tsx
 * import { useAsciify } from 'asciify-engine/react';
 * import { odometer } from 'asciify-engine/kit';
 *
 * function Price({ value }: { value: number }) {
 *   const [ref] = useAsciify(odometer, { value });
 *   return <span ref={ref} />;
 * }
 * ```
 */
import { createElement, forwardRef, useCallback, useEffect, useRef, useState, type ForwardedRef, type HTMLAttributes, type ReactElement, type Ref, type RefCallback } from 'react';

/** What a kit function returns: anything with `destroy()`, and usually `update()`. */
export interface AsciifyHandle {
  destroy(): void;
  update?(options: never): void;
}
/** A kit function, `background`, `mountGlyphField` (on a canvas), or your own: mounts on an element with options and returns a handle. */
export type AsciifyMount<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement> = (element: E, options: O) => H;

type Options = Record<string, unknown>;

/**
 * The binding the hook drives, without React: attach an element, set options as they change, detach. Functions in the
 * options (onChange, onSubmit …) are passed as stable wrappers that call the latest one, so a new callback each render
 * never remounts or re-updates the component.
 */
export function createAsciifyBinding<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(mount: AsciifyMount<O, H, E>, onHandle?: (handle: H | null) => void) {
  let element: E | null = null, handle: H | null = null;
  let latest: Options = {}, sent: Options = {};
  const wrappers = new Map<string, (...args: unknown[]) => unknown>();
  const wrap = (key: string) => {
    let fn = wrappers.get(key);
    if (!fn) wrappers.set(key, (fn = (...args: unknown[]) => (latest[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args)));
    return fn;
  };
  // What the component is given: plain values as they are, functions as their wrappers.
  const resolved = (from: Options) => {
    const out: Options = {};
    for (const [key, value] of Object.entries(from)) out[key] = typeof value === 'function' ? wrap(key) : value;
    return out;
  };
  const start = () => {
    if (!element || handle) return;
    sent = resolved(latest);
    handle = mount(element, sent as O);
    onHandle?.(handle);
  };
  const stop = () => {
    const was = handle;
    handle = null;
    if (was) { was.destroy(); onHandle?.(null); }
  };
  return {
    attach(next: E | null) {
      if (next === element) return;
      stop();
      element = next;
      start();
    },
    set(options: O | undefined) {
      latest = { ...((options ?? {}) as Options) };
      if (!handle) return;
      const next = resolved(latest), changed: Options = {};
      let any = false;
      for (const key of new Set([...Object.keys(next), ...Object.keys(sent)])) {
        if (!Object.is(next[key], sent[key])) { changed[key] = next[key]; any = true; }
      }
      sent = next;
      if (any) (handle.update as ((o: Options) => void) | undefined)?.(changed);
    },
    detach() { stop(); element = null; },
    get handle() { return handle; },
  };
}

/**
 * Mounts `mount` (a kit function such as `odometer`, `background`, `mountGlyphField` …) on the element the returned ref
 * is given. Options that change are sent through the handle's `update()`; a different element mounts again. The function is
 * read when the element mounts, so an inline arrow is fine; to switch to another component, give the element a new `key`.
 * Returns the ref and the handle (null until mounted, and on the server).
 */
export function useAsciify<O, H extends AsciifyHandle, E extends HTMLElement = HTMLElement>(mount: AsciifyMount<O, H, E>, options?: O): [RefCallback<E>, H | null] {
  const [element, setElement] = useState<E | null>(null);
  const [handle, setHandle] = useState<H | null>(null);
  const binding = useRef<ReturnType<typeof createAsciifyBinding<O, H, E>> | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const mounter = useRef(mount);
  mounter.current = mount;
  const ref = useCallback((node: E | null) => setElement(node), []);
  useEffect(() => {
    if (!element) return;
    const own = createAsciifyBinding<O, H, E>((el, o) => mounter.current(el, o), setHandle);
    binding.current = own;
    own.set(latest.current);
    own.attach(element);
    return () => { own.detach(); if (binding.current === own) binding.current = null; };
  }, [element]);
  useEffect(() => { binding.current?.set(options); });
  return [ref, handle];
}

export type AsciifyProps<O, H extends AsciifyHandle> = HTMLAttributes<HTMLElement> & {
  /** The kit function to mount, such as `background` or `odometer`. */
  mount: AsciifyMount<O, H>;
  options?: O;
  /** The element to render. Default `div`. */
  as?: keyof HTMLElementTagNameMap;
  /** Called with the handle once mounted, and with null when it goes. */
  onHandle?: (handle: H | null) => void;
};

function assign<T>(ref: Ref<T> | ForwardedRef<T> | undefined, value: T) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T }).current = value;
}

/**
 * An element with a kit component mounted on it: `<Asciify mount={background} options={{ preset: 'flow' }} className="hero">…</Asciify>`.
 * Your children stay ordinary HTML, read by screen readers and search engines as they are.
 */
export const Asciify = forwardRef(function Asciify<O, H extends AsciifyHandle>(
  { mount, options, as = 'div', onHandle, children, ...rest }: AsciifyProps<O, H>,
  forwarded: ForwardedRef<HTMLElement>,
) {
  const [ref, handle] = useAsciify(mount, options);
  const told = useRef(onHandle);
  told.current = onHandle;
  useEffect(() => { told.current?.(handle); }, [handle]);
  const both = useCallback((node: HTMLElement | null) => { ref(node); assign<HTMLElement | null>(forwarded as Ref<HTMLElement | null>, node); }, [ref, forwarded]);
  return createElement(as, { ...rest, ref: both }, children);
}) as <O, H extends AsciifyHandle>(props: AsciifyProps<O, H> & { ref?: Ref<HTMLElement> }) => ReactElement | null;
