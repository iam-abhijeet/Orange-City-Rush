# Graphics upgrade report

One technique is added at a time. The next one starts only after Cyfer approves the screenshot.

## Step 1: high-poly mesh (approved 28 Dec 2026)

**Changed**
- Car, police jeep, auto-rickshaw and bike rebuilt as smooth lofted bodies (`js/shapes.js`, `js/vehicles.js`), with real window pillars, seats, steering wheel, mirrors and lamps.
- Curved tarpaulin canopy on the auto. Curved striped cloth canopy on the santra and chai stalls.
- Real wheels: grooved tyre, dished rim, five spokes, brake disc, hub nuts. Spoked wooden wheels on the santra carts.
- Rounded street lamp heads.
- Vehicles further than 34 m switch to a lighter version of the same model.

**Not changed in this step:** trees and buildings.

| Triangles | Before | After, near | After, far |
|---|---|---|---|
| Car | 3,944 | 22,398 | 3,396 |
| Police jeep | 4,808 | 28,516 | 6,184 |
| Auto | 2,088 | 17,196 | 1,898 |
| Bike | 2,076 | 13,648 | 2,056 |
| One wheel | 364 | 2,620 | 436 |

**Benchmark** (same spot, 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Draw calls | Triangles in view |
|---|---|---|---|---|
| Medium (phone) | 4.0 / 3.8 | 252 / 262 | 125 / 125 | 353k / 498k |
| High (PC) | 3.9 / 3.7 | 256 / 270 | 136 / 135 | 382k / 517k |

These FPS numbers only compare before with after. They do not predict FPS on a phone or PC.

**Tests:** 20 automated drives of 45 game-seconds each, every one riding car, auto and bike, with a police chase triggered: 0 errors, 0 broken positions. These ran without drawing. Pictures were checked separately.

**Not tested:** real iPhone or PC FPS, touch on a real phone, full 3-minute rounds. This game has no online host/join, so there was no 4-player test.

## Step 2: GPU instancing (approved 28 Dec 2026)

**Changed**
- New `js/instancing.js`: one model is drawn many times in a single call. Only items on screen (or whose shadow is) are drawn, with a lighter model for distance.
- Instanced now: 479 trees, 226 street lamps, 15 santra stalls, 4 chai stalls, 1,994 new string-light bulbs on 153 wires. People were already instanced; those off screen are now skipped.
- Trees rebuilt: rounder leaf clumps, trunks with roots and branches. Street lamps have a curved neck.
- String lights in Sitabuldi, Zero Mile, Sadar, Dharampeth and Santra Market, and on every stall. Six thin poles added in Santra Market to hold them.
- More people on the street: phone 14 to 20, PC 20 to 32.

Trees, lamps and stalls stay where they were; the collision map is identical before and after.

**Benchmark** (average of 4 places: Zero Mile, Wardha Road, Santra Market, Civil Lines; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles before / after | Draw calls before / after |
|---|---|---|---|---|
| Medium (phone) | 4.9 / 5.1 | 203 / 196 | 408k / 251k | 122 / 129 |
| High (PC) | 3.8 / 3.9 | 267 / 255 | 450k / 298k | 130 / 129 |

"Before" is step 1. These FPS numbers only compare before with after. They do not predict FPS on a phone or PC. One run of each build, so small FPS differences can be noise.

**Tests:** the same 20 automated drives as step 1 (45 game-seconds each, without drawing): 0 errors, 0 broken positions.

**Not tested:** real iPhone or PC FPS, touch on a real phone, full 3-minute rounds.

**Still to come:** the bulbs are plain bright colours. They start to glow in step 11 (bloom).

## Step 3: texture mapping (approved 28 Dec 2026)

**Changed** (all textures are painted in code in `js/surfaces.js`, nothing to download)
- Road: cracked asphalt, tar repair patches, oil stains, wheel tracks, dusty edges and chipped lane paint. Junctions have their own asphalt, so the old stretched streaks are gone.
- Old painted walls: rain streaks, damp stains, peeling paint with plaster and brick below, cracks, rust under window grills, dirt at street level. The wear is shifted per building.
- Tiled footpath with weeds and broken tiles, worn black and yellow kerbs, clay tiles on sloped roofs, new grass.
- Leaves on trees, bark on trunks, light wear on concrete, wood and cloth.
- Bug fixed: there were more signs than sign slots, so some boards showed the wrong text (High Court said "Garage"). Every board now has its own slot.

**Not changed:** vehicles and people. Vehicle paint and chrome come in step 7.

**Benchmark** (average of the same 4 places as step 2; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles before / after | Draw calls before / after |
|---|---|---|---|---|
| Medium (phone) | 5.1 / 4.5 | 198 / 221 | 251k / 253k | 129 / 131 |
| High (PC) | 3.8 / 3.6 | 263 / 280 | 298k / 301k | 129 / 131 |

"Before" is step 2. The first version was much slower (phone 356 ms), so texture filtering was made lighter and the ground, roads and sky are now drawn last. Texture memory grew from about 26 MB to about 65 MB (estimate). City loading took 0.7 s before and 1.0 s after on this computer, measured before the speed fixes. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions.

**Not tested:** real iPhone or PC FPS and memory, touch on a real phone, full 3-minute rounds.

## Step 4: procedural noise (approved)

**Changed**
- Roads and junctions now mix computed noise into the painted asphalt (`noiseMap` and `asphaltMaterial` in `js/surfaces.js`). The noise is worked out once at load and follows the world position.
- Stone chips held in tar, visible close to the camera.
- Older and newer tar: lighter, darker and dusty areas that differ along each road.
- The 28 m road picture is swapped with a mirrored part of itself along ragged noise edges, so the same cracks no longer repeat in a row.
- Lane paint is rubbed off in some places, and sand drifts in unevenly from the sides.

**Not changed:** cracks and patches are still flat colour. Real depth comes with normal maps in step 5.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles | Draw calls |
|---|---|---|---|---|
| Medium (phone) | 4.7 / 4.4 | 214 / 230 | 253k, same | 131, same |
| High (PC) | 3.6 / 3.5 | 275 / 284 | 301k, same | 131, same |

The heaviest case is a view filled with road: 220 to 283 ms on Medium, 300 to 341 ms on High.

"Before" is step 3, measured again next to step 4, so it differs a little from the step 3 table. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions.

**Not tested:** real iPhone or PC FPS, touch on a real phone, full 3-minute rounds.

## Step 5: normal maps (approved)

**Changed**
- Each main surface is now also painted as a height picture, and a normal map is made from it at load (`normalFrom` in `js/surfaces.js`).
- Potholes on roads and junctions, with broken edges, sloping sides and loose gravel.
- Cracks and repair patches catch the light on one side and fall dark on the other.
- Walls: windows sit back, sunshades and sills stand out, peeled paint is sunk in. Clay roof tiles are rounded. Footpath slabs are slightly uneven, with chipped kerbs.

**Not changed**
- Potholes are visual only: they do not shake or slow a vehicle, and the ground stays flat for driving. The collision map is identical to step 4.
- Grass, trees, props and vehicles have no normal map yet, to save speed.
- No water or shine yet. That is step 6.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles | Draw calls |
|---|---|---|---|---|
| Medium (phone) | 4.3 / 4.0 | 235 / 250 | 253k, same | 131, same |
| High (PC) | 3.4 / 3.2 | 294 / 313 | 301k, same | 131, same |

"Before" is step 4, measured again next to step 5, so it differs a little from the step 4 table. The normal maps add about 20 MB of texture memory (estimate). City loading took 1.8 s before and 2.2 s after, with four tests running at once. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions.

**Not tested:** real iPhone or PC FPS and memory, touch on a real phone, full 3-minute rounds.

## Step 6: roughness maps (approved)

**Changed**
- Roads and junctions have a painted roughness map, stored in the spare channel of the normal map, so it needs no extra texture lookup close up. Water is smooth, polished wheel tracks are half smooth, dust and gravel are rough.
- Rain puddles lie on the road and in the big potholes. They mirror the sky and get brighter at a low angle. The tar around them looks damp.
- Futala Lake has moving waves that mirror the sky, with sun glitter.
- Window glass and vehicle glass shine, dusty panes less. Alloy rims shine a little. Tyres stay matt.
- The shine comes from a sky formula in `js/gloss.js`. The sky dome uses the same colours.

**Not changed**
- Reflections show only the sky and sun, not buildings, vehicles or people. Real reflections come with step 13.
- Car paint and chrome are not shiny yet. That is step 7.
- Puddles are visual only: no splash and no slipping. The collision map is identical to step 5.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles | Draw calls |
|---|---|---|---|---|
| Medium (phone) | 4.0 / 4.0 | 247 / 253 | 253k, same | 131, same |
| High (PC) | 3.3 / 3.3 | 303 / 307 | 301k, same | 131, same |

"Before" is step 5, measured again next to step 6. The road normal maps grew from two to four channels, about 8 MB more texture memory (estimate). The lake was not one of the four places measured. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions.

**Not tested:** real iPhone or PC FPS and memory, touch on a real phone, full 3-minute rounds.

## Step 7: PBR materials (approved)

**Changed**
- Every part of a vehicle now carries its own roughness, metal and clear-coat values (`pbrMaterial` and `setSurfaces` in `js/gloss.js`, the parts table `MADE_OF` in `js/vehicles.js`).
- Paint has a hard, clear coat with a sharp sky reflection and a soft glow facing the sun.
- Bumpers on the car and the police jeep, and the jeep's bull bar, are now chrome. Before, they were body colour or black plastic.
- Rims are alloy, engine parts are cast metal, lamps look like glass. Tyres, seats and black plastic stay matt.
- The road stays rough, from step 6.

**Not changed**
- This is a light PBR shader written for this game, not three.js's own PBR material, which costs more on phones.
- Chrome reflects a sky formula and a dark band for houses, not the real buildings around it.
- Street furniture, stalls and signs do not have PBR materials yet.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles | Draw calls |
|---|---|---|---|---|
| Medium (phone) | 4.0 / 3.9 | 253 / 255 | 253k, same | 131, same |
| High (PC) | 3.2 / 3.2 | 309 / 310 | 301k, same | 131, same |

"Before" is step 6, measured next to step 7. This is the second of two runs. In the first, one of the eight views after the change (phone, road) read 365 ms against 319 ms; it did not repeat. A view filled with many vehicles was not measured. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical.

**Not tested:** real iPhone or PC FPS and memory, touch on a real phone, full 3-minute rounds.

## Step 8: ambient occlusion (approved)

**Changed**
- Soft dark patches lie under vehicles, each nearby tyre, people, trees, lamps, stalls, pillars and buildings (`js/contact.js`). They are worked out by formula and drawn with instancing: one draw call for things that stand still, one for things that move.
- Vehicle models have baked shading: darker under the sills, on faces that look down and deep inside the rims.
- The foot of walls and the road edge along the kerb are slightly darker.
- Fixed on the way: people walked with their feet sunk 16 cm into the footpath. They now stand on it. This changes the look only, not the game rules.

**Not changed**
- This is not a full-screen AO pass (SSAO), which costs too much on phones. Corners under balconies and between a building and its roof have no extra shading.
- The patches fade out between 55 and 95 m (people at 60 m).
- When a vehicle does a wheelie, its patch stays the same.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after | Triangles | Draw calls |
|---|---|---|---|---|
| Medium (phone) | 3.9 / 3.9 | 254 / 254 | 253k, same | 131 / 133 |
| High (PC) | 3.2 / 3.2 | 311 / 311 | 301k, same | 131 / 133 |

"Before" is step 7, measured next to step 8. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical.

**Not tested:** real iPhone or PC FPS and memory, touch on a real phone, full 3-minute rounds.

## Step 9: HDRI sky (approved)

**Changed**
- Two skies: **Monsoon evening** (rain clouds with a sunset behind them, the default) and **Moonlit night** (moon, stars, thin clouds). They replace the plain orange sky and the round clay clouds.
- Each sky is a high dynamic range panorama painted by the graphics card at load (`js/sky.js`). Phones get 1024x512, PCs 2048x1024. It is made in code, not a photo.
- Water, glass, paint and chrome now mirror the clouds of this panorama. The colour of the soft light comes from its average. Sunlight, moonlight and haze change with it.
- New "Sky" buttons on the rider screen and in the pause menu. The game remembers the choice.

**Fixed on the way**
- On Medium and Low quality (what phones use) a big flat disc with a jagged edge covered the middle of the sky, because the sky was further away than the view distance. This was there before the graphics upgrade. The sky is now always drawn at the far edge.
- While the city was loading, the game loop threw an error on every frame. This came in with step 2 and was on the live site until this step. The game started normally afterwards.
- The two riders on the choosing screen stood 16 cm deep in the footpath.

**Not changed**
- Windows, street lamps and headlights do not glow at night yet. That is step 11 and 12.
- No rain yet. That is step 14.
- The clouds do not move.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / evening / night | Frame ms before / evening / night | Triangles | Draw calls |
|---|---|---|---|---|
| Medium (phone) | 3.9 / 3.6 / 3.7 | 255 / 274 / 272 | 253k / 252k / 253k | 133 / 120 / 119 |
| High (PC) | 3.2 / 3.1 / 3.1 | 312 / 326 / 322 | 301k / 299k / 300k | 133 / 120 / 120 |

"Before" is step 8, measured in the same session. Part of the extra cost on Medium is that the whole sky is now drawn, not only its rim. The panorama takes about 5 MB (phone) or 21 MB (PC) of texture memory (estimate). These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Sky buttons clicked on a phone-size and a PC-size screen: the sky changed, the choice survived a reload, and switching six times did not add textures. Loading with the real game loop running: 0 errors.

**Not tested:** real iPhone or PC FPS and memory, how the skies look on a real iPhone, touch on a real phone, full 3-minute rounds.

## Step 10: soft shadows (approved)

**Changed**
- Shadow edges are crisp at the foot of an object and get softer the further the shadow falls (percentage-closer soft shadows, `js/shade.js`).
- Tree crowns let round spots of light through, so tree shade is dappled instead of one flat dark patch.
- Medium quality (phones) now shows tree, lamp and stall shadows. Before, only people and vehicles had them there.
- Shadows fade out at the end of their range instead of stopping at a line, and most of the range now lies ahead of the camera. The shadow map moves in whole pixels, which should stop edges from crawling while driving (checked on still pictures only).
- Sunlight and moonlight are about 20% stronger and the soft sky light about 10% weaker, otherwise the shade was hard to see.

**Not changed**
- Houses cast shadows on High only. Low quality has no sun shadows, only the contact shade of step 8.
- The spots of light do not move with the wind.

**Benchmark** (evening, average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | FPS before / after | Frame ms before / after |
|---|---|---|
| Medium (phone) | 3.6 / 3.3 | 276 / 299 (+8%) |
| High (PC) | 3.0 / 2.9 | 338 / 349 (+3%) |

Triangles and draw calls of the main picture are the same. The new shadow casters on Medium are extra work that these counters do not show. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop: 0 errors. Sky buttons still work. Pictures checked on High in both skies, on Medium and Low in the evening.

**Not tested:** real iPhone or PC FPS, how the shadow edges look in motion on a real screen, touch on a real phone, full 3-minute rounds.

## Step 11: emissive maps + bloom (approved)

**Changed**
- Windows light up: every window has its own lamp, colour and curtain, and more than half stay dark. Open shops glow under their shutters. In the evening the same lights are on, but weaker.
- About 60% of the shops got a neon frame around their sign. Sign boards, street lamps and string lights shine.
- Vehicles with a driver have headlights and tail lights on. Tail lights get brighter while braking. Parked vehicles stay dark. Police beacons glow.
- Street lamps and shops throw a warm pool of light on the ground.
- Bloom (`js/post.js`): the scene is drawn into a high dynamic range picture, and everything brighter than white gets a soft glow. Used on Medium and High. Low keeps the lights without the glow.

**Not changed**
- Headlights do not light the road yet. The visible beam is step 12.
- Lamp light falls on the ground only, not on people and vehicles standing under the lamp.
- Reflections in puddles still show the sky, not the lamps. That is step 13.

**Benchmark** (average of the same 4 places; 1280x720, software rendering on a cloud CPU with no graphics card)

| Quality | Sky | FPS before / after | Frame ms before / after | Triangles before / after |
|---|---|---|---|---|
| Medium (phone) | evening | 3.7 / 3.2 | 271 / 311 (+15%) | 252k / 258k |
| Medium (phone) | night | 3.6 / 3.3 | 275 / 306 (+11%) | 253k / 258k |
| High (PC) | evening | 3.1 / 2.8 | 321 / 362 (+13%) | 300k / 305k |
| High (PC) | night | 3.1 / 2.8 | 322 / 358 (+11%) | 300k / 306k |

"Before" is step 10, measured in the same session. This is the most expensive step so far. Window brightness was turned down after this measurement; the amount of work per frame is the same. These numbers do not predict FPS on a phone or PC. If a phone is too slow, automatic quality goes to Low, which skips the glow.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop: 0 errors. Switching the sky several times: number of textures stays the same, 0 errors. Pictures checked in both skies on High, and at night on Medium and Low.

**Not tested:** real iPhone or PC FPS and memory, high dynamic range drawing on a real iPhone (if the phone does not support it, the game draws without glow), touch on a real phone, full 3-minute rounds.

## Step 12: volumetric headlight beams (approved)

**Changed**
- Every vehicle with a driver has visible light beams in the damp air (`js/beams.js`): two for cars and police, one for autos and bikes. They reach 19 m, are thick near the lamp and thin at the edge, with slowly drifting mist inside.
- The road in front of the vehicle is lit, up to the same distance.
- Beam and road light stop at a wall instead of shining through the house.
- Strong at night, faint in the monsoon evening.
- As asked, beams go first when the game is slow: with automatic quality, below 50 FPS the beams switch off, and only after that the whole quality goes down.

**Not changed**
- Headlights do not light walls, people or other vehicles, only air and road.
- Where the light of three or four vehicles falls on the same spot, the road turns almost white.
- Low quality has no beams.

**Benchmark** (1280x720, software rendering on a cloud CPU with no graphics card)

Same place, player driving at night with three other vehicles ahead, beams switched off and on in turn, 11 frames each:

| Quality | FPS off / on | Frame ms off / on |
|---|---|---|
| Medium (phone) | 2.5 / 2.4 | 396 / 416 (+5%) |
| High (PC) | 2.3 / 2.2 | 432 / 454 (+5%) |

In the usual 4 places, where few headlights are in view, the evening result is within 2% of step 11. Beams add 2 draw calls. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop and switching the sky: 0 errors. Automatic quality with a pretended 24 FPS: beams off first, then Low; with a pretended 58 FPS: nothing changes.

**Not tested:** real iPhone or PC FPS, how the beams look in motion on a real screen, touch on a real phone, full 3-minute rounds.

## Step 13: planar reflections (approved)

**Changed**
- Puddles and the lake show the real city: houses, vehicles, people, neon signs, string lights (`js/mirror.js`). Before, they only showed the sky.
- New damp stretches on the road with a soft, blurred sheen of shop lights and signs.
- No ray tracing: the city is drawn a second time, small (34% of screen size on Medium, 45% on High), from a camera mirrored below the water.
- To save time the reflection is redrawn on every second frame, leaves out houses beyond 90 m (Medium) or 140 m (High), and leaves out thin wires.
- As asked, it switches off early when the game is slow: with automatic quality, below 50 FPS the beams go first, then the reflections, and only then the whole quality.

**Not changed**
- Footpaths and window glass do not mirror the city.
- Headlight beams and their light on the road are not in the reflection.
- Low quality has no reflections, only the sky in the water as before.

**Benchmark** (1280x720, software rendering on a cloud CPU with no graphics card, night)

| Place | Medium (phone) ms, step 12 / 13 | High (PC) ms, step 12 / 13 |
|---|---|---|
| Zero Mile | 377 / 381 | 467 / 462 |
| Road | 415 / 527 | 502 / 570 |
| Market | 297 / 334 | 343 / 371 |
| Civil Lines | 298 / 304 | 326 / 352 |
| Average | 347 / 387 (+11%) | 410 / 439 (+7%) |
| Average FPS | 2.9 / 2.6 | 2.4 / 2.3 |

Runs differ by several percent; an earlier pair of runs gave +14% and +10%. A reflection redraw is 45 to 100 draw calls and 107,000 to 333,000 triangles. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop and switching the sky: 0 errors. Automatic quality with a pretended 24 FPS: beams off, reflections off, then Low; with a pretended 58 FPS: nothing changes.

**Not tested:** real iPhone or PC FPS, how the reflections move on a real screen, touch on a real phone, full 3-minute rounds.

## Step 14: particle system (approved)

**Changed**
- Rain in both skies, lighter at night (`js/particles.js`). Showers grow and fade over about two minutes. Drops slant when you drive and glow under street lamps.
- Splashes where drops land: small rings and jumping drops on road, footpath, roofs and lake.
- Dry under the metro line, station and roofs: the city is drawn once from above into a height map and drops stop at it.
- Tyre smoke when drifting, braking hard, sliding or pulling away. Other cars and police make it too.
- Water spray behind wheels on the road above about 20 km/h, more when it rains harder.
- Smoke from damaged vehicles is now soft smoke instead of solid balls.
- Up to 2,200 drops, 520 splashes and 340 puffs on High; 1,100, 260 and 200 on Medium; 350, 0 and 90 on Low. Three draw calls in all.

**Not changed**
- Trees and vehicles do not stop the rain. Drops do not run down windows.
- No skid marks and no rain sound.
- Particles are not in the reflections, and headlight beams do not light the smoke.
- The rain cannot be switched off in the menu.

**Benchmark** (1280x720, software rendering on a cloud CPU with no graphics card)

Particles switched off and on in turn while standing in smoke, median frame ms, 2 places:

| Quality | Night off / on | Evening off / on | Average |
|---|---|---|---|
| Medium (phone) | 422 / 388 | 393 / 449 | 407 / 418 (+3%), 2.5 / 2.4 FPS |
| High (PC) | 415 / 469 | 546 / 513 | 481 / 491 (+2%), 2.1 / 2.0 FPS |

The cloud machine was noisy today: single places moved by up to 22% in both directions. A second comparison, step 13 against step 14 in 4 places at night, gave +15% on Medium and 0% on High. So the cost is probably small, but this is less certain than in earlier steps. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop and switching the sky: 0 errors. Automatic quality still drops beams, then reflections, then the whole quality.

**Not tested:** real iPhone or PC FPS, how rain and smoke move on a real screen, touch on a real phone, full 3-minute rounds.

## Step 15: motion blur (approved)

**Changed**
- When you drive fast, road, houses, trees and people smear along the direction they pass (`js/blur.js`). It starts at about 40 km/h and is full at about 86 km/h. Things nearby smear most, the far end of the street and the sky stay sharp.
- Your own vehicle stays sharp. A police car beside you at the same speed also stays sharp, oncoming traffic smears more. This works for the four nearest moving vehicles.
- The smear is limited to 3.4% of the picture height.
- Turning the camera does not blur, so looking around stays clear.
- As asked, it switches off early when the game is slow: with automatic quality, below 50 FPS first the beams, then the reflections, then the blur, and only then the whole quality.

**Not changed**
- No blur on foot, when driving slowly, or on Low quality.
- Score, map and buttons are never blurred.
- Shadow and spray around your vehicle smear with the road.
- Motion blur cannot be switched off in the menu.

**Benchmark** (1280x720, software rendering on a cloud CPU with no graphics card)

Driving at 26 m/s with full blur, blur switched off and on in turn, median frame ms, 2 places:

| Quality | Night off / on | Evening off / on | Average |
|---|---|---|---|
| Medium (phone) | 388 / 441 | 378 / 428 | 383 / 435 (+13%), 2.6 / 2.3 FPS |
| High (PC) | 432 / 524 | 500 / 520 | 466 / 522 (+12%), 2.1 / 1.9 FPS |

On foot, without blur, step 14 against step 15 in 4 places at night: Medium 362 / 380 ms (+5%), High 411 / 437 ms (+6%), because the depth picture is kept all the time; part of this can be noise. These numbers do not predict FPS on a phone or PC.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop and switching the sky: 0 errors. Automatic quality with a pretended 24 FPS: beams off, reflections off, blur off, then Low; with a pretended 58 FPS: nothing changes.

**Not tested:** real iPhone or PC FPS, how the blur feels in motion on a real screen, touch on a real phone, full 3-minute rounds.

## Step 16: colour grade (built, waiting for approval)

**Changed**
- A last pass turns the game colours into film colours (`js/grade.js`), with its own setting for the evening and the night.
- Bright lamps, neon and headlight pools fade softly towards white instead of turning into flat white patches.
- More contrast, cooler shadows, warmer highlights, slightly calmer greens.
- Corners a little darker and a very fine moving film grain.
- Average brightness stays close to before: evening about 3% darker, night about 1% brighter over 12 views each.
- On Low quality too, so the look does not jump when automatic quality steps down.

**Not changed**
- Score, map, buttons and menus are not graded.
- No black film bars, because they would take away playing area.
- The grade cannot be switched off in the menu.

**Benchmark** (1280x720, software rendering on a cloud CPU with no graphics card)

Grade switched off and on in turn, median frame ms, 2 places, evening and night averaged:

| Quality | ms off / on | FPS off / on |
|---|---|---|
| Low (phone) | 133 / 150 (+13%) | 7.5 / 6.7 |
| Medium (phone) | 323 / 319 (no measurable difference) | 3.1 / 3.1 |
| High (PC) | 500 / 466 (no measurable difference) | 2.0 / 2.1 |

On Low the picture now needs one extra pass on phones, which it did not have before. The other two already had that pass.

**All 16 steps together**, first version against now, evening, 4 places, average frame ms:

| Quality | Before step 1 | After step 16 |
|---|---|---|
| Medium (phone) | 225 ms, 4.4 FPS | 394 ms, 2.5 FPS (+75%) |
| High (PC) | 315 ms, 3.2 FPS | 477 ms, 2.1 FPS (+51%) |

So the game is clearly heavier than it was. Whether a real phone still holds 60 FPS is not known and has to be tried on a phone. If it does not, automatic quality switches off beams, reflections and blur in that order, then lowers the quality. On phones the quality itself only goes down below 27 FPS.

**Tests:** the same 20 automated drives (45 game-seconds each, without drawing): 0 errors, 0 broken positions. Collision map identical. Loading with the real game loop and switching the sky: 0 errors. Automatic quality order unchanged.

**Not tested:** real iPhone or PC FPS and memory, how the colours look on a phone screen, touch on a real phone, full 3-minute rounds. The game has no online host or join, so 4-player play was not tested.
