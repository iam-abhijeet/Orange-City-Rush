# Orange City Rush

**Play now: https://iam-abhijeet.github.io/Orange-City-Rush/**

A third-person open-city 3D browser game set in a sunny, cartoon version of Nagpur. Three minutes of golden-hour hungama: ride under the metro on Wardha Road, stun the Sitabuldi crowds with a toy foam blaster, grab santre and chai, and shake off the toy police.

Works on phones (touch controls) and laptops (keyboard and mouse). No install, no login.

## Characters

| Character | Look |
|---|---|
| Prince, the Hero | Gold-rimmed glasses, big moustache smile, olive zip-up jacket, white sneakers |
| Princess, the Heroine | Long wavy hair, round glasses, white kurti with a red dupatta. Santra stalls heal her double. |

## How to play

- You have 3 minutes to score as much as you can.
- Walk, drive cars, auto-rickshaws and bikes, and stun pedestrians with the foam blaster.
- Chaos raises your wanted stars and brings toy police jeeps. Escape them for a bonus.
- Getting busted costs 20% of your score and sends you back to Zero Mile.
- Chai and santra stalls give health. The garage in Dharampeth repairs and repaints your ride.

## Places

A compact Nagpur with Wardha Road, Kamptee Road, Amravati Road, Inner Ring Road and more; areas like Sitabuldi, Civil Lines, Sadar, Dharampeth, Futala Lake, Railway Station, Santra Market and MIHAN; an elevated metro with a moving train and the Zero Mile Stone.

## Controls

| | Laptop | Phone |
|---|---|---|
| Move | WASD or arrows | Left joystick (on foot) |
| Look / zoom | Mouse drag / scroll | Drag on the right side |
| Sprint (nitro in a vehicle) | Shift | NITRO button |
| Jump (drift, or wheelie on a bike) | Space | DRIFT button |
| Aim / fire | Hold right mouse / left click | AIM / FIRE buttons |
| Reload | R | R button |
| Enter or exit rides, buy at stalls | E | E button |
| Horn | H | HORN button |
| Steer while driving | A / D | Left and right steering buttons, GAS and BRAKE |
| Pause | Esc | Pause button |

## Tech

- [three.js](https://threejs.org) r170; every model is built in code, nothing to download.
- Cracked roads, old walls, tiles, grass and leaves are textures painted in code (`js/surfaces.js`).
- Computed noise on the roads adds stone chips, light and dark tar, dust and worn lane paint, and hides the repeat of the road picture.
- Normal maps drawn in code give depth to potholes, cracks, footpath tiles, windows, roof tiles and peeled paint. They fade out with distance to save speed.
- Roughness maps decide what shines: puddles, Futala Lake, window glass and alloy wheels mirror the sky (`js/gloss.js`), while dust, plaster and tyres stay matt.
- Vehicles use metal / roughness / clear-coat (PBR) materials: glossy paint, chrome bumpers, alloy rims, matt rubber and plastic.
- Ambient occlusion: soft dark patches where vehicles, people, trees, lamps, stalls and buildings meet the ground (`js/contact.js`), plus shading baked into the vehicle models.
- Two high dynamic range skies painted in code (`js/sky.js`): Monsoon evening and Moonlit night. The same panorama is the backdrop, the reflection in water, glass and paint, and the source of the soft light. Choose one on the rider screen or in the pause menu; the game remembers it.
- Soft shadows (`js/shade.js`): crisp where they touch their owner and softer the further they fall. Tree crowns let round spots of light through. On Medium, trees, lamps, stalls, people and vehicles cast shadows; on High, houses too.
- Light of its own (`js/lights.js`): windows, open shops, neon frames, sign boards, street lamps, string lights, headlights, tail and brake lights and police beacons shine, strongest at night. Bloom (`js/post.js`): the scene is drawn in high dynamic range and everything brighter than white gets a soft glow. Low quality keeps the lights but skips the glow.
- Headlight beams (`js/beams.js`): the light scattered in the damp air is added up along every line of sight through the cone, and the road ahead is lit. Beams stop at walls. Medium and High only; with automatic quality they are the first thing switched off when the game drops below 50 FPS.
- Planar reflections (`js/mirror.js`): the city is drawn a second time, small, from a camera mirrored below the water. Puddles, damp stretches of road and the lake show houses, vehicles, signs and lights. No ray tracing. Medium and High only; with automatic quality they are switched off second, after the beams.
- Particles (`js/particles.js`): rain, splashes, tyre smoke and wheel spray, all moved by the graphics card in three draw calls. A height map of the city, drawn once from above, keeps it dry under the metro line and roofs. Showers grow and fade; street lamps light the drops. Low quality has fewer drops and no splashes.
- Motion blur (`js/blur.js`): above about 40 km/h the road and houses smear along the path they take across the picture, worked out from the depth of every pixel. Your own vehicle stays sharp, other vehicles blur by the difference in speed. Medium and High only; with automatic quality it is switched off third, after the beams and reflections.
- Colour grade (`js/grade.js`): the last pass over the picture, with its own setting for each sky. Lamps and neon roll off softly instead of turning flat white, shadows are cool and highlights warm, corners are slightly darker, and a fine film grain lies over it. On every quality level.
- Trees, lamps, stalls, string lights and people are drawn with GPU instancing (`js/instancing.js`).
- Vehicles are smooth high-poly models (`js/shapes.js`, `js/vehicles.js`) with a lighter version for distance. Progress is in [REPORT.md](REPORT.md).
- Plain HTML and JavaScript modules (`index.html` and `js/`), no build step, served as is by GitHub Pages.

## Links

- Live game: https://iam-abhijeet.github.io/Orange-City-Rush/
- Repository: https://github.com/iam-abhijeet/Orange-City-Rush
- Also by the same author: [Lost Island Camp](https://iam-abhijeet.github.io/lost-island-camp/)
