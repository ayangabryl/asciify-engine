/** Interface components as one call each, drawn by the GPU glyph field. Each import pulls in only the components it names. */
export { beam, beamPalette, BEAM_PALETTES } from './kit/beam';
export type { BeamOptions, BeamHandle, BeamPalette, BeamMode } from './kit/beam';
export { decode, SCRAMBLE_SCRIPTS } from './kit/decode';
export type { DecodeOptions, DecodeHandle } from './kit/decode';
export { odometer } from './kit/odometer';
export type { OdometerOptions, OdometerHandle } from './kit/odometer';
export { buttonLoading } from './kit/button-loading';
export type { ButtonLoadingOptions, ButtonLoadingHandle, ButtonState } from './kit/button-loading';
export { statusOrb } from './kit/status-orb';
export type { StatusOrbOptions, StatusOrbHandle, OrbState } from './kit/status-orb';
export { skeleton } from './kit/skeleton';
export type { SkeletonOptions, SkeletonHandle, SkeletonBlock } from './kit/skeleton';
export { pill, PILL_TONES } from './kit/pill';
export type { PillOptions, PillHandle, PillTone } from './kit/pill';
export { tabs } from './kit/tabs';
export type { TabsOptions, TabsHandle } from './kit/tabs';
export { imageGenerate } from './kit/image-generate';
export type { ImageGenerateOptions, ImageGenerateHandle, ImageUpdate, ImageStream, GenerateState } from './kit/image-generate';
export { silkVeil, analyzeContentPixels, mergeDepthMapPixels } from './kit/silk-veil';
export type { SilkVeilOptions, SilkVeilHandle, SilkVeilMode, SilkVeilVariant, SilkVeilState, SilkVeilHover, SilkVeilClick, SilkVeilAudio, SilkVeilDepthMap, ContentField } from './kit/silk-veil';
// Wave 2 breakthroughs: 3D spatial relighting, contour typography, NCA VFX, semantic OT morph, APF1 procedural hero, neural prosody, WCAG 2.2 guardrails
export { spatialRelight, inferSpatialField, computeTangentField } from './kit/spatial-field';
export type { SpatialField, SpatialRelightOptions, SpatialRelightHandle } from './kit/spatial-field';
export { contourField } from './kit/contour-typography';
export type { ContourFieldOptions, ContourFieldHandle, ContourTypographyMode } from './kit/contour-typography';
export { ncaField, ncaInk, ncaFerrofluid, ncaCaustics, ncaSilk, stepNcaCpu } from './kit/nca-field';
export type { NcaFieldOptions, NcaFieldHandle, NcaPhysicsKind, NcaFinish } from './kit/nca-field';
export { semanticMorph, computeSemanticEmbedding, solveOptimalTransport } from './kit/semantic-morph';
export type { SemanticMorphOptions, SemanticMorphHandle, SemanticMorphMark, SemanticPatchSet } from './kit/semantic-morph';
export { mountProceduralHero } from './kit/procedural-hero';
export type { ProceduralHeroOptions, ProceduralHeroHandle, ProceduralHeroFinish } from './kit/procedural-hero';
export { createProsodyAnalyzer, fftBinsToLogMel16 } from './kit/audio-prosody';
export type { ProsodyAnalyzer, ProsodyFrame } from './kit/audio-prosody';
export {
  WCAG_PALETTES,
  wcagContrastRatio,
  wcagRelativeLuminance,
  simulateColorBlindness,
  certifyPaletteAccessibility,
  wcagTextScrim,
  createFlashGovernor,
} from './kit/wcag-guard';
export type {
  ColorBlindnessMode,
  WcagLevel,
  CertifiedPaletteSpec,
  PaletteAudit,
  FlashGovernorOptions,
  FlashGovernor,
} from './kit/wcag-guard';
// Wave 3 breakthroughs: Living Still, Semantic-Material Art Director, 360° 3D Character Light-Field, Flow-Locked Video ASCII, Dual-Reality Illusion & Variable-Font Copy
export { livingStill, inferMotionField } from './kit/living-still';
export type { LivingStillOptions, LivingStillHandle, LivingStillFinish, MotionField } from './kit/living-still';
export { materialArtDirector, inferMaterialMap, SEMANTIC_MATERIAL_CLASSES } from './kit/material-art';
export type { MaterialArtDirectorOptions, MaterialArtDirectorHandle, MaterialMap, SemanticMaterialClass } from './kit/material-art';
export { glyphLightField, unpackLightFieldPreset, buildPhotoLightField } from './kit/lightfield-3d';
export type { GlyphLightFieldOptions, GlyphLightFieldHandle, LightFieldCloud, LightFieldMark, LightFieldPresetId } from './kit/lightfield-3d';
export { flowLockedAscii, createFlowLockedTracker } from './kit/flow-locked-ascii';
export type { FlowLockedAsciiOptions, FlowLockedAsciiHandle, FlowLockedTracker, FlowLockedTrackerOptions, FlowLockedStepResult } from './kit/flow-locked-ascii';
export { dualRealityField, toDualRealityGrid, variableCopyField } from './kit/dual-reality';
export type {
  DualRealityBackdropMode,
  DualRealityCell,
  DualRealityGrid,
  DualRealityGridOptions,
  DualRealityFieldOptions,
  DualRealityFieldHandle,
  VariableCopyFieldOptions,
  VariableCopyFieldHandle,
} from './kit/dual-reality';
export { foveatedAscii, toFoveatedAscii, inferSaliencyField } from './kit/foveated-ascii';
export type {
  SaliencyField,
  FoveatedGlyph,
  FoveatedAsciiOptions,
  FoveatedAsciiResult,
  FoveatedAsciiComponentOptions,
  FoveatedAsciiHandle,
} from './kit/foveated-ascii';
export { infiniteAsciiCanvas, queryVisibleArtboards, LruVramTracker } from './kit/infinite-canvas';
export type {
  InfiniteCanvasStyle,
  InfiniteArtboard,
  InfiniteCanvasStats,
  InfiniteCanvasOptions,
  InfiniteCanvasHandle,
  ViewportRect,
} from './kit/infinite-canvas';
export { luxuryField, LUXURY_MATERIALS, LUXURY_GLYPH_RAMP, materialToId } from './kit/luxury-field';
export type { LuxuryMaterial, LuxuryFieldOptions, LuxuryFieldHandle } from './kit/luxury-field';
export { elementSource, supportsHtmlInCanvas } from './kit/element-source';
export type { ElementSource, ElementSourceOptions } from './kit/element-source';
export { mountSurface, resolveColor } from './kit/core';
export type { KitOptions, KitHandle, Surface, SurfaceConfig, PaintFrame, Box, KitTiming, KitEase, KitDraw } from './kit/core';
export { cubicBezier } from './kit/core';
// phase 2c
export { fieldBackground } from './kit/field-background';
export type { FieldBackgroundOptions, FieldBackgroundHandle, FieldPreset } from './kit/field-background';
export { wordmark } from './kit/wordmark';
export type { WordmarkOptions, WordmarkHandle } from './kit/wordmark';
export { asciiVideo } from './kit/ascii-video';
export type { AsciiVideoOptions, AsciiVideoHandle } from './kit/ascii-video';
export { artPanel } from './kit/art-panel';
export type { ArtPanelOptions, ArtPanelHandle } from './kit/art-panel';
export { pricingGlow } from './kit/pricing-glow';
export type { PricingGlowOptions, PricingGlowHandle } from './kit/pricing-glow';
// phase 2a
export { voiceOrb, VOICE_PALETTES } from './kit/voice-orb';
export type { VoiceOrbOptions, VoiceOrbHandle, VoicePalette, VoiceState, VoiceMode, VoiceStyle, VoiceAudio } from './kit/voice-orb';
export { SHADER_PALETTES, resolveShaderPalette, shaderPaletteAccent, isShaderPaletteName, attachMediaAnalyser } from './kit/shader-palettes';
export type { ShaderPaletteName } from './kit/shader-palettes';
export { commandPalette } from './kit/command-palette';
export type { CommandPaletteOptions, CommandPaletteHandle } from './kit/command-palette';
export { slideToConfirm } from './kit/slide-to-confirm';
export type { SlideToConfirmOptions, SlideToConfirmHandle } from './kit/slide-to-confirm';
export { likeBurst } from './kit/like-burst';
export type { LikeBurstOptions, LikeBurstHandle, LikeMark } from './kit/like-burst';
export { blockChart } from './kit/block-chart';
export type { BlockChartOptions, BlockChartHandle } from './kit/block-chart';
export { pageDissolve } from './kit/page-dissolve';
export { flood } from './kit/flood';
export { waveTransition, WAVE_PALETTES, WAVE_TRANSITION_DEFAULTS } from './kit/wave-transition';
export type { WaveTransitionOptions, WaveTransitionHandle, WaveDirection, WavePalette, WaveMark } from './kit/wave-transition';
export { wrappedField, WRAPPED_PALETTES, WRAPPED_STYLES, WRAPPED_FINISHES, WRAPPED_FIELD_DEFAULTS } from './kit/wrapped-field';
export type { WrappedFieldOptions, WrappedFieldHandle, WrappedStyle, WrappedFinish, WrappedPalette } from './kit/wrapped-field';
export { dotMatrix, pixelIcon, DOT_MATRIX_CHARACTERS } from './kit/dot-matrix';
export type { DotMatrixOptions, PixelIconName } from './kit/dot-matrix';
export { cursorTrail } from './kit/cursor-trail';
export type { CursorTrailOptions, CursorTrailHandle, CursorTrailStyle } from './kit/cursor-trail';
export { globe, GLOBE_COUNTRIES, findGlobeCountry, globeCountryAt } from './kit/globe';
export type { GlobeOptions, GlobeHandle, GlobePoint, GlobeMarker, GlobeArc, GlobeMode, GlobeLayout, GlobeHover, GlobeRippleOptions, GlobeDialItem, GlobeDialOptions, GlobeClickEvent, GlobeCountry } from './kit/globe';
export { ocean, OCEAN_KINDS } from './kit/ocean';
export type { OceanOptions, OceanHandle, OceanCreature, OceanKind } from './kit/ocean';
export { navPill } from './kit/nav-pill';
export type { NavPillOptions, NavPillHandle } from './kit/nav-pill';
export { morphField } from './kit/morph-field';
export type { MorphFieldOptions, MorphFieldHandle, MorphSource } from './kit/morph-field';
export { ditherGradient, DITHER_RAMPS } from './kit/dither-gradient';
export type { DitherGradientOptions, DitherGradientHandle, DitherLight } from './kit/dither-gradient';
export { ditherImage } from './kit/dither-image';
export type { DitherImageOptions, DitherImageHandle } from './kit/dither-image';
export { ditherPatternSvg, ditherPatternDataUri, ditherPatternCss } from './kit/dither-pattern';
export type { DitherPatternOptions, DitherPatternKind, DitherPatternStyle } from './kit/dither-pattern';
export type { PageDissolveOptions, PageDissolveHandle } from './kit/page-dissolve';
export type { FloodOptions, FloodHandle } from './kit/flood';
export { swipeDeck } from './kit/swipe-deck';
export type { SwipeDeckOptions, SwipeDeckHandle } from './kit/swipe-deck';
export { codeInput } from './kit/code-input';
export type { CodeInputOptions, CodeInputHandle, CodeState } from './kit/code-input';
// phase 2b
export { toastStack } from './kit/toast-stack';
export type { ToastStackOptions, ToastStackHandle, Toast } from './kit/toast-stack';
export { thinking } from './kit/thinking';
export type { ThinkingOptions, ThinkingHandle, ThinkingState, ThinkingIndicatorStyle } from './kit/thinking';
export { streamText } from './kit/stream-text';
export type { StreamTextOptions, StreamTextHandle, StreamState, StreamTextTransition } from './kit/stream-text';
export { compare } from './kit/compare';
export type { CompareOptions, CompareHandle } from './kit/compare';
export { accordion } from './kit/accordion';
export type { AccordionOptions, AccordionHandle, AccordionImage } from './kit/accordion';
export { dropzone } from './kit/dropzone';
export type { DropzoneOptions, DropzoneHandle, DropState, DropPreview, DroppedImage } from './kit/dropzone';
export { disintegrate } from './kit/disintegrate';
export type { DisintegrateOptions } from './kit/disintegrate';
export { pullRefresh } from './kit/pull-refresh';
export type { PullRefreshOptions, PullRefreshHandle, PullState } from './kit/pull-refresh';
// backgrounds
export { background, backgroundCharset } from './kit/background';
export type { BackgroundOptions, BackgroundHandle, BackgroundPreset, BackgroundContext, BackgroundRun, BackgroundSettings, BackgroundHover, BackgroundCursor, BackgroundClick, BackgroundCharset, BackgroundMark, BackgroundTexture, BackgroundClearRects, BackgroundAudio } from './kit/background';
// Backgrounds as data: a JSON config, presets loaded by id, an element, and your own presets.
export { mountBackground, parseBackgroundConfig, loadBackground, BACKGROUND_IDS } from './kit/background-config';
export type { BackgroundConfig, ParsedBackgroundConfig, ConfiguredBackground, MountBackgroundOptions, BackgroundSource } from './kit/background-config';
export { defineAsciifyBackground } from './kit/background-element';
export type { AsciifyBackgroundElement } from './kit/background-element';
export { defineHover, defineClick, defineTap, defineEffect } from './kit/core';
export type { HoverOptions, ClickOptions, CustomHover, CustomClick, CustomHoverSpec, CustomClickSpec } from './kit/core';
export { defineBackground } from './kit/backgrounds/define';
export type { BackgroundSpec, SceneBackgroundSpec, SimulationBackgroundSpec, ShaderBackgroundSpec, PaintBackgroundSpec, SourceBackgroundSpec, BackgroundSimulation, BackgroundPaintFrame } from './kit/backgrounds/define';
// The curated set: GPU scenes that follow setGlobalLook and take `cursor: false`.
export { swell } from './kit/backgrounds/swell';
export { drift } from './kit/backgrounds/drift';
export { wordField } from './kit/backgrounds/word-field';
export { fluid } from './kit/backgrounds/fluid';
export { caustics } from './kit/backgrounds/caustics';
export { contour } from './kit/backgrounds/contour';
export { ripple } from './kit/backgrounds/ripple';
export { halo } from './kit/backgrounds/halo';
export { interference } from './kit/backgrounds/interference';
export { mesh } from './kit/backgrounds/mesh';
export { cascade } from './kit/backgrounds/cascade';
export { constellation } from './kit/backgrounds/constellation';
// Simulations the visitor plays with: veins that grow toward the cursor, a stirred current, rings from a click.
export { capillary } from './kit/backgrounds/capillary';
export { estuary } from './kit/backgrounds/estuary';
export { shockwave } from './kit/backgrounds/shockwave';
// Editorial graphic compositions: 64-level Bayer topographic contours, liquid folded ribbons, and 45° halftone zines.
export { topographic } from './kit/backgrounds/topographic';
export { ribbon } from './kit/backgrounds/ribbon';
export { zine } from './kit/backgrounds/zine';
// Full-color WebGL2 shader backgrounds: false-color thermal arcs/ribbons/prism, liquid ribbons, topographic contours, orbital zines, and 35mm film grain.
export { shaderArcs, shaderThermal, shaderPrism, shaderRibbon, shaderTopo, shaderZine, shaderGrain } from './kit/backgrounds/shaders';
// Retired (@deprecated): still exported so existing code runs, hidden from the site and docs.
export { aurora } from './kit/backgrounds/aurora';
export { halftone } from './kit/backgrounds/halftone';
export { circuit } from './kit/backgrounds/circuit';
export { dna } from './kit/backgrounds/dna';
export { dune } from './kit/backgrounds/dune';
export { etch } from './kit/backgrounds/etch';
export { facet } from './kit/backgrounds/facet';
export { fire } from './kit/backgrounds/fire';
export { grid } from './kit/backgrounds/grid';
export { moire } from './kit/backgrounds/moire';
export { morph } from './kit/backgrounds/morph';
export { noise } from './kit/backgrounds/noise';
export { pulse } from './kit/backgrounds/pulse';
export { rain } from './kit/backgrounds/rain';
export { silk } from './kit/backgrounds/silk';
export { stars } from './kit/backgrounds/stars';
export { terrain } from './kit/backgrounds/terrain';
export { veil } from './kit/backgrounds/veil';
export { voidWell } from './kit/backgrounds/void';
export { wave } from './kit/backgrounds/wave';
export { weave } from './kit/backgrounds/weave';
export { mountCanvas } from './kit/backgrounds/canvas';
export type { TemplateDraw, TemplateFrame } from './kit/backgrounds/canvas';
// core integration
export { setFieldBudget, getFieldBudget, setGlobalLook, getGlobalLook, subscribeGlobalLook, KIT_STYLES } from './kit/core-live';
export type { GlobalLook, KitStyle } from './kit/core-live';
export { CHARACTER_SETS, resolveCharset } from './studio/characters';
export type { CharacterSetName } from './studio/characters';
