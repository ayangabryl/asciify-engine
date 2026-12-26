/** Figlet banners for the command line: the fonts that come with the engine, and any other figlet font when figlet is installed. */
import { BANNER_FONTS, renderFigletBannerOrNull } from '../studio/figlet-fonts';

export { BANNER_FONTS };

/**
 * The text as a figlet banner. A font in the package is drawn with the engine's own copy of figlet; any other name is tried
 * with a `figlet` the project has installed. Returns null when the font cannot be found either way.
 */
export async function figletBanner(text: string, font: string, width: number): Promise<string | null> {
  return renderFigletBannerOrNull(text, font, width);
}
