/**
 * asciify-engine/elements/auto: CDN / drop-in script entry that automatically registers
 * `<ascii-background>`, `<ascii-hero>`, and `<ascii-field>` on import when running in a browser
 * with Custom Elements support. 100% SSR safe (no-op in Node / Edge).
 */
import {
  defineAsciifyBackground,
  defineAsciifyField,
  preloadBackground,
  registerAsciifyElements,
  type AsciiBackgroundElement,
  type AsciiFieldElement,
  type AsciiHeroElement,
  type AsciifyBackgroundElement,
  type AsciifyFieldElement,
  type BackgroundPresetName,
} from './elements';

if (typeof customElements !== 'undefined' && typeof HTMLElement !== 'undefined') {
  registerAsciifyElements();
}

export {
  defineAsciifyBackground,
  defineAsciifyField,
  preloadBackground,
  registerAsciifyElements,
  type AsciiBackgroundElement,
  type AsciiFieldElement,
  type AsciiHeroElement,
  type AsciifyBackgroundElement,
  type AsciifyFieldElement,
  type BackgroundPresetName,
};
