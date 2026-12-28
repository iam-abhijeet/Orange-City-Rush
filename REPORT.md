# Graphics upgrade report

One technique is added at a time. The next one starts only after Cyfer approves the screenshot.

## Step 1: high-poly mesh (built, waiting for approval)

**Changed**
- Car, police jeep, auto-rickshaw and bike rebuilt as smooth lofted bodies (`js/shapes.js`, `js/vehicles.js`), with real window pillars, seats, steering wheel, mirrors and lamps.
- Curved tarpaulin canopy on the auto. Curved striped cloth canopy on the santra and chai stalls.
- Real wheels: grooved tyre, dished rim, five spokes, brake disc, hub nuts. Spoked wooden wheels on the santra carts.
- Rounded street lamp heads.
- Vehicles further than 34 m switch to a lighter version of the same model.

**Not changed yet:** trees and buildings. Trees get rounder with instancing in step 2.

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
