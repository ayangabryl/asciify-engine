/** Engine v5 public root: media conversion plus unified taxonomy registries (CHARSETS, STYLES, HOVERS, PALETTES, BACKGROUND_GROUPS). */
export * from './core';
export {
  CHARSETS,
  CHARSET_GROUPS,
  STYLES,
  STYLE_GROUPS,
  HOVERS,
  HOVER_GROUPS,
  FIELD_HOVER_IDS,
  STUDIO_HOVER_IDS,
  PALETTES,
  PALETTE_GROUPS,
  BACKGROUND_GROUPS,
} from './taxonomy';
export type {
  CharsetGroupName,
  StyleGroupName,
  StyleId,
  HoverGroupName,
  UnifiedHoverId,
  FieldHoverId,
  StudioHoverId,
  BackgroundGroupName,
  CuratedBackgroundId,
  PaletteGroupName,
  UnifiedPaletteName,
} from './taxonomy';
