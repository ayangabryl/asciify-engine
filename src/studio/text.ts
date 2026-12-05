/** Fonts are loaded individually only when selected; none enter the core renderer. */
// Typed here so the published declarations name no package: the engine ships with no dependencies.
const font = (load: () => Promise<{ default: string }>) => load;
const loaders = {
  Standard: font(() => import("figlet/fonts/Standard")),
  Slant: font(() => import("figlet/fonts/Slant")),
  Small: font(() => import("figlet/fonts/Small")),
  Big: font(() => import("figlet/fonts/Big")),
  Banner: font(() => import("figlet/fonts/Banner")),
  Block: font(() => import("figlet/fonts/Block")),
  Bubble: font(() => import("figlet/fonts/Bubble")),
  Digital: font(() => import("figlet/fonts/Digital")),
  Doom: font(() => import("figlet/fonts/Doom")),
  Lean: font(() => import("figlet/fonts/Lean")),
  Mini: font(() => import("figlet/fonts/Mini")),
  Script: font(() => import("figlet/fonts/Script")),
  Shadow: font(() => import("figlet/fonts/Shadow")),
  Speed: font(() => import("figlet/fonts/Speed")),
  Starwars: font(() => import("figlet/fonts/Star Wars")),
  Stop: font(() => import("figlet/fonts/Stop")),
  Straight: font(() => import("figlet/fonts/Straight")),
  Thin: font(() => import("figlet/fonts/Thin")),
  ThreeD: font(() => import("figlet/fonts/3-D")),
  Univers: font(() => import("figlet/fonts/Univers")),
  Wavy: font(() => import("figlet/fonts/Wavy")),
  AnsiShadow: font(() => import("figlet/fonts/ANSI Shadow")),
  Colossal: font(() => import("figlet/fonts/Colossal")),
  Banner3: font(() => import("figlet/fonts/Banner3")),
  Isometric1: font(() => import("figlet/fonts/Isometric1")),
  Ghost: font(() => import("figlet/fonts/Ghost")),
  Graffiti: font(() => import("figlet/fonts/Graffiti")),
  Larry3D: font(() => import("figlet/fonts/Larry 3D")),
  Ogre: font(() => import("figlet/fonts/Ogre")),
  Bloody: font(() => import("figlet/fonts/Bloody")),
  Cyberlarge: font(() => import("figlet/fonts/Cyberlarge")),
};
export const STUDIO_TEXT_FONTS = Object.keys(
  loaders,
) as (keyof typeof loaders)[];
export async function createStudioText(
  text: string,
  font: keyof typeof loaders = "Standard",
  ink = "#ffffff",
  background: string | null = "#080808",
) {
  if (!Object.prototype.hasOwnProperty.call(loaders, font))
    throw new Error("Unknown text font.");
  const { default: figlet } = await import("figlet/browser");
  const data = await loaders[font]();
  figlet.parseFont(font, data.default);
  figlet.defaults({ fetchFontIfMissing: false });
  const ascii = figlet.textSync(text.slice(0, 120), { font: font as never }),
    lines = ascii.split("\n");
  const cols = Math.max(1, ...lines.map((l) => l.length)),
    rows = Math.max(1, lines.length),
    scale = Math.min(1, 2048 / (cols * 9));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(cols * 9 * scale + 32);
  canvas.height = Math.ceil(rows * 15 * scale + 32);
  const ctx = canvas.getContext("2d")!;
  if (background !== null) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = ink;
  ctx.font = `${15 * scale}px monospace`;
  ctx.textBaseline = "top";
  lines.forEach((line, i) => ctx.fillText(line, 16, 16 + i * 15 * scale));
  return { canvas, ascii };
}
