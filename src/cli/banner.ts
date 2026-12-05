/** Figlet banners for the command line: the fonts that come with the engine, and any other figlet font when figlet is installed. */
type Font = () => Promise<{ default: string }>;

// Each font is a file of its own in the package, read only when asked for.
const FONTS: Record<string, Font> = {
  'standard': () => import('figlet/fonts/Standard'),
  'slant': () => import('figlet/fonts/Slant'),
  'small': () => import('figlet/fonts/Small'),
  'big': () => import('figlet/fonts/Big'),
  'banner': () => import('figlet/fonts/Banner'),
  'block': () => import('figlet/fonts/Block'),
  'bubble': () => import('figlet/fonts/Bubble'),
  'digital': () => import('figlet/fonts/Digital'),
  'doom': () => import('figlet/fonts/Doom'),
  'lean': () => import('figlet/fonts/Lean'),
  'mini': () => import('figlet/fonts/Mini'),
  'script': () => import('figlet/fonts/Script'),
  'shadow': () => import('figlet/fonts/Shadow'),
  'speed': () => import('figlet/fonts/Speed'),
  'star wars': () => import('figlet/fonts/Star Wars'),
  'stop': () => import('figlet/fonts/Stop'),
  'straight': () => import('figlet/fonts/Straight'),
  'thin': () => import('figlet/fonts/Thin'),
  '3-d': () => import('figlet/fonts/3-D'),
  'univers': () => import('figlet/fonts/Univers'),
  'wavy': () => import('figlet/fonts/Wavy'),
  'ansi shadow': () => import('figlet/fonts/ANSI Shadow'),
  'colossal': () => import('figlet/fonts/Colossal'),
  'banner3': () => import('figlet/fonts/Banner3'),
  'isometric1': () => import('figlet/fonts/Isometric1'),
  'ghost': () => import('figlet/fonts/Ghost'),
  'graffiti': () => import('figlet/fonts/Graffiti'),
  'larry 3d': () => import('figlet/fonts/Larry 3D'),
  'ogre': () => import('figlet/fonts/Ogre'),
  'bloody': () => import('figlet/fonts/Bloody'),
  'cyberlarge': () => import('figlet/fonts/Cyberlarge'),
};

/** The fonts in the package, as figlet names them. */
export const BANNER_FONTS = ['Standard', 'Slant', 'Small', 'Big', 'Banner', 'Block', 'Bubble', 'Digital', 'Doom', 'Lean', 'Mini', 'Script', 'Shadow', 'Speed', 'Star Wars', 'Stop', 'Straight', 'Thin', '3-D', 'Univers', 'Wavy', 'ANSI Shadow', 'Colossal', 'Banner3', 'Isometric1', 'Ghost', 'Graffiti', 'Larry 3D', 'Ogre', 'Bloody', 'Cyberlarge'];

interface Figlet {
  parseFont(name: string, data: string): unknown;
  defaults(options: { fetchFontIfMissing: boolean }): unknown;
  textSync(text: string, options: { font?: string; width?: number; whitespaceBreak?: boolean }): string;
}

/**
 * The text as a figlet banner. A font in the package is drawn with the engine's own copy of figlet; any other name is tried
 * with a `figlet` the project has installed. Returns null when the font cannot be found either way.
 */
export async function figletBanner(text: string, font: string, width: number): Promise<string | null> {
  const load = FONTS[font.trim().toLowerCase()];
  if (load) {
    const { default: figlet } = await import('figlet/browser') as unknown as { default: Figlet };
    figlet.parseFont(font, (await load()).default);
    figlet.defaults({ fetchFontIfMissing: false });
    return figlet.textSync(text, { font, width, whitespaceBreak: true });
  }
  try {
    // By a name the bundler cannot see: figlet is not a dependency, only used when it is there.
    const installed = 'figlet';
    const { default: figlet } = await import(installed) as { default: Figlet };
    return figlet.textSync(text, { font, width, whitespaceBreak: true });
  } catch { return null; }
}
