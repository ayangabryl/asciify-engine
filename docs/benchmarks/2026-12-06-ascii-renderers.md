# asciify-engine against other ASCII renderers, again

December 6, 2026. asciify-engine 4.38.0 (with the 4.37.0 bench, fonts loaded from the repository), on macOS, Chromium
(Playwright). Raw numbers: [2026-12-06-ascii-renderers.json](2026-12-06-ascii-renderers.json). Reproduce with
`cd bench && npm i && node compare.mjs --images <dir>`. The method is the [November report](2026-11-04-ascii-renderers.md)'s:
the same 100-column grid for every renderer, text drawn back in DejaVu Sans Mono at 12 px, SSIM after a viewing-distance blur
in linear light, close (detail) and far (overall form).

## Why it was run again

The November run drew every renderer's text in a fallback face: DejaVu Sans Mono was not installed on that machine, though
the engine's glyph table was measured from it. aalib measures each character's light at runtime from the font it is drawn
in, so with the real font loaded it adapted and the engine did not: shape mode then lost to aalib at viewing distance on 23
of 44 tuning pictures, and the "16 of 20 photos" result no longer held.

## What changed in 4.38

- `measureGlyphs(family, { size })` measures a font in the browser, as aalib does, and `glyphs` hands the result to
  `toAsciiGrid`, `imageToAsciiGrid` or the GPU converter.
- Shape mode asks for mid tones a little darker (an internal curve of 0.75 under `gamma`): targets are matched as seen,
  but a glyph's light adds up as light, so from a distance mid tones read too bright.

Both were tuned on the 41 photos used before (every first and second of three look photos, plus the motion still and the
two synthetic pictures), then run **once** on 20 photos never used for anything (every third look photo): astronaut,
cardinal, convertible, duck, freckles, highway, knight, listener, movement, palms, pine, profile, rain, river, singer,
skater, sprinter, swimmer, trumpeter, waterfall. Those 20 are now used; further tuning needs a new held-out set.

## On Linux (CI), the numbers the public claims use

The same 20 photos and the same method, run by `.github/workflows/bench.yml` on Ubuntu with Chromium, the repository's
DejaVu fonts, jp2a 1.3.2 and chafa 1.18.1 from apt, and no GPU (the GPU renderers draw in software). Linux draws DejaVu's
strokes lighter than macOS, which matters most for the built-in table.

| Renderer (Linux) | Photos close / far | Line art | Type |
|---|---|---|---|
| **asciify-engine shape, font measured** | **0.562 / 0.894** | **0.858 / 0.884** | **0.893 / 0.886** |
| asciify-engine shape, built-in table (Node) | 0.501 / 0.824 | 0.830 / 0.873 | 0.889 / 0.880 |
| asciify-engine GPU text | 0.502 / 0.821 | 0.822 / 0.865 | 0.873 / 0.864 |
| aalib.js | 0.469 / 0.857 | 0.798 / 0.842 | 0.860 / 0.871 |
| three.js AsciiEffect | 0.390 / 0.813 | 0.717 / 0.631 | 0.843 / 0.813 |
| naive ramp | 0.366 / 0.771 | 0.741 / 0.718 | 0.821 / 0.821 |
| ascii.rest (shade) | 0.349 / 0.787 | 0.676 / 0.844 | 0.709 / 0.846 |
| devault-ascii (Classic) | 0.352 / 0.749 | 0.725 / 0.823 | 0.807 / 0.856 |
| ascii-magic.com (characters) | 0.285 / 0.551 | 0.701 / 0.582 | 0.851 / 0.832 |

- With the font measured: ahead of aalib on both measures on 17 of 20 photos (behind at a distance on duck, profile and
  swimmer), of three.js and ascii-magic.com on 19, of every other text renderer on 20.
- With the built-in table: ahead of aalib on both on 7 of 20; ahead close up, behind at a distance (0.824 vs 0.857). Node
  has no font to measure: measure once in a browser and pass the table there too.
- Command line, plain characters at the same grid (`bench/cli-compare.mjs`): asciify-engine shape 0.501 / 0.824 on photos,
  tone 0.489 / 0.844; jp2a 0.418 / 0.772; chafa 0.406 / 0.709. One of the engine's two modes is best on 39 of the 44
  picture-and-distance cases; chafa is ahead on line art (0.846 close) and type (0.895 / 0.897) where the engine's best are
  0.830 and 0.889 / 0.911 (tone at a distance).
- GPU, in software rendering: the glyph field (`sample: 'shape'`) 0.441 / 0.849 on photos against 2025.unseen.co's pass at
  neutral settings 0.621 / 0.776: ahead at a distance, behind close up. On a real GPU (below) the two are level close up.

## macOS (the first run)

### Text renderers, 20 unseen photos (SSIM close / far)

| Renderer | Photos close | Photos far | Lines close | Lines far | Type close | Type far |
|---|---|---|---|---|---|---|
| **asciify-engine shape, font measured** | **0.556** | **0.910** | 0.867 | **0.946** | 0.905 | 0.939 |
| asciify-engine shape (built-in table, as in Node) | 0.528 | 0.877 | 0.849 | 0.935 | 0.897 | 0.921 |
| asciify-engine shape, video settings | 0.530 | 0.873 | 0.885 | 0.936 | 0.913 | 0.927 |
| asciify-engine GPU text | 0.527 | 0.873 | 0.844 | 0.931 | 0.899 | 0.925 |
| aalib.js | 0.454 | 0.865 | 0.804 | 0.895 | 0.864 | 0.914 |
| three.js AsciiEffect | 0.412 | 0.845 | 0.726 | 0.662 | 0.860 | 0.855 |
| naive ramp (agent baseline) | 0.414 | 0.834 | 0.724 | 0.650 | 0.864 | 0.867 |
| ascii.rest (shade) | 0.368 | 0.815 | 0.695 | 0.864 | 0.723 | 0.886 |
| devault-ascii (Classic) | 0.380 | 0.789 | 0.735 | 0.875 | 0.818 | 0.877 |
| devault-ascii (Detailed) | 0.364 | 0.750 | 0.693 | 0.867 | 0.812 | 0.873 |
| ascii.rest (logo) | 0.255 | 0.632 | 0.753 | 0.820 | 0.797 | 0.872 |
| ascii-magic.com (characters) | 0.292 | 0.589 | 0.705 | 0.599 | 0.863 | 0.865 |

With the font measured, the engine is ahead of aalib on both measures on **19 of the 20** photos, and of every other text
renderer on 19 or 20. With the built-in table (Node, the command line), it is ahead of aalib on both on 14 of 20 and on
average on both. On line art and type it is ahead of every renderer close up and at a distance, with or without measuring.

| Photo | Close: engine (measured) / aalib | Far: engine (measured) / aalib |
|---|---|---|
| astronaut | 0.514 / 0.418 | 0.912 / 0.841 |
| cardinal | 0.543 / 0.451 | 0.958 / 0.897 |
| convertible | 0.483 / 0.415 | 0.934 / 0.896 |
| **duck** | 0.444 / 0.336 | **0.893 / 0.922** |
| freckles | 0.452 / 0.369 | 0.849 / 0.700 |
| highway | 0.578 / 0.437 | 0.932 / 0.870 |
| knight | 0.863 / 0.821 | 0.968 / 0.947 |
| listener | 0.624 / 0.524 | 0.867 / 0.787 |
| movement | 0.686 / 0.511 | 0.934 / 0.895 |
| palms | 0.564 / 0.483 | 0.958 / 0.933 |
| pine | 0.490 / 0.403 | 0.947 / 0.918 |
| profile | 0.420 / 0.405 | 0.890 / 0.841 |
| rain | 0.501 / 0.401 | 0.885 / 0.807 |
| river | 0.604 / 0.438 | 0.940 / 0.911 |
| singer | 0.551 / 0.460 | 0.809 / 0.760 |
| skater | 0.485 / 0.409 | 0.938 / 0.904 |
| sprinter | 0.447 / 0.337 | 0.871 / 0.861 |
| swimmer | 0.578 / 0.414 | 0.872 / 0.870 |
| trumpeter | 0.700 / 0.615 | 0.907 / 0.848 |
| waterfall | 0.584 / 0.424 | 0.944 / 0.899 |

### Pixel renderers (GPU), 20 unseen photos

| Renderer | Close | Far |
|---|---|---|
| asciify-engine glyph field, `FIELD_PHOTO_CHARSET`, `sample: 'shape'` | 0.544 | **0.863** |
| 2025.unseen.co ASCII pass (neutral settings) | **0.547** | 0.837 |
| asciify-engine glyph field, `FIELD_PHOTO_CHARSET` | 0.502 | 0.854 |
| @sister.software/asciify (block mosaic) | 0.468 | 0.666 |
| webgl-ascii-hero (as shipped) | 0.382 | 0.565 |
| 2025.unseen.co ASCII pass (as shipped) | 0.291 | 0.332 |
| postprocessing ASCIIEffect | 0.244 | 0.273 |

The field is ahead at a distance and level close up with 2025.unseen.co's pass at neutral settings (0.003 behind), and far
ahead of every hero as shipped.

## Weak spots

- **duck**: a bright, low-contrast subject on white; aalib's far score is higher (0.922 vs 0.893).
- **The built-in table** loses to aalib at a distance on duck, rain, singer, swimmer and trumpeter: Node has no font to
  measure. Measure once in a browser and pass the table in Node too (it is plain data).
- **Platforms differ.** The macOS and Linux runs disagree most for the built-in table (14 of 20 against aalib on macOS, 7 of
  20 on Linux), which is what `measureGlyphs` is for. Windows is not measured.
- **Speed and flicker were not re-measured**: that stage stopped at the harness's memory cap. The code they measure did not
  change (the curve is one multiply), so the November numbers stand.
