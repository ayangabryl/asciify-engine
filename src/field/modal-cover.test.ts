import { afterEach, describe, expect, it, vi } from 'vitest';
import { coveredByModal, watchDialogClose, whenUncovered } from './field-gl';

type Box = { left: number; top: number; right: number; bottom: number };
const element = (box: Box, parent: { contains(n: unknown): boolean } | null = null) => ({ getBoundingClientRect: () => box, getRootNode() { return this; }, parent });
const dialog = (box: Box, children: unknown[] = []) => ({ getBoundingClientRect: () => box, contains: (n: unknown) => children.includes(n) });

function page(modals: unknown[]) {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  vi.stubGlobal('innerWidth', 400);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('document', {
    querySelectorAll: (selector: string) => (selector === 'dialog:modal' ? modals : []),
    addEventListener: (type: string, fn: (event: unknown) => void) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(fn); },
    removeEventListener: (type: string, fn: (event: unknown) => void) => listeners.get(type)?.delete(fn),
  });
  return listeners;
}
// The top modal is looked up once a frame; a new clock reading starts a new frame.
let clock = 0;
const nextFrame = () => { clock += 20; vi.spyOn(performance, 'now').mockReturnValue(clock); };

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('fields behind a modal dialog', () => {
  it('are covered by a full-screen modal, and not by none', () => {
    const card = element({ left: 20, top: 100, right: 380, bottom: 400 });
    page([]); nextFrame();
    expect(coveredByModal(card as unknown as Element)).toBe(false);
    page([dialog({ left: 0, top: 0, right: 400, bottom: 800 })]); nextFrame();
    expect(coveredByModal(card as unknown as Element)).toBe(true);
  });

  it('are not covered by a small modal that leaves them in view', () => {
    page([dialog({ left: 100, top: 300, right: 300, bottom: 500 })]); nextFrame();
    expect(coveredByModal(element({ left: 0, top: 0, right: 400, bottom: 800 }) as unknown as Element)).toBe(false);
  });

  it('count only the part on screen: a card running off the bottom is covered by a full-screen modal', () => {
    page([dialog({ left: 0, top: 0, right: 400, bottom: 800 })]); nextFrame();
    expect(coveredByModal(element({ left: 20, top: 600, right: 380, bottom: 1200 }) as unknown as Element)).toBe(true);
  });

  it('inside the dialog keep drawing', () => {
    const inner = element({ left: 20, top: 100, right: 380, bottom: 400 });
    page([dialog({ left: 0, top: 0, right: 400, bottom: 800 }, [inner])]); nextFrame();
    expect(coveredByModal(inner as unknown as Element)).toBe(false);
  });

  it('hear the dialog close once, and leave no listener behind', () => {
    const listeners = page([]);
    const woke = vi.fn();
    const stopA = watchDialogClose(woke), stopB = watchDialogClose(woke);
    expect(listeners.get('close')?.size).toBe(1);
    for (const fn of listeners.get('close')!) fn({});
    expect(woke).toHaveBeenCalledTimes(1);
    stopA(); stopB();
    expect(listeners.get('close')?.size).toBe(0);
  });

  it('start again when the dialog goes without a close event (removed, or its open attribute taken away)', () => {
    vi.useFakeTimers();
    const modals: unknown[] = [dialog({ left: 0, top: 0, right: 400, bottom: 800 })];
    page(modals);
    const card = { ...element({ left: 20, top: 100, right: 380, bottom: 400 }), isConnected: true };
    const woke = vi.fn();
    clock += 20; vi.spyOn(performance, 'now').mockImplementation(() => clock);
    whenUncovered(card as unknown as Element, woke);
    clock += 300; vi.advanceTimersByTime(300);
    expect(woke).not.toHaveBeenCalled();
    modals.length = 0;
    clock += 300; vi.advanceTimersByTime(300);
    expect(woke).toHaveBeenCalledTimes(1);
    clock += 1000; vi.advanceTimersByTime(1000);
    expect(woke).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
