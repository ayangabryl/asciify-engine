/** GPU character fields with a fluid cursor wake.
 * Importing the engine root, /core or /studio never imports this module.
 */
export { isGlyphFieldSupported, glyphFieldTier, setRenderMode, getRenderMode, calibrateGlyphOrder, preloadFieldShaders } from './field/glyph-field';
export type { RenderModeConfig } from './field/glyph-field';
export { mountGlyphField } from './field/mount';
export { fieldWorkerSupported } from './field/field-offscreen';
export { defineAsciifyField } from './field/element';
export type { AsciifyFieldElement } from './field/element';
export type { GlyphField, GlyphFieldOptions, FieldSource, FieldClearElement, FieldClearRects, FieldClickEvent, FieldHoverEvent } from './field/glyph-field';
export { defineFieldEffect, MAX_FIELD_EFFECTS, MAX_EFFECT_PARAMS } from './field/field-effects';
export { defineHover, defineClick, defineTap, defineEffect, isCustomHover, isCustomClick, isFieldEffect, applyEffectOverrides } from './field/custom-interactions';
export type { HoverOptions, ClickOptions, CustomHover, CustomClick, CustomHoverMode, CustomClickMode, CustomHoverModeSpec, CustomHoverSpec, CustomClickModeSpec, CustomClickCallbackSpec, CustomClickSpec } from './field/custom-interactions';
export { gravityHover, rippleHover, scatterHover, FIELD_HOVER_EFFECTS } from './field/hover-effects';
export type { FieldHoverEffectName } from './field/hover-effects';
export { MAX_FX_TAPS } from './field/field-effects';
export type { FieldEffect, FieldEffectSpec, FieldEffectParams } from './field/field-effects';
export {
  FIELD_PHOTO_CHARSET, DEFAULT_FIELD_SETTINGS, DEFAULT_FIELD_FLUID, DEFAULT_FIELD_LANTERN, DEFAULT_FIELD_TRAIL, DEFAULT_FIELD_POST, FIELD_HOVERS, FIELD_TAPS, FIELD_MARKS, FIELD_SURFACES, FIELD_SCENES, activeFieldHover, normalizeFieldSettings, fieldClearFromRects, fieldGlyphs, isWideGlyph, isWideCharset, fieldSourceRect, fieldCellLayout, fieldLevels, seedOffset, resolveDeterministicTime,
} from './field/field-model';
export type { HoverScope as FieldHoverScope } from './surface/hover-guide';
export type { GlyphFieldSettings, GlyphFieldInput, FieldFluidOptions, FieldLanternOptions, FieldTrailOptions, FieldPostOptions, FieldHover, FieldTap, FieldColor, FieldFit, FieldScene, FieldMark, FieldSurface, FieldClearZone } from './field/field-model';
/**
 * @internal For asciify-engine/kit, which imports this build: the page's one shared field context and frame loop, and
 * atlas prewarming. Not part of the public API.
 */
export {
  ambientFactor, cancelFieldFrame, coveredByModal, currentFieldContext, isSharedFieldCanvas, requestFieldFrame, watchDialogClose, whenUncovered, watchMotionPreference, watchPointer, watchTheme, watchVisibility,
} from './field/field-gl';
export { prewarmGlyphAtlas } from './field/glyph-field';
