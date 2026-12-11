# asciify-engine against every ASCII renderer we could find: 112 photos, two new tools, two learned models

December 12, 2026. asciify-engine 5.1.35, macOS 27, Chromium (Playwright), fonts loaded from the repository. Raw numbers:
[2026-12-12-ascii-renderers.json](2026-12-12-ascii-renderers.json). The method is the [December 6 report](2026-12-06-ascii-renderers.md)'s:
the same 100-column grid for every renderer, the text drawn back in DejaVu Sans Mono at 12 px, white on black, and SSIM
after a viewing-distance blur in linear light, close (detail) and far (overall form).

## What is new

- **Five times the pictures.** 112 photographs in three sets, against 20 before:
  - **bench20**: the 20 held-out look photos of December 6.
  - **Kodak**: the 24 pictures of the Kodak Lossless True Color Image Suite, never used for anything in this project.
  - **looks68**: the other 68 look photos. The classic matcher's internal constants were tuned on 41 of them in November, so
    read this set as the least independent.
- **More rivals.** Added from the command line: [ascii-image-converter](https://github.com/TheZoraiz/ascii-image-converter)
  1.13 (both of its character sets) and libcaca's `img2txt`, alongside jp2a and chafa. The browser renderers are those of
  December 6: aalib.js, three.js `AsciiEffect`, ascii.rest, the Devault generator, ASCII Magic, the postprocessing
  `ASCIIEffect`, @sister.software/asciify, webgl-ascii-hero, 2025.unseen.co's pass and a naive ramp.
- **Two models trained on Colab** (an L4), each kept only where it measured better:
  - **`autoTone(pixels)`**: contrast, gamma and brightness chosen for the picture. A 47→32→60 network predicts, from the
    picture's statistics, how 60 settings would score. It was fitted on 600 COCO photos, each rendered 60 times and scored
    with this benchmark's measure. None of the 112 photos was used to fit it.
  - **`glyphNet`**: a learned character matcher. Its context and glyph towers score all 95 characters for each cell, and two
    refinement passes look at what is still owed after the first picks. It was trained end to end through a differentiable
    renderer on COCO val2017 with synthetic line art and type. It is opt-in, for the reasons below.

## Text renderers, 112 photos (SSIM close / far, higher is better)

| Renderer | bench20 | Kodak | looks68 | All 112 | Line art | Type |
|---|---|---|---|---|---|---|
| **asciify-engine, font measured + `autoTone`** | **0.573 / 0.923** | 0.562 / **0.953** | 0.568 / **0.930** | **0.568 / 0.934** | 0.892 / 0.938 | 0.926 / 0.932 |
| asciify-engine, font measured | 0.565 / 0.889 | 0.558 / 0.948 | 0.549 / 0.910 | 0.554 / 0.915 | 0.892 / 0.941 | 0.925 / 0.936 |
| asciify-engine, built-in table | 0.564 / 0.884 | **0.566** / 0.944 | 0.554 / 0.905 | 0.559 / 0.909 | 0.890 / 0.934 | 0.925 / 0.922 |
| asciify-engine `glyphNet` + `autoTone` | 0.561 / 0.875 | 0.562 / 0.933 | **0.570** / 0.883 | 0.567 / 0.892 | 0.886 / **0.969** | 0.922 / **0.963** |
| aalib.js | 0.454 / 0.865 | 0.441 / 0.931 | 0.458 / 0.878 | 0.454 / 0.887 | 0.804 / 0.895 | 0.864 / 0.914 |
| naive ramp | 0.415 / 0.834 | 0.361 / 0.881 | 0.404 / 0.817 | 0.397 / 0.834 | 0.724 / 0.650 | 0.864 / 0.867 |
| three.js AsciiEffect | 0.412 / 0.845 | 0.345 / 0.877 | 0.407 / 0.837 | 0.395 / 0.847 | 0.726 / 0.662 | 0.860 / 0.855 |
| Devault generator (Classic) | 0.381 / 0.790 | 0.341 / 0.851 | 0.382 / 0.805 | 0.373 / 0.813 | 0.735 / 0.875 | 0.818 / 0.877 |
| ascii.rest (shade) | 0.368 / 0.815 | 0.338 / 0.846 | 0.387 / 0.839 | 0.373 / 0.836 | 0.695 / 0.864 | 0.723 / 0.886 |
| ASCII Magic (characters) | 0.292 / 0.589 | 0.205 / 0.568 | 0.295 / 0.603 | 0.275 / 0.593 | 0.705 / 0.599 | 0.863 / 0.865 |

With the font measured and `autoTone`, asciify-engine is ahead of **every other text renderer** close up on **112 of 112**
photos. At a distance it is ahead on **106 of 112**, and of aalib on both measures on 106. Its mean is **25% ahead of aalib**
close up (0.568 against 0.454) and **44% ahead of three.js**. `autoTone` alone moved the bench20 photos from 0.889 to 0.923
at a distance.

## Command line, the same grid and pictures

| Tool | bench20 | Kodak | looks68 | Line art | Type |
|---|---|---|---|---|---|
| **asciify-engine `--auto`** | **0.574 / 0.920** | **0.569 / 0.950** | **0.572 / 0.924** | **0.892** / 0.933 | **0.926** / 0.921 |
| asciify-engine (default) | 0.564 / 0.884 | 0.566 / 0.944 | 0.554 / 0.905 | 0.890 / 0.934 | 0.925 / 0.922 |
| jp2a 1.3 (`--background=dark`) | 0.429 / 0.824 | 0.438 / 0.913 | 0.434 / 0.819 | 0.762 / 0.760 | 0.865 / 0.865 |
| ascii-image-converter 1.13 | 0.410 / 0.825 | 0.355 / 0.882 | 0.402 / 0.814 | 0.789 / 0.805 | 0.860 / 0.880 |
| ascii-image-converter (`--complex`) | 0.393 / 0.773 | 0.413 / 0.868 | 0.400 / 0.793 | 0.736 / **0.917** | 0.792 / 0.884 |
| chafa 1.18 (ASCII symbols) | 0.367 / 0.678 | 0.287 / 0.624 | 0.350 / 0.649 | 0.832 / 0.855 | 0.903 / **0.922** |
| libcaca `img2txt` (colour dropped) | 0.206 / 0.562 | 0.203 / 0.697 | 0.227 / 0.598 | 0.673 / 0.814 | 0.764 / 0.835 |

`asciify-engine --auto` is ahead of the best of the others by **30 to 34% close up** on every photo set. On type at a
distance it is level with chafa (0.921 against 0.922).

## GPU and pixel renderers

These draw pixels, not characters, so they are listed apart. The engine's glyph field (`FIELD_PHOTO_CHARSET`,
`sample: 'shape'`) scores 0.561 / 0.877 on the 112 photos. 2025.unseen.co's pass at neutral settings scores 0.537 / 0.836,
and the @sister.software block mosaic 0.513 / 0.717. The engine's text output (`autoTone`) is ahead of every pixel renderer
at a distance on 108 of 112 photos. Close up it is ahead on 54: the block mosaic, which is not ASCII, and unseen.co's pass
are ahead on many Kodak pictures.

## Where it is not ahead, and what did not work

- **`glyphNet` is opt-in, not the default.** On line art and type it is clearly ahead at a distance: 0.969 against 0.938,
  and 0.963 against 0.932. Close up on photos it is level with the classic matcher, ahead on looks68 at 0.570. But on photos
  at a distance it is behind (0.892 against 0.934), because it fills near-black backgrounds with faint marks. A fine-tune
  weighted towards distance narrowed the gap but did not close it. It also costs about 300 ms for 100 columns, against 4 ms.
  Use it for logos, diagrams and type: `toAsciiGrid(pixels, { matcher: glyphNet })` from `asciify-engine/glyph-net`, or
  `--net` on the command line.
- **LPIPS does not rank ASCII art sensibly.** As a check by a measure nobody tuned against, LPIPS (AlexNet), with both
  images seen from a distance (scaled by ½ and ¼), ranked ASCII Magic first. That renderer drops most of the picture's tones
  (0.275 / 0.593 by SSIM). LPIPS rewards sparse, flat output over faithful texture, so these numbers are in the JSON, not in
  the claims.
- On macOS only for this run. The Linux CI numbers of December 6 still stand for the built-in table without `autoTone`.

## Reproduce

```sh
cd bench && npm i
node compare.mjs --images <dir of PNG/JPEG> --out renderers.json
node cli-compare.mjs --images <dir> --out cli.json   # jp2a, chafa, img2txt, ascii-image-converter on the PATH
```

The Kodak suite is at <https://r0k.us/graphics/kodak/>. The look photos are in the site's `public/images/looks/sources`.
