# Tiki head

A carved tiki that watches you and talks. Three.js, modelled from a photo that isn't in the repo.

Live: https://andyed.github.io/tiki-head/

    npm install
    npm run dev        # http://127.0.0.1:5198

Type a line and press Speak. He follows the pointer, and otherwise looks at the camera. Drag to orbit.

## Links

The address bar follows what you do, and **Copy link** copies it.

| Param | Example | |
|---|---|---|
| `say` | `say=Mind+the+moss.` | the line, up to 800 characters |
| `mood` | `mood=fierce` | calm, fierce, startled, sleepy, suspicious |
| `voice` | `voice=Daniel` | used if the other device has it |
| `view` | `view=-29,95,5.4` | camera: degrees around, degrees down from overhead, distance |

Browsers don't let a page talk before a click, so a shared line waits for Speak.

## Voice

The dev and preview servers speak through macOS `say` and return a WAV. The page slows it, adds hollow-log resonance,
and works out the mouth shapes from the sound before it plays. Nothing leaves the machine.
Served from anywhere else, the page falls back to the browser's voices, on-device ones first. Those can't be analysed, so the mouth is
timed from the spelling and there is no log sound.

## Files

| | |
|---|---|
| `src/gaze.js` | where he looks: eye jumps, smooth following, head lag, blinks, pupils, moods |
| `src/eyes.js` | lids, eyeballs, engraving, gold |
| `src/lipsync.js`, `src/voice.js` | sound to mouth shapes; playback |
| `src/deform.js` | jaw, brow and cheek motion in the wood |
| `src/wood.js`, `src/scene.js` | wood, paint, moss; light and sky |
| `src/share.js` | links |
| `src/layout.js` | shared measurements |
| `scripts/sculpt.mjs` | makes `public/models/tiki.glb` (`CELL=0.03` for a quick draft) |
| `docs/BLENDER_SPEC.md` | how to replace that model with a hand sculpt |

## Checks

`npm test` covers behaviour. With the dev server running, `node scripts/shots.mjs` renders fixed poses and
`node scripts/live.mjs` runs a spoken line and measures it. Both borrow Playwright from `../flint3d`; set `PLAYWRIGHT_FROM` to another project's package.json to change that.

## Publishing

`npm run build`, then push `dist` to the `gh-pages` branch.
