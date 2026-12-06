import { describe, expect, it, vi } from 'vitest';
import { createAsciifyBinding } from './react';

const fakeMount = () => {
  const made: { element: unknown; options: Record<string, unknown>; update: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }[] = [];
  const mount = vi.fn((element: HTMLElement, options: Record<string, unknown>) => {
    const handle = { element, options, update: vi.fn(), destroy: vi.fn() };
    made.push(handle);
    return handle;
  });
  return { mount, made };
};
const el = (name: string) => ({ name }) as unknown as HTMLElement;

describe('asciify-engine/react binding', () => {
  it('mounts on attach with the options set, and destroys on detach', () => {
    const { mount, made } = fakeMount();
    const seen: unknown[] = [];
    const b = createAsciifyBinding(mount, h => seen.push(h));
    b.set({ value: 1 });
    expect(mount).not.toHaveBeenCalled();
    b.attach(el('a'));
    expect(made[0].options).toEqual({ value: 1 });
    b.detach();
    expect(made[0].destroy).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([made[0], null]);
  });

  it('sends only what changed through update()', () => {
    const { mount, made } = fakeMount();
    const b = createAsciifyBinding(mount);
    b.set({ value: 1, label: 'x' });
    b.attach(el('a'));
    b.set({ value: 1, label: 'x' });
    expect(made[0].update).not.toHaveBeenCalled();
    b.set({ value: 2, label: 'x' });
    expect(made[0].update).toHaveBeenCalledWith({ value: 2 });
    b.set({ value: 2 });
    expect(made[0].update).toHaveBeenLastCalledWith({ label: undefined });
  });

  it('passes callbacks as stable wrappers that call the latest one', () => {
    const { mount, made } = fakeMount();
    const b = createAsciifyBinding(mount);
    const first = vi.fn(), second = vi.fn();
    b.set({ onChange: first });
    b.attach(el('a'));
    b.set({ onChange: second });
    expect(made[0].update).not.toHaveBeenCalled();
    (made[0].options.onChange as (v: number) => void)(5);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(5);
  });

  it('mounts again on a new element, destroying the old one first', () => {
    const { mount, made } = fakeMount();
    const b = createAsciifyBinding(mount);
    b.attach(el('a'));
    b.attach(el('b'));
    expect(made[0].destroy).toHaveBeenCalledTimes(1);
    expect(made[1].element).toEqual({ name: 'b' });
    b.attach(null);
    expect(made[1].destroy).toHaveBeenCalledTimes(1);
    expect(mount).toHaveBeenCalledTimes(2);
  });
});
