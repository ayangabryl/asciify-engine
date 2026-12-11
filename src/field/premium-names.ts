/** The premium hover and click names, apart from their shaders, so option parsing can recognise them without loading the field. */
export const PREMIUM_HOVER_NAMES = ['liquid-glass', 'gold-burnish', 'studio-light', 'silk-fold'] as const;
export const PREMIUM_CLICK_NAMES = ['liquid-glass', 'gold-bloom', 'ink-drop', 'silk-sweep', 'glyph-decode'] as const;
export type PremiumHoverName = typeof PREMIUM_HOVER_NAMES[number];
export type PremiumClickName = typeof PREMIUM_CLICK_NAMES[number];
export const isPremiumHover = (value: unknown): value is PremiumHoverName => (PREMIUM_HOVER_NAMES as readonly unknown[]).includes(value);
export const isPremiumClick = (value: unknown): value is PremiumClickName => (PREMIUM_CLICK_NAMES as readonly unknown[]).includes(value);
