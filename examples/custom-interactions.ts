/**
 * Custom zero-GLSL & GLSL hovers, clicks, and stateful 2D Canvas `paint()` backgrounds
 * using `defineHover`, `defineClick`, `defineBackground`, and `background` (v5.4.0).
 *
 * Inherited automatically: HiDPI scaling, clear zones, prefers-reduced-motion,
 * all 11 Retina & luxury finishes, all 23 GPU marks (incl. 2×4 `braille` & `octant`),
 * unified `PALETTES`, and deterministic video clocks.
 */
import {
  background,
  defineBackground,
  defineClick,
  defineHover,
  type BackgroundHandle,
} from 'asciify-engine/backgrounds';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/** Declarative zero-GLSL hover & click reusable across all 25 presets and custom backgrounds. */
export const brandVortexHover = defineHover({
  name: 'brand-vortex',
  mode: 'vortex',
  radius: 0.26,
  strength: 0.9,
  color: '#38bdf8',
  tint: 0.55,
});

export const brandPrismClick = defineClick({
  name: 'brand-prism',
  mode: 'prism',
  speed: 1.15,
  strength: 1.0,
  color: '#f472b6',
  tint: 0.75,
});

/** Ergonomic per-click GLSL (runs inside the automatic 4-click slot loop). */
export const brandHaloClick = defineClick({
  name: 'brand-halo-click',
  params: { speed: 0.7, width: 0.05 },
  onClick: `
    float x = (clickDist - clickAge * params.speed) / max(params.width, 1e-3);
    float crest = exp(-x * x) * clickFade;
    tone = clamp(tone + crest * 0.85, 0.0, 1.0);
    ink = vec3(0.45, 0.82, 1.0);
    inkAmount = max(inkAmount, crest * 0.7);
  `,
});

/** Mount a stateful particle-ink background upgraded to GPU `hybrid` finish + 2×4 `octant` marks. */
export function mountParticleInkHero(
  host: HTMLElement,
  clearEl?: HTMLElement,
): BackgroundHandle {
  const sparks: Spark[] = [];

  const particleInk = defineBackground({
    id: 'particle-ink',
    name: 'Particle Ink',
    description: 'Persistent ink trails and click particle bursts on the GPU.',
    paint(ctx, { width, height, dt, pointer }) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
      ctx.fillRect(0, 0, width, height);

      if (pointer.active) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(pointer.x * width, pointer.y * height, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= dt * 0.85;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        s.vy += dt * 0.4;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.fillStyle = `rgba(255, 255, 255, ${s.life})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, 7 * s.life, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  });

  return background(host, particleInk, {
    finish: 'hybrid',
    mark: 'octant',
    palette: 'thermal-violet',
    hover: brandVortexHover,
    click: brandPrismClick,
    clear: clearEl,
    onClick({ uvX, uvY }) {
      for (let i = 0; i < 20; i++) {
        const angle = (i / 20) * Math.PI * 2;
        sparks.push({
          x: uvX,
          y: uvY,
          vx: Math.cos(angle) * 0.25,
          vy: Math.sin(angle) * 0.25 - 0.12,
          life: 1,
        });
      }
    },
  });
}
