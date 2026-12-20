import { describe, expect, it } from 'vitest';
import {
  Asciify,
  AsciiBackground,
  AsciiField,
  AsciiHero,
  createAsciifyBinding,
  createAsciifyComponent,
  useAsciiBackground,
  useAsciiField,
  useAsciify,
} from './react';

describe('asciify-engine/react exports', () => {
  it('exposes hooks, low-level bindings, factory, and drop-in components without touching DOM on import', () => {
    expect(typeof useAsciify).toBe('function');
    expect(typeof useAsciiBackground).toBe('function');
    expect(typeof useAsciiField).toBe('function');
    expect(typeof createAsciifyBinding).toBe('function');
    expect(typeof createAsciifyComponent).toBe('function');
    expect(Asciify).toBeTruthy();
    expect(AsciiBackground).toBeTruthy();
    expect(AsciiField).toBeTruthy();
    expect(AsciiHero).toBeTruthy();
  });

  it('createAsciifyBinding forwards updates and wraps callbacks stably', () => {
    let mountedWith: Record<string, unknown> | null = null;
    const updates: Record<string, unknown>[] = [];
    let destroyed = false;
    const binding = createAsciifyBinding<{ value: number; onTick?: (v: number) => void }, { destroy(): void; update(o: Record<string, unknown>): void }>((_el, o) => {
      mountedWith = o as Record<string, unknown>;
      return {
        update(next) { updates.push(next); },
        destroy() { destroyed = true; },
      };
    });
    const el = {} as HTMLElement;
    let seen = 0;
    binding.set({ value: 1, onTick: v => { seen = v; } });
    binding.attach(el);
    expect(mountedWith).toBeTruthy();
    expect((mountedWith as unknown as { value: number }).value).toBe(1);
    // Changing only callback identity must NOT trigger update()
    binding.set({ value: 1, onTick: v => { seen = v * 2; } });
    expect(updates).toHaveLength(0);
    // Calling the wrapped callback hits the latest closure!
    (mountedWith as unknown as { onTick(v: number): void }).onTick(5);
    expect(seen).toBe(10);
    // Changing value DOES trigger update()
    binding.set({ value: 2, onTick: v => { seen = v * 2; } });
    expect(updates).toEqual([{ value: 2 }]);
    binding.detach();
    expect(destroyed).toBe(true);
  });
});
