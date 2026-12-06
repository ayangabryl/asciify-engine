# Third-party components

Asciify's own code is MIT licensed. The package has no runtime dependencies: the components below are built, unmodified, into files of their own under `dist/vendor/`, each loaded only when its feature is first used, and each keeps its own license.

| Component | Version used for this release | License | Source |
| --- | --- | --- | --- |
| gifuct-js | 2.1.2 | MIT | https://github.com/matt-way/gifuct-js |
| gifenc | 1.0.3 | MIT | https://github.com/mattdesl/gifenc |
| FIGlet.js | 1.11.4 | MIT | https://github.com/patorjk/figlet.js |
| Mediabunny | 1.56.0 | MPL-2.0 | https://github.com/Vanilagy/mediabunny/tree/533c857a313b15f98af24ad916eeda27204c38ce |
| Natural Earth 1:50m land (via world-atlas 2) | 5.1 | Public domain | https://www.naturalearthdata.com |

Mediabunny is loaded on demand for Studio video encoding (`dist/vendor/mediabunny.js`, the parts the Studio uses, minified). Its source is unmodified; the corresponding source release is available at https://registry.npmjs.org/mediabunny/-/mediabunny-1.56.0.tgz. The MPL-2.0 text is included in `licenses/Mediabunny-MPL-2.0.txt`. Encoding uses browser-provided WebCodecs implementations.

Font data loads individually (`dist/vendor/figlet-fonts/`, 23 of FIGlet.js's fonts) and retains its embedded font authorship notices; it is not relicensed.

The kit's `globe` carries a 180 x 90 land mask (`src/kit/land.ts`) rasterised from Natural Earth's public-domain 1:50m land polygons, as packaged by world-atlas; no world-atlas code is included.

The command line's PNG, GIF and video output draws characters from alpha masks rendered from fonts, not the fonts themselves: printable ASCII and the named character sets' symbols from DejaVu Sans Mono (Bitstream Vera and DejaVu licences, `licenses/DejaVu-LICENSE.txt`), and half-width katakana from Noto Sans JP (Copyright 2014-2021 Adobe, SIL Open Font License 1.1, `licenses/NotoSansJP-OFL-1.1.txt`). No font file is included.
