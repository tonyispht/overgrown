# Afterlight

A first-person exploration game in an overgrown city, hundreds of years after the machines went dark.
Tonight the power came back on.

**Play:** https://tonyispht.github.io/overgrown/

- A seeded procedural district of tall towers you can walk into and climb
- Ivy, vines and tall grass that parts as you move, birds, thick fog, wet reflective streets
- A dormant sphere bot: a security camera that sees you, or touching it, makes it glow and sound its alarm, then it rolls after you. Run and hide and it times out and sleeps again. If it reaches you, you wake in a locked cell of the prison and can only get out by sleeping in the bed
- Street furniture at the kerbs (dumpsters, bins, hydrants, stop signs), a unique set of street names per city on the street-name posts, and traffic lights that are mostly dead, a few still cycling, blinking amber or flickering
- An endless road out of the city: it leaves by the starting street, drawn by the same wet reflective asphalt shader as the city streets (centre dashes, worn edge lines, moss creeping in the further you go), and winds south for ever, bending differently in every city. The forest streams in 48 m at a time and gets thicker and darker; swamps spread through it with still, reflective water that slows you to a wade while the road stays a dry causeway. Old wrecks litter it (in the lanes, across it, in pile-ups, in ditches, sunk in the water) and the kit's road signs lean or lie in the weeds (`src/forestmap.js`, `src/swamp.js`, `src/wilds.js`, `src/forest.js`)
- A campfire and a bedroll: press F (or the fire button) to light a fire in front of you, stand near it to lay out your bedroll, then step onto the roll and sleep a few hours. The time of day moves on and the fire burns down to embers (`src/camp.js`)
- Wrecked cars in many colours (faded and ivy-draped), and a single motorcycle on its stand
- Security cameras on a few tower corners that sweep the intersections, follow you when you walk into view, and blink a red recording light
- Interior partition walls: a corridor and rooms with doorways on every floor of every standing tower; windows turn clear from the inside
- A locked security HQ: a pin pad beside its door, a different 4-digit code in every city (written on a note taped to a lamp post), and inside a command centre whose monitors show live views from the cameras outside, plus a fourth feed from inside the prison cell block (`src/prison.js`; every cell door is shut and locked), where a creepy doctor stands about and walks the corridor past the cell doors
- Climb the ivy up tower walls to the rooftops, and back down again
- Four graphics levels; Ultra adds light scattering in the fog, sun rays, contact shading and thicker wet grass
- Touch: left thumb moves (a little push walks, all the way runs), right thumb looks
- Keyboard and mouse: WASD, Shift to run, drag to look

## Build

```sh
npm install
npm run build   # writes index.html, a single self-contained file
npm test        # walks into every tower and climbs it
```

## Credits and licenses

- Buildings: [Building Generator](https://github.com/tonyispht/building-generator), copied into
  `vendor/building-generator/` under its own `LICENSE.txt`
- Robot: "Sphere Bot" by 3DHaupt, **CC BY-NC-SA 4.0 (non-commercial)**. See [assets/CREDITS.md](assets/CREDITS.md)
- Cars: "Car accident" by SenYul, **CC BY-NC 4.0 (non-commercial)**
- Motorcycle: "Motorcycle" by Vlad, CC BY 4.0
- Security camera: "Security Camera" by Bryan, CC BY 4.0
- Pin pad: "Security Pin Pad" by KurtSteiner, CC BY 4.0
- Road signs: "Modular kit city builder starter kit", supplied by the project owner; author and licence to be added to [assets/CREDITS.md](assets/CREDITS.md)
- Street props (dumpster, traffic light, signs) and the prison cell block: models supplied by the project owner; author and licence to be added to [assets/CREDITS.md](assets/CREDITS.md)
- [three.js](https://threejs.org/) and [fflate](https://github.com/101arrowz/fflate), MIT
