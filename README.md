# Drag Mirror

A free, open source guided mirror for drag make-up. It runs in the browser, finds your face with the camera, and draws on your own eyes where each step goes.

**Try it:** https://nazza84.github.io/drag-mirror/

**Languages:** English and Italian, on screen and read aloud.

## What it does

- **Lets you try looks on live.** Eye make-up, brows, cheeks, lips and contouring are laid on a 3D mesh of your face, so you can check a look with a wig and clothes before any make-up. *Cover beard and moustache* adds a foundation.
- **Simulates the look on your photo**, so you can adapt the shape to your eyes before you start.
- **Shows each move first**, one large sentence at a time: a brush acts it out on your own photo, then the live mirror takes over.
- **Lets you move freely** back and forth. *All steps* jumps anywhere, and when you reopen the app you choose whether to carry on, pick a step or start over.
- **Guides you step by step** with a live mirror that zooms in on the eye and shows numbered dots, sharp edges (solid lines) and blended edges (dashed lines).
- **Reads the instructions aloud**, for anyone who cannot see the screen well up close. The *Voice* button switches between everything, instructions only, and mute.
- **Works upright and sideways**: the mirror is always a square, and *Full screen* gives it all the room there is (not on iPhone).
- **Checks the liner.** It compares a photo taken just before with one taken after, marks up to two mistakes and says how to fix them: uneven wings, short or long tips, smudges, missing liner, shaky edges.

It contains five looks, each in 15 steps, from face contour to lipstick: *Copper and emerald*, *Navy and gold*, *Sage and champagne*, *Purple cut crease* and *Rose and plum*. The eye steps can be adjusted by hand; the others follow the shape of the face.

## Privacy

Photos and video never leave your device. There is no account, no server side and no analytics. MediaPipe, the face tracking library, tries to send usage metrics to Google: the page's Content Security Policy blocks that. Photo and progress are kept in your browser until you press *Erase everything*.

## Run it on your computer

You need Python 3 and a browser. There is nothing to install or build.

```
python server.py
```

Then open http://localhost:8766. Use neutral light in front of your face and keep the camera at eye level. A camera mounted on its side gives more detail: press *Rotate* until the picture is upright.

## Known limits

- The try-on is a preview, not a promise: it paints over a hand or a fringe in front of the face, and the foundation hides stubble better than a long beard. Contouring is the same for every look.
- The liner check has been tested on simulated strokes on one face, not yet on real make-up. It ignores differences below about 3 mm.
- Both photos must come from the same camera, position and light. If they differ too much the app says so instead of guessing.
- Heavy liner shifts the tracked corner of the eye, so guides for the steps after it can be slightly off.
- When a hand covers the eye, the guide is placed from the rest of the face. In simulations it was usually off by 0.04-0.09 eye widths (1-3 mm), up to 0.2-0.3 (6-9 mm) very close to the camera.
- Very close up, with only the eye in view, the guide follows a picture of the eye taken moments before. So the mirror must see the whole face for a moment first.
- The tracker can also follow the mouth, but there is no lip look yet.
- Only the liner step has a check so far.

## Safety

Use products made for the eye area. If something burns or your eye waters, stop and rinse. This app gives make-up advice, not medical advice.

## Code

| File | Purpose |
|---|---|
| `recipes/*.json` | The looks: shapes in eye widths, colours and texts |
| `looks/` | The reference portrait and face chart of each look and, for trying on, the pigment of each look, a soft map of its light and shade, and where the face points are. All made from AI-generated portraits |
| `js/tryon.js`, `js/fitting.js` | Live try-on: foundation, contouring and pigment on the face mesh |
| `js/geometry.js` | Fits the shapes to a face |
| `js/render.js` | Simulated make-up and guide drawing |
| `js/moves.js` | The gestures (dots, strokes, pats, circles) acted out on the photo |
| `js/mirror.js`, `js/confidence.js` | Live mirror, and how the guide holds on when the eye is covered |
| `js/glue.js` | Makes the guide move with the skin, by comparing consecutive frames, and recognises the eye when the rest of the face is out of view |
| `js/align.js`, `js/check.js`, `js/inspect.js` | Liner check |
| `js/strings.js` | Texts in both languages |

To animate a move, a recipe step lists one entry in `moves` for each sentence in `how`: the gesture (`kind`), the points it runs along (`along`), the brush width (`size`) and the shapes it reveals (`paints`). `null` means there is nothing to show.

Tests need Node.js:

```
node test/geometry.test.mjs
node test/check.test.mjs
```

## Licence

Copyright (C) 2026 Lavinia Clara. Drag Mirror is free software under the [GNU Affero General Public License v3.0](LICENSE): if you distribute or host a modified version, you must share its source.

The `vendor/` folder holds [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 1.5.0 and its Face Landmarker model, by Google, under the Apache License 2.0. See `vendor/LICENSE` and `vendor/NOTICE`.
