# Elevated Kava Lounge preview

One page for two rooms. It opens on a landing: scroll up the stairs to West Asheville, or down through the pink door to
Downtown. Plain HTML, CSS and JavaScript, with no build step and nothing to install.

## Run it

    python -m http.server 8130

Open http://127.0.0.1:8130/ from this folder. Add `?view=still` for the version without motion, or `?view=live` to play
the 3D even when your system asks for less motion.

## Change something

| To change | Edit |
| --- | --- |
| Hours and events | `js/schedule.js`, then run `node js/schedule.test.mjs` |
| Words, prices, photos | `index.html` |
| When the camera moves, and where to | `js/journey.js` |
| How the mirror ball looks and spins | `js/mirror-ball.js` |

## How the 3D works

Every scene is an ordinary photo plus a grayscale depth map, where white is near and black is far. `photo-layer.js` uses
both to redraw the photo from a slightly different spot, so near things slide past far ones as you scroll. Some photos
have an opening in them, like the glass in the door. The camera zooms into it while the next photo is drawn inside.

Each photo comes in three files: `name.webp`, `name-small.webp` for phones, and `name-depth.webp`.

The stage is the exception. The page shows `stage.webp`, and the walk uses `stage-empty.webp`, where the mirror ball has been
painted out so a live one can hang in its place.

If a photo is still loading, the plain picture shows in its place. `render-quality.js` lowers the resolution on slow
machines and falls back to the still page only if that is not enough.

## Credits

Designed and built by Bearly Technical. Photos belong to the lounge and its guests, and murals to the artists who painted them.
