/**
 * The hovers and taps the field draws with shaders of their own, by name and apart from those shaders, so option parsing
 * (the field's, a background's, a JSON config's) can recognise them without loading the field.
 */
export const SHADER_HOVERS = ['gravity', 'ripple', 'scatter', 'liquid-glass', 'gold-burnish', 'studio-light', 'silk-fold'] as const;
export const SHADER_TAPS = ['liquid-glass', 'gold-bloom', 'ink-drop', 'silk-sweep', 'glyph-decode'] as const;
export type ShaderHover = typeof SHADER_HOVERS[number];
export type ShaderTap = typeof SHADER_TAPS[number];
export const isShaderHover = (value: unknown): value is ShaderHover => (SHADER_HOVERS as readonly unknown[]).includes(value);
export const isShaderTap = (value: unknown): value is ShaderTap => (SHADER_TAPS as readonly unknown[]).includes(value);
