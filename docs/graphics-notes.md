# Graphics notes

Read this before working on how the game looks or feels (effects, lighting, "make it prettier"). It records what was
tried and decided, so it isn't done twice.

## Where things stand

- The page draws everything on one 2D canvas (`src/page/game.js`). Zones (`src/page/zones.js`, `zones_art.js`) give each
  dungeon four looks, drawn in code. No image files, no image generation.
- Prettification was paused on purpose (December 2026). The zones were the last step. Don't start more without asking.

## WebGL / GLSL: tried, not worth it (for now)

A prototype put an optional WebGL pass over the finished canvas: each frame the canvas went to a texture, and one shader
added a soft glow round bright things (a threshold, then a blur at quarter size), a tint toward the zone's colour, a
vignette and a little film grain. It sat on a local branch, `glsl-fx` (not merged, not pushed).

- It worked, and was only drawing: nothing moved, so no hit box was out of line. In still screenshots the glow was
  visible round torches, fire and coins, strongest in warm zones (the Furnace), weaker in cold ones (the Frostvault).
- The gain was modest for what it adds: a second canvas, a texture upload every frame (the main cost on phones, never
  measured on a real one), shader code to keep, and software GL needed to test in headless Edge.
- Leaving the 2D canvas for WebGL entirely means redrawing about 3,000 lines of `game.js`. Looks alone don't justify it.
- If anything ever bends or warps the picture, sprites stop lining up with their hit boxes. Keep effects additive.

## If a glow is wanted later: the canvas-only way

What people recommend (and no benchmark on phones was found, so measure on one):

- Don't use `shadowBlur` for glow: it is slow, far slower in Firefox than Chrome. MDN's advice is to cache repeated
  drawing in an offscreen canvas.
- Draw one soft radial gradient once into a small offscreen canvas (per zone, in its torch colour), then each frame
  stamp it with `drawImage` where the torches, fire and coins are, with `globalCompositeOperation = 'lighter'`
  (additive). About 30 lines, works in every browser, stays on the 2D canvas.
- Safari doesn't support `ctx.filter`, so don't build on it.

Sources: MDN "Optimizing canvas"; Mozilla bugs 1190398 (shadowBlur speed) and 762973 (`lighter` speed); Apple's canvas
compositing guide.

## Rules to keep when changing looks

- Drawing only: no change to physics, rules, the generator or the api (so no start date is needed).
- Never darken or hide a hazard to make a scene moody. A glow must not cover an obstacle.
- Check 320 and 375 px wide, `prefers-reduced-motion` (`CALM` in `game.js`), and a real phone's frame rate.
- Text on the canvas must fit the screen; callouts must not print over each other (`say()` stacks them).
