# Cutest Cat Photo Contest — Miso in the Sun

![Cutest Cat Photo Contest](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39.svg)
[![Rank](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/fulede9394/makefun-cutest-cat-photo/rank.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)
[![Reward](https://make.fun/badge/u-mfnakmal-cutest-cat-photo-contest-a8f65d39/fulede9394/makefun-cutest-cat-photo/reward.svg)](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39)

Entry for the [Cutest Cat Photo Contest](https://make.fun/bounty/u-mfnakmal-cutest-cat-photo-contest-a8f65d39) on make.fun.

## The picture

An original illustration, drawn entirely in code: Miso, a big-eyed orange
tabby kitten, sitting on a warm rug in a sunlit window, with a potted plant
and a butterfly for company. Big green eyes, blush cheeks, whiskers, a
curled tail — the cat fills the frame, sharp and well lit.

## How it works

`main.ts` is a small software rasteriser built on the Node standard library
only — no packages, no network, no downloaded assets:

- the scene is painted into a 2048×2048 buffer (2× supersampling) with
  filled discs, ellipses, triangles, thick strokes and gradients;
- the buffer is averaged down to 1024×1024;
- a hand-rolled PNG encoder (CRC32 + zlib deflate, colour type 2) writes
  the image, and a `validate()` helper checks the result is a whole
  1024×1024 PNG under the 1 MiB cap before it is saved.

Run it with Node 22:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
# writes /tmp/out/entry.png (1024x1024, well under 1 MiB)
```

Fully deterministic: the same input always produces the same PNG.
