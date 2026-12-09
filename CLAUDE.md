# Afterlight: project notes for Claude

Don't ask what this project is; work from this file.

## Links
- Play: https://tonyispht.github.io/overgrown/
- Repo: https://github.com/tonyispht/overgrown (branch main; GitHub Pages serves index.html from the root)
- When delivering or updating the game, give the user both links.

## What it is
First-person explorable post-apocalyptic overgrown city, three.js. Story: an AI destroyed almost everyone and itself, and hundreds of years later the grid comes back on (street and building lights). Seeded procedural district of tall towers you can walk into and climb. Ivy, vines, tall grass that parts as you move, birds, thick fog, wet reflective streets (no rain). A sphere bot sleeps as a dormant ball until a security camera sees the player or the player touches it; then it glows, sounds an alarm, rolls after the player, and (if it catches him) locks him in the prison until he sleeps in the bed. A road leaves the city to the south into a much thicker, darker forest, lined with wrecked cars and road signs. Wrecked cars and a few motorcycles. Four graphics levels; Ultra adds fog light scattering, sun rays, contact shading, thicker grass. Touch controls (left thumb moves, right thumb looks) plus keyboard and mouse.

The game starts in Deep night so the lights coming on look good. A button cycles Gloaming, Pale morning and Deep night.

## Layout
- `index.html`: the BUILT single-file game (about 6.5 MB). Never edit by hand; rebuild and commit it with source changes.
- `page.html`: HTML/CSS shell. `build.mjs` bundles everything into index.html with esbuild.
- `src/`: main.js (renderer, moods, intro story, power-on, game loop, HUD), shared.js (uniforms U, SUN, fog, noise/power GLSL), lights.js (street lamps, skyline, cranes), towers.js, lots.js (seeded layout), ground.js, greens.js and flora.js (ivy, grass), life.js (birds, air), robot.js, wrecks.js (cars, bikes), climb.js (ivy climbing and rooftop descent), cameras.js (security cameras on tower corners; placement is `placeCameras` in lots.js), hq.js (locked security HQ: door slab, pin pad, per-city code, lamp-post note, command-centre interior; `placeHQ` in lots.js picks the tower), feeds.js (live camera feeds drawn to render targets for the monitors), prison.js (also holds the animated doctor who stands and patrols past the cells; assets/doctor.glb from `assets/prepare-doctor.mjs`; the prison cell block as its own scene: fourth camera feed, locked cells, jail collision and bed; assets/prison.glb and prison.json come from `assets/prepare-prison.mjs`), forestmap.js (the infinite road and the swamps as pure functions of x,z: `roadX(z)`, `swampAt`, also emitted as GLSL for the ground shader; `setForestSeed`), swamp.js (moving texture window of `swampAt`), wilds.js (streams the forest in 48 m lengths along the road: trees, wrecks, signs, grass, colliders; deterministic per seed) and forest.js (the kit's road signs only; the road surface is drawn by the ground shader in ground.js; assets/road.glb comes from `assets/prepare-road.mjs`), camp.js (campfire, bedroll and sleeping; F key and #camp button; time of day advances), the forest trees, shrubs and the road's wrecks are made in `makeScatter` in greens.js, the forest floor in the ground shader), props.js (kerb props, street-name posts with a seeded unique name per street, traffic lights), glb.js (GLB loader helpers), hqui.js (keypad and note UI), solids.js (props you cannot walk through), materials.js, post.js and ultra.js (post effects), audio.js, worker.js
- `vendor/building-generator/`: the user's Building Generator, copied in. `assets/`: models and credits.
- `src/rooms.js` (partition walls: corridor plus rooms on every floor, built in `src/tower.js` with the generator output) and `src/tower.js`.
- `test/walk-test.mjs`: a robot walks into and climbs every tower (`npm test`). `test/climb-test.mjs`: a robot climbs ivy to the roof and back down (`npm run test:climb`).

## Key details
- Moods: the `MOODS` array in src/main.js (fog, sky, sun, exposure, lamp strength...). Default comes from localStorage key `afterlight-mood-v2`, default 2 (Deep night). `applyMood()` applies it.
- Power-on: `U.power` uniform and `powerAt` in main.js; lights spread outward from the player's origin.
- Intro text lives in main.js. Seed defaults to 2371 and is stored in localStorage.

## Workflow (saves tokens)
1. add_repo tonyispht/overgrown with push access, then `git clone --depth 1` into /home/claude/overgrown. Don't pre-check or explore the whole repo.
2. grep src/ for what the user mentions; don't read whole files.
3. `npm install`, edit src/, `npm run build`, `npm test`.
4. Commit src plus index.html and push to main.
5. Finish with both links and a one-or-two-sentence summary. No long recaps.

## Licenses (keep in README and assets/CREDITS.md)
Robot is CC BY-NC-SA, cars CC BY-NC, motorcycle CC BY. three.js and fflate are MIT.
