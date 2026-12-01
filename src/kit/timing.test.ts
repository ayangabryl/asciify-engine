import { afterEach, describe, expect, it, vi } from 'vitest';
import { cubicBezier, drawFrame, easeFrom, easeOut, house, kitNow, type KitOptions, type PaintFrame } from './core';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('timing.ease', () => {
  it('reads functions, keywords, cubic-bezier and steps, and refuses the rest', () => {
    expect(easeFrom('linear')!(0.3)).toBeCloseTo(0.3);
    expect(easeFrom('ease-in')!(0.5)).toBeLessThan(0.5);
    expect(easeFrom('ease-out')!(0.5)).toBeGreaterThan(0.5);
    expect(easeFrom('cubic-bezier(0, 0, 1, 1)')!(0.4)).toBeCloseTo(0.4, 2);
    expect(easeFrom('steps(4)')!(0.3)).toBe(0.5);
    expect(easeFrom(t => t * t)!(0.5)).toBe(0.25);
    expect(easeFrom(() => NaN)!(0.5)).toBe(0.5);
    expect(easeFrom('wobble')).toBeNull();
    expect(easeFrom(undefined)).toBeNull();
    expect(cubicBezier(0.16, 1, 0.3, 1)(0.5)).toBeCloseTo(house(0.5), 6);
  });

  it('is the curve a component eases with while it draws, and only then', () => {
    const kit = { current: { timing: { ease: 'linear' } } as KitOptions };
    let inside = 0, insideOut = 0;
    drawFrame(kit, {} as PaintFrame, () => { inside = house(0.3); insideOut = easeOut(0.3); return false; });
    expect(inside).toBeCloseTo(0.3);
    expect(insideOut).toBeCloseTo(0.3);
    expect(house(0.3)).toBeGreaterThan(0.5);
  });
});

describe('timing.speed', () => {
  it('scales the component clock without jumps when it changes', () => {
    let real = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => real);
    const kit = { current: { timing: { speed: 0.5 } } as KitOptions };
    const a = kitNow(kit);
    real += 1000;
    const b = kitNow(kit);
    expect(b - a).toBeCloseTo(500);
    kit.current.timing = { speed: 2 };
    real += 1000;
    expect(kitNow(kit) - b).toBeCloseTo(2000);
    kit.current.timing = { speed: 0 };
    real += 1000;
    const held = kitNow(kit);
    real += 1000;
    expect(kitNow(kit)).toBe(held);
    expect(kitNow(undefined)).toBe(real);
  });
});

describe('draw', () => {
  it('wraps the component\'s own frame: paint it, change it, or skip it', () => {
    const own = vi.fn((frame: PaintFrame) => frame.now > 0);
    const frame = { now: 100 } as PaintFrame;
    expect(drawFrame({ current: {} }, frame, own)).toBe(true);
    const later = vi.fn((f: PaintFrame, draw: (f?: PaintFrame) => boolean) => draw({ ...f, now: -1 }));
    expect(drawFrame({ current: { draw: later } }, frame, own)).toBe(false);
    expect(own).toHaveBeenLastCalledWith({ now: -1 });
    own.mockClear();
    expect(drawFrame({ current: { draw: () => true } }, frame, own)).toBe(true);
    expect(own).not.toHaveBeenCalled();
  });
});
