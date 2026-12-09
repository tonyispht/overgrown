# sphere-bot.glb

"Sphere Bot" by [3DHaupt](https://sketchfab.com/dennish2010), from
https://sketchfab.com/3d-models/sphere-bot-6c3a32958c2d43cdbf12a7109616bdbe

License: [CC BY-NC-SA 4.0](http://creativecommons.org/licenses/by-nc-sa/4.0/): credit the author,
**non-commercial use only**, and share adapted versions under the same license.

Changes made here: floor plane removed, animation keys resampled, textures resized to 512 px WebP,
some vertex data quantized. This adapted file is shared under CC BY-NC-SA 4.0.

The built `index.html` embeds this model, so the same terms apply to it as shipped.

# wreck-near.bin, wreck-far.bin, wreck.webp

"Car accident" by [SenYul](https://sketchfab.com/senyul), from
https://sketchfab.com/3d-models/car-accident-a128ac6a8afd48da94f67c1ffa76da56

License: [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/): credit the author,
**non-commercial use only**.

Changes: ground patch removed, aligned and simplified (`prepare-wreck.mjs`), repainted in the game.

# bike-*.bin, bike*.webp

"Motorcycle" by [Vlad](https://sketchfab.com/vlad-vhm), from
https://sketchfab.com/3d-models/motorcycle-d2491be97414453ea6c1f2e13b6db4a5

License: [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/): credit the author.

Changes: rescaled and simplified (`prepare-bike.mjs`), textures compressed.

# security-camera.glb

"Security Camera" by [Bryan](https://sketchfab.com/BryanSanchinolo), from
https://sketchfab.com/3d-models/security-camera-7da2489681d749fda57ffdf1db9f0419

License: [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/): credit the author.

Changes: repacked as one GLB, lens picture dropped (the game gives the lens its own glass material), mounted and animated in code.

# security-pin-pad.glb

"Security Pin Pad" by KurtSteiner (Sketchfab).

License: [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/): credit the author.

Changes: repacked as one GLB with the textures compressed to webp, scaled and mounted on a wall plate in code.

# street-props.glb

"Street and city props (dumpster, traffic light)", a low poly metal street props pack supplied by the project owner.
Author and licence: **not recorded yet. Fill in before publishing.**

Changes: textures compressed to webp, normal map dropped, each prop re-centred and instanced in code; the traffic-light lamps and the street-name plates are drawn by the game.

# prison.glb (+ prison.json)

"Prison game environment concept", a two-storey cell block supplied by the project owner.
Author and licence: **not recorded yet. Fill in before publishing.**

Changes: made by `prepare-prison.mjs`: every node baked into world space, the floor moved to y = 0, all 16 cell doors swung shut, textures compressed to webp, normal maps dropped. Locks, lights and collision are added in code.

# doctor.glb

"The Doctor/Torturer - animated", a rigged character with Idle and Walk With Case animations, supplied by the project owner.
Author and licence: **not recorded yet. Fill in before publishing.**

Changes: made by `prepare-doctor.mjs`: textures repacked as 1024 px webp, normal maps dropped, T-Pose clip removed.

# road-tile.webp and road.glb (from the modular kit)

"Modular kit city builder starter kit", supplied by the project owner. Only the straight asphalt tile ("kit01") and 22 road signs on poles ("kit36"-"kit42", "kit47"-"kit61") are used.
Author and licence: **not recorded yet. Fill in before publishing.**

Changes: made by `prepare-road.mjs`: the tile cropped from the texture atlas, the signs baked upright with their base at the origin and their share of the atlas cropped to webp. The game weathers the asphalt and tilts the signs in code.
