/** Optional creative studio. Importing /core never loads this module. */
export * from './studio/model';
export * from './studio/presets';
export { createStudioRenderer, studioSourceSize, studioLevels, studioToneGamma, inkIndexLookup } from './studio/renderer';
export { createStudioGpuDither, isGpuDitherAlgorithm } from './studio/dither-gpu';
export type { StudioGpuDither } from './studio/dither-gpu';
export type { StudioSource } from './studio/renderer';
export * from './studio/media';
export * from './studio/export';
export * from './studio/mount';
export * from './studio/text';
export * from './studio/characters';
export * from './studio/curves';
export * from './studio/print-model';
export { STUDIO_EXTRA_STYLES, STUDIO_EXTRA_STYLE_IDS, isStudioExtraStyle } from './studio/extra-styles';
export type { StudioExtraStyle } from './studio/extra-styles';
export { STUDIO_WARPS, MAX_STUDIO_WARPS, normalizeStudioWarps } from './studio/warps';
export type { StudioWarp, StudioWarpType, StudioWarpEdge } from './studio/warps';
export * from './studio/project-model';
export * from './studio/project-renderer';
export * from './studio/project-mount';
export * from './studio/project-export';
export type { StudioProjectSource, StudioProjectSources, StudioProjectMedia, StudioProjectTextSource } from './studio/project-media';

export { MOTION_STYLES as STUDIO_MOTIONS, DEPRECATED_MOTIONS as DEPRECATED_STUDIO_MOTIONS } from './surface/ambient-motion';
export type { LegacyAmbientMotion } from './surface/ambient-motion';

export { SURFACE_HOVERS as STUDIO_HOVERS } from './surface/hover-catalog';
export { HOVER_SCOPES } from './surface/hover-guide';
export type { HoverScope } from './surface/hover-guide';
export { DEPRECATED_SURFACE_HOVERS as DEPRECATED_STUDIO_HOVERS, HOVER_CONTROLS, DEFAULT_HOVER, resolveSurfaceHover as resolveHover } from './surface/hover-catalog';
export type { SurfaceHover as HoverEffect, DeprecatedSurfaceHover as DeprecatedHoverEffect } from './surface/hover-catalog';
export { STUDIO_ANIMATION_PRESETS } from './surface/animation-presets';
export type { StudioAnimationPreset } from './surface/animation-presets';
