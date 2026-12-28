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

## Step 3: texture mapping (built, waiting for approval)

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
