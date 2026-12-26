/**
 * Turnkey React hero using `<AsciiHero>`, `preloadBackground`, and `useAsciiBackground`
 * from `asciify-engine/react` (v5.4.0).
 *
 * Equivalent JSX in a `.tsx` file:
 * ```tsx
 * <AsciiHero
 *   preset="shaderArcs"
 *   finish="hybrid"
 *   palette="thermal-violet"
 *   hover="liquid-glass"
 *   click="gold-bloom"
 *   autoClear
 *   style={{ minHeight: '80vh', display: 'grid', placeItems: 'center' }}
 * >
 *   <h1>Living type behind every pixel.</h1>
 * </AsciiHero>
 * ```
 */
import { createElement, type ReactElement } from 'react';
import {
  AsciiHero,
  preloadBackground,
  useAsciiBackground,
  type AsciiHeroProps,
} from 'asciify-engine/react';

export interface LandingHeroProps {
  title: string;
  subtitle?: string;
  preset?: AsciiHeroProps['preset'];
  finish?: AsciiHeroProps['finish'];
  palette?: AsciiHeroProps['palette'];
  /** Optional deterministic frame/fps for Remotion or headless screenshot capture. */
  frame?: number;
  fps?: number;
  seed?: number;
}

/** Preload a string preset name ahead of Frame 0 (e.g. inside Remotion `delayRender`). */
export function warmLandingHero(preset: AsciiHeroProps['preset'] = 'shaderArcs') {
  return typeof preset === 'string' ? preloadBackground(preset) : Promise.resolve(preset);
}

/** Drop-in `<AsciiHero>` section with automatic headline clear-zone protection. */
export function LandingHero({
  title,
  subtitle,
  preset = 'shaderArcs',
  finish = 'hybrid',
  palette = 'thermal-violet',
  frame,
  fps,
  seed,
}: LandingHeroProps): ReactElement {
  return createElement(
    AsciiHero,
    {
      preset,
      finish,
      palette,
      hover: 'liquid-glass',
      click: 'gold-bloom',
      autoClear: true,
      frame,
      fps,
      seed,
      style: { minHeight: '80vh', display: 'grid', placeItems: 'center', padding: '4rem 1.5rem' },
    },
    createElement(
      'div',
      { style: { textAlign: 'center', maxWidth: '42rem' } },
      createElement('h1', null, title),
      subtitle ? createElement('p', null, subtitle) : null,
    ),
  );
}

/** Hook-based variant when you own the host element directly. */
export function useQuietSectionBackground() {
  return useAsciiBackground<HTMLDivElement>({
    preset: 'swell',
    ink: '--ascii-ink',
    hover: false,
    click: false,
    opacity: 0.65,
  });
}
