# Tiki head: Blender spec

Andy, 2026-12-26: "spec blender models if needed".

It isn't needed to run: `scripts/sculpt.mjs` already makes `public/models/tiki.glb`. This spec is for a hand
sculpt that replaces that file. The jaw, brows, eyes, lids, wood, gold and moss are all code and stay as they are.

Reference: `reference/tiki.jpg` (kept locally, not in the repo). Start from the current GLB (File > Import > glTF), not from a cube.

## What the sculpt should improve

In order of how much it shows from the opening camera:

1. **Mouth rim.** In the photo one rolled lip runs up the side post, over the high corner and down into the upper lip as a single band. Ours fades out along the post.
2. **Upper teeth.** They should grow out from under the lip and fan with its curve. The side ones are too few and too separate.
3. **Nose.** A long wedge with flat side planes that ends in two soft lobes. Ours is rounder. The nostrils are separate turned balls, tucked in behind it.
4. **Eye mounds.** Flat-faced discs with a crisp undercut, especially below.
5. **Hair.** Thicker, chiselled strands of uneven width, and a deeper overhang above the eyes.
6. **Lower lip.** A broad slab with a flat top, a front split and rounded ends.

Leave fine grain out of the mesh. The shader draws it, and sculpted grain would fight it.

## Frame

| | |
|---|---|
| Units | 1 unit = the log's radius. The app does not rescale |
| Axes (glTF) | +Y up, face toward +Z, +X is the viewer's right |
| Blender | Z up, face toward -Y; the exporter's "+Y Up" option converts |
| Extent | foot at y -2.16, hair top about y 2.05. Apply all transforms |

## Objects

| Name | What | Limit |
|---|---|---|
| `Head` | all wood except teeth, one closed mesh | 220,000 vertices |
| `TeethUpper` | all upper teeth | 23,000 |
| `TeethLower` | all lower teeth | 19,000 |

No eyes, lids, moss or stump. The app adds them. No armature, shape keys or textures.

## Eye sockets: do not move

The lids and eyeballs are placed from `EYE` in `src/layout.js`.

- Eyeball centre: x ±0.378, y 0.52, z 0.317, radius 0.60. The lids are a shell at 0.622.
- The socket axis turns 0.40 rad outward. The opening is 0.90 wide, with its outer corner raised 0.17 rad.
- The opening's outline is `almondTop` and `almondBot` in the same file.
- Cut the socket floor back to radius 0.57, so nothing shows through the gold.
- The wood edge should sit 0 to 0.02 inside that outline and stand 0.02 to 0.05 in front of the lid shell. More than that hides the lower lid from the low camera.

If the sculpt needs different eyes, change `EYE` first and re-export the guide.

## Vertex data

One four-channel byte colour attribute, exported as `COLOR_0`. It is data, not colour: no colour-space conversion.

| Channel | Meaning |
|---|---|
| R | ambient occlusion, 1 = open. Bake with the mouth in its carved pose |
| G | crease, 0 to 1 |
| B | ridge wear, 0 to 1 |
| A | jaw weight, 0 = skull, 1 = jaw |

Jaw weight is `jawWeight(x, y, z)` in `src/layout.js` for `Head`, 0 for all `TeethUpper` and 1 for all `TeethLower`.
Compute it, don't paint it. The jaw rises 0.18 to close and drops 0.18 to open, so leave the teeth that much clearance.

## Export

glTF Binary, selected objects, +Y up, normals on, vertex colours on, no materials, no compression, to `public/models/tiki.glb`.

Written against Blender 5.3.1.

## Done when

- `node scripts/shots.mjs` renders every pose with no console errors.
- `shut` shows no eyeball, and `startled` shows no gap between lid and wood.
- `closed` brings the teeth together without passing through each other.
- `node scripts/live.mjs` still holds 60 frames a second.
- Beside the photo and the current sculpt, Andy says it's better.
