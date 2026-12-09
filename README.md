# Afterlight

A first-person exploration game in an overgrown city, hundreds of years after the machines went dark.
Tonight the power came back on.

**Play:** https://tonyispht.github.io/overgrown/

- A seeded procedural district of tall towers you can walk into and climb
- Ivy, vines and tall grass that parts as you move, birds, thick fog, wet reflective streets
- A sphere bot that wakes with the grid and wanders the city, searching
- Wrecked cars in many colours (faded and ivy-draped), and a single motorcycle on its stand
- Security cameras on a few tower corners that sweep the intersections, follow you when you walk into view, and blink a red recording light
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
- [three.js](https://threejs.org/) and [fflate](https://github.com/101arrowz/fflate), MIT
