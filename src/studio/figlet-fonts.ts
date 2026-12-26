/**
 * Shared lazy registry of all 31 bundled FIGlet fonts, used by both Studio (`studio/text.ts`),
 * CLI (`cli/banner.ts`), and pure-Node headless (`headless/frame-render.ts`).
 *
 * Fonts are loaded individually only when selected; none enter the core renderer.
 */

type FontLoader = () => Promise<{ default: string }>;
const font = (load: FontLoader) => load;

const FIGLET_FONT_LOADERS = {
  Standard: font(() => import('figlet/fonts/Standard')),
  Slant: font(() => import('figlet/fonts/Slant')),
  Small: font(() => import('figlet/fonts/Small')),
  Big: font(() => import('figlet/fonts/Big')),
  Banner: font(() => import('figlet/fonts/Banner')),
  Block: font(() => import('figlet/fonts/Block')),
  Bubble: font(() => import('figlet/fonts/Bubble')),
  Digital: font(() => import('figlet/fonts/Digital')),
  Doom: font(() => import('figlet/fonts/Doom')),
  Lean: font(() => import('figlet/fonts/Lean')),
  Mini: font(() => import('figlet/fonts/Mini')),
  Script: font(() => import('figlet/fonts/Script')),
  Shadow: font(() => import('figlet/fonts/Shadow')),
  Speed: font(() => import('figlet/fonts/Speed')),
  Starwars: font(() => import('figlet/fonts/Star Wars')),
  Stop: font(() => import('figlet/fonts/Stop')),
  Straight: font(() => import('figlet/fonts/Straight')),
  Thin: font(() => import('figlet/fonts/Thin')),
  ThreeD: font(() => import('figlet/fonts/3-D')),
  Univers: font(() => import('figlet/fonts/Univers')),
  Wavy: font(() => import('figlet/fonts/Wavy')),
  AnsiShadow: font(() => import('figlet/fonts/ANSI Shadow')),
  Colossal: font(() => import('figlet/fonts/Colossal')),
  Banner3: font(() => import('figlet/fonts/Banner3')),
  Isometric1: font(() => import('figlet/fonts/Isometric1')),
  Ghost: font(() => import('figlet/fonts/Ghost')),
  Graffiti: font(() => import('figlet/fonts/Graffiti')),
  Larry3D: font(() => import('figlet/fonts/Larry 3D')),
  Ogre: font(() => import('figlet/fonts/Ogre')),
  Bloody: font(() => import('figlet/fonts/Bloody')),
  Cyberlarge: font(() => import('figlet/fonts/Cyberlarge')),
};

export type StudioTextFont = keyof typeof FIGLET_FONT_LOADERS;

export interface FigletFontEntry {
  /** Studio PascalCase identifier (e.g. `'ThreeD'`, `'AnsiShadow'`). */
  readonly key: StudioTextFont;
  /** Canonical FIGlet display name (e.g. `'3-D'`, `'ANSI Shadow'`). */
  readonly name: string;
  /** Lazy dynamic loader returning the font's `.flf` source text. */
  readonly load: FontLoader;
}

const DISPLAY_NAMES: Record<StudioTextFont, string> = {
  Standard: 'Standard',
  Slant: 'Slant',
  Small: 'Small',
  Big: 'Big',
  Banner: 'Banner',
  Block: 'Block',
  Bubble: 'Bubble',
  Digital: 'Digital',
  Doom: 'Doom',
  Lean: 'Lean',
  Mini: 'Mini',
  Script: 'Script',
  Shadow: 'Shadow',
  Speed: 'Speed',
  Starwars: 'Star Wars',
  Stop: 'Stop',
  Straight: 'Straight',
  Thin: 'Thin',
  ThreeD: '3-D',
  Univers: 'Univers',
  Wavy: 'Wavy',
  AnsiShadow: 'ANSI Shadow',
  Colossal: 'Colossal',
  Banner3: 'Banner3',
  Isometric1: 'Isometric1',
  Ghost: 'Ghost',
  Graffiti: 'Graffiti',
  Larry3D: 'Larry 3D',
  Ogre: 'Ogre',
  Bloody: 'Bloody',
  Cyberlarge: 'Cyberlarge',
};

/** Studio PascalCase font keys (31 fonts). */
export const STUDIO_TEXT_FONTS = Object.keys(FIGLET_FONT_LOADERS) as StudioTextFont[];

/** Canonical FIGlet display names (31 fonts), matching CLI & MCP font lists. */
export const BANNER_FONTS: string[] = STUDIO_TEXT_FONTS.map((key) => DISPLAY_NAMES[key]);

/** Full registry of all 31 bundled FIGlet fonts. */
export const FIGLET_FONTS: readonly FigletFontEntry[] = STUDIO_TEXT_FONTS.map((key) => ({
  key,
  name: DISPLAY_NAMES[key],
  load: FIGLET_FONT_LOADERS[key],
}));

const normalizeFontKey = (name: string) => name.trim().toLowerCase().replace(/[\s_-]+/g, '');

const LOOKUP = new Map<string, FigletFontEntry>();
for (const entry of FIGLET_FONTS) {
  LOOKUP.set(entry.key.toLowerCase(), entry);
  LOOKUP.set(entry.name.toLowerCase(), entry);
  LOOKUP.set(normalizeFontKey(entry.key), entry);
  LOOKUP.set(normalizeFontKey(entry.name), entry);
}

/**
 * Case-insensitive and punctuation-insensitive lookup across all 31 bundled FIGlet fonts.
 * Accepts Studio keys (`'ThreeD'`, `'AnsiShadow'`, `'Starwars'`, `'Larry3D'`),
 * canonical FIGlet names (`'3-D'`, `'ANSI Shadow'`, `'Star Wars'`, `'Larry 3D'`),
 * and kebab/lowercase variants (`'3-d'`, `'3d'`, `'ansi-shadow'`, `'star-wars'`).
 */
export function resolveFigletFont(fontName: string): FigletFontEntry | null {
  if (typeof fontName !== 'string') return null;
  const trimmed = fontName.trim();
  if (!trimmed) return null;
  return LOOKUP.get(trimmed.toLowerCase()) ?? LOOKUP.get(normalizeFontKey(trimmed)) ?? null;
}

interface FigletEngine {
  parseFont(name: string, data: string): unknown;
  defaults(options: { fetchFontIfMissing: boolean }): unknown;
  textSync(
    text: string,
    options: {
      font?: string;
      width?: number;
      whitespaceBreak?: boolean;
      horizontalLayout?: string;
      verticalLayout?: string;
    },
  ): string;
}

let cachedFiglet: FigletEngine | null = null;
const parsedFonts = new Set<string>();

async function loadBundledFiglet(): Promise<FigletEngine> {
  if (!cachedFiglet) {
    const mod = (await import('figlet/browser')) as unknown as { default: FigletEngine };
    cachedFiglet = mod.default;
    cachedFiglet.defaults({ fetchFontIfMissing: false });
  }
  return cachedFiglet;
}

export interface TextBannerOptions {
  /** Font name or alias (e.g. `'Standard'`, `'3-D'`, `'ThreeD'`, `'ANSI Shadow'`, `'ansi-shadow'`). Default `'Standard'`. */
  font?: StudioTextFont | (string & {});
  /** Maximum line width in columns (enables FIGlet wrapping). */
  width?: number;
  /** Break wrapped lines on whitespace when `width` is set. Default `true`. */
  whitespaceBreak?: boolean;
  /** Optional FIGlet horizontal kerning/smushing mode. */
  horizontalLayout?: 'default' | 'full' | 'fitted' | 'controlled smushing' | 'universal smushing';
  /** Optional FIGlet vertical kerning/smushing mode. */
  verticalLayout?: 'default' | 'full' | 'fitted' | 'controlled smushing' | 'universal smushing';
  /** Optional character limit applied to input text before rendering. */
  maxLength?: number;
  /** Try a locally installed `figlet` package when `font` is not among the 31 bundled fonts. Default `true`. */
  fallbackToInstalled?: boolean;
}

async function renderFigletInternal(text: string, options: TextBannerOptions): Promise<string | null> {
  const fontName = options.font ?? 'Standard';
  const input = typeof options.maxLength === 'number' && options.maxLength > 0 ? text.slice(0, options.maxLength) : text;
  const figletOpts: {
    font?: string;
    width?: number;
    whitespaceBreak?: boolean;
    horizontalLayout?: string;
    verticalLayout?: string;
  } = {};
  if (typeof options.width === 'number' && Number.isFinite(options.width) && options.width > 0) {
    figletOpts.width = Math.floor(options.width);
    figletOpts.whitespaceBreak = options.whitespaceBreak ?? true;
  }
  if (options.horizontalLayout) figletOpts.horizontalLayout = options.horizontalLayout;
  if (options.verticalLayout) figletOpts.verticalLayout = options.verticalLayout;

  const entry = resolveFigletFont(fontName);
  if (entry) {
    const figlet = await loadBundledFiglet();
    if (!parsedFonts.has(entry.key)) {
      const data = await entry.load();
      figlet.parseFont(entry.key, data.default);
      parsedFonts.add(entry.key);
    }
    return figlet.textSync(input, { ...figletOpts, font: entry.key });
  }

  if (options.fallbackToInstalled === false) return null;
  try {
    // Indirect module specifier keeps `figlet` optional for bundlers.
    const installed = 'figlet';
    const { default: figlet } = (await import(installed)) as { default: FigletEngine };
    return figlet.textSync(input, { ...figletOpts, font: fontName });
  } catch {
    return null;
  }
}

/**
 * Pure-Node / zero-DOM FIGlet banner generator accepting all 31 bundled fonts (by Studio key,
 * canonical FIGlet name, or case-insensitive alias) plus any externally installed `figlet` font.
 */
export async function textBanner(text: string, options: TextBannerOptions = {}): Promise<string> {
  const result = await renderFigletInternal(text, options);
  if (result === null) {
    throw new Error(
      `Unknown FIGlet font "${options.font ?? 'Standard'}". Bundled fonts: ${BANNER_FONTS.join(', ')}.`,
    );
  }
  return result;
}

/**
 * CLI-compatible banner helper: returns `null` (rather than throwing) when the font is neither
 * bundled nor available from a locally installed `figlet` package.
 */
export async function renderFigletBannerOrNull(
  text: string,
  fontName: string,
  width?: number,
): Promise<string | null> {
  return renderFigletInternal(text, { font: fontName, width, whitespaceBreak: true, fallbackToInstalled: true });
}
