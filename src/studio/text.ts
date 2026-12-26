import {
  STUDIO_TEXT_FONTS,
  resolveFigletFont,
  textBanner,
  type StudioTextFont,
} from "./figlet-fonts";

export { STUDIO_TEXT_FONTS, type StudioTextFont };

export async function createStudioText(
  text: string,
  font: StudioTextFont | (string & {}) = "Standard",
  ink = "#ffffff",
  background: string | null = "#080808",
) {
  const entry = resolveFigletFont(font);
  if (!entry) throw new Error("Unknown text font.");
  const ascii = await textBanner(text, {
    font: entry.key,
    maxLength: 120,
    fallbackToInstalled: false,
  });
  const lines = ascii.split("\n");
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
