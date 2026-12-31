# Progress

Last updated 29 December 2026. Version 2.4.0 adds a real sense of speed, engine sounds worked out live, and a rounded interface. 2.3.0 added a career and real clouds, 2.2.0 car customising, 2.1.0 rebuilt the traffic, and 2.0.0 replaced the road, the vehicle physics, the scoring and the interface. It comes as two ZIPs in `release/`: `revsector-2.4.0-private.zip` with every car, not to be shared, and `revsector-2.4.0.zip` with the three cars whose licences allow it. Version 2.3.0's source is in `backup/before-2.4.0/`.

## After 2.4.0, not packaged yet

### Release polish

- **Crashes.** A crash now spins the car out on locked wheels, in slow motion, with sparks, glass, broken trim and smoke. The camera swings out to show it. The sound is folding metal, plastic and glass. Scraping a wall throws sparks. The result stands at the top, clear of the car.
- **Fixed: a real crash right after a light touch was ignored** for a moment, and so was leaning on a car that turned into a crash.
- **City and docks.** Glass towers, ribbon windows, stone fronts, flats with balconies, shop fronts, sheds and roof plant instead of plain blocks. Corrugated containers, real tree crowns, grass, and billboards with five invented posters.
- **Glare and blur.** The low sun no longer burns out the road, traffic smears less, and lamp posts no longer show stripes.
- **Driving display.** Time, points, total and what they are made of now sit in one curved panel. The combo burns down along its lower edge. Keys are shown as key caps.
- **Menus** fill the screen in wide and in tall windows. In tall windows the settings groups are one row of tabs and the map stands above its text.
- **Controls.** Touch controls for phones and tablets, and gamepad vibration with its own switch.
- **Fixed: during the opening animation a click beside the small text did nothing.** Now the whole start screen counts from the first moment.
- **The handling is unchanged.** `src/config/vehicle.ts` and the tyre, steering and spring code are the same. `player.ts` only gained a crashed state that is active for 1.7 seconds after a run has ended.
- Speed: measured back to back in three places, Chrome, 2560x1440, High, the new version is 2 to 5% slower than the one before it and 8% slower in the city (109 against 118 fps). The 60-second benchmark gave about 118 fps on a warm laptop, 99 of 100 frames under 10.3 ms.
- Checked: 890 of 890 browser checks in Chrome and Edge together, 161 unit tests (126 in the shareable set), 6 supplied tests and 14 Sprints. Touch was tried with simulated fingers in a phone-sized window, not on a phone. Vibration was not tried on a real gamepad.

### Earlier

- **Real shadows.** The sun and the moon throw shadows of every car, wall, post, sign, building and bridge, sharp near the car and reaching up to 170 m down the road. By night and at sunset the cars also throw shadows from the street lamps they drive under. **Settings, Graphics, Shadows** offers Off, Low, Medium and High, and changes at once. Choosing a quality sets it too.
- **New default camera.** Chase stands higher and farther back, so the road ahead can be seen over the roof. The old low view is still there: press C for **Close**.
- **Simpler main menu.** All seven choices stand still beside the lit arc. Point, use the arrows or the mouse wheel; one click or one Enter opens. The second ring of menus is gone. The garage opens the cars directly, with Customise and Look Around below them.
- **New speedometer, and no map while driving.** A curved scale with numbers, large speed, gear and two bars for brake and throttle. All of it turns red when it is time to shift. The radar and the next-area text are gone, and so is their setting.
- **New start screen:** your car seen from behind in the tunnel, tail lights on, with the name on the dark road below it. It looks the same at every time of day, and a click anywhere starts.
- **Camera under power:** it now falls back clearly when you accelerate (the car gets 12 to 17% smaller, it was 6 to 10%), and still closes in under braking (20 to 25% larger).
- **Start-up animation:** a light bar fills while the game loads, flares, and the dark opens onto your car while the camera swings in. Any key or click skips it. Pages now fade and slide from one to the next. Reduce motion turns all of it off.
- **Fewer pauses.** Opening the menu after the title no longer stalls (it did for 130 to 160 ms), because the sound device and the menu pages are prepared while loading. The very first visit to the garage still has one stall of about 0.1 s.
- The handling, the road, the scoring and all car figures are untouched: the files are identical to the copy in `backup/before-3.0/`.
- Benchmark, Chrome, 2560x1440, High, with the new shadows: about 146 fps, 99 of 100 frames under 10.1 ms. It was 149.5 fps without them.
- Checked: 884 of 884 browser checks in Chrome and Edge together, 159 unit tests (124 in the shareable set), 6 supplied tests and 14 Sprints. Eight rounds through every menu left nothing behind.

### Earlier, already on GitHub

- **New main menu, "Wheel".** The names stand on a ring of tail-lamp cells around the front wheel of your own car, and the real wheel turns as you scroll. It shows your own paint, rims and calipers. Garage, Career and Settings put their own names on the same ring, and so does the pause screen, over the frozen road. Arrow keys, mouse wheel, clicks and gamepad all turn it.
- **Every other menu and the score display restyled to match:** dark wine red, lamp cells for bars and sliders, leaned headings. The coloured tiles, top tabs, lime frame and class letters are gone. The three designs that were compared are in `design/menu/`.
- The note about a car model that could not be loaded now shows as soon as it is known, not only on the next visit to the menu. The next-area text no longer reaches the car at the largest display size.
- **Smooth start of the first drive.** The first seconds used to hold several stalls of 100 to 250 ms, because browsers prepare each new kind of drawing only when it first appears. `View.exercise` and `Hud.warm` now draw all of it while loading. Measured in Chrome at 1920x1080: no frame over 28 ms in the first 4 seconds. Opening the menu after the title still has two short stalls of about 130 ms.
- Benchmark, Chrome, 2560x1440, High: 149.5 fps, slowest frame 10.3 ms.
- **New speedometer and map, "Tail Light".** The interface is moving away from its Forza-like look, starting here. The rev counter is a light bar shaped like the M4's tail lamps: red as the revs rise, white when it is time to shift. The map shows the road running between two matching lamps. A lamp turns white while a car is right beside you on that side. The next area and its distance stand beside the map.
- The three designs that were compared are kept in `design/hud/`. They are not part of the game's build.
- The handling, the road, the scoring and all car figures are untouched.
- Checked: 900 of 900 browser checks in Chrome and Edge together, 159 unit tests (124 in the shareable set), 6 supplied tests and 14 Sprints. In Edge at 1920x1080 the game ran at 188 FPS with the display and 200, the screen's limit, without it.
- The browser checks now run three parts at a time and wait for the game to respond. With four at once the browsers starved each other of the graphics card and checks failed at random.

## What changed in 2.4.0

- **The handling is untouched.** The simulation folder, the scoring, the road and every driving figure are the same as in 2.3.0. In the car files only sound figures changed.
- **Motion blur by distance.** Every pixel streaks by how far it really moves while a shutter is open. The road beside the car streaks, the skyline hardly moves, and your own car stays sharp.
- **Camera:** sits lower, widens more and earlier, drops and trembles with speed, and is pushed by the air of a car passed close by.
- **Things that rush by:** dust in the air, grooves, tar seams, skid marks and studs in the road, painted blocks on the barriers, marker posts, and lane signals every 400 m. Bridges and signs whoosh overhead.
- **Engines** are worked out live from the firing order, pipes, silencer and intake of each engine: straight six, flat six, two V8s, flat-plane V8, V10 and V12. Gear changes bang, the pipes crackle off the throttle. The old short loops are gone.
- **Wind and road noise** grow and gust with speed.
- **Rounded interface:** capsule buttons, tabs and tags, large round corners on tiles and panels, round paint swatches, a rounded driving display, soft arcs behind the menus. No slanted boxes are left.
- **Fixed:** the benchmark, and turning off automatic resolution, could keep a lower resolution set earlier. Both now use the full one. Older benchmark figures may have been affected.

| Check, 2.4.0 | Result |
| --- | --- |
| Unit tests, supplied tests, Sprints in traffic | 158, 6 and 14 pass. The shareable set passes 123 |
| Browser checks | 447 of 447 in Chrome and in Edge. The menu photos were retaken after that run; the look, release and share parts then passed again on the packaged builds |
| Text contrast | At least 4.5 to 1 on every screen, nothing cut off at 1920x1080, 1920x1200 and 1280x720 |
| Engine sound, measured | All seven engines: no clipping, no gaps, own firing note with overtones, little noise between the notes. Not judged by a person |
| Repeated menu visits | Listeners and sounds stay the same. Graphics memory settles once every car has been loaded |
| Benchmark, 2560x1440 High | 162 FPS at full resolution, slowest frame 10.4 ms, one run |
| ZIPs | Private 18.4 MB, shareable 10.9 MB. Both match their builds, and the shareable one holds no trace of the private cars |

Not tried: a real gamepad, other graphics cards, Firefox and Safari.

## What changed in 2.3.0

- **The handling is untouched.** The whole simulation folder and every car figure are byte for byte the same as in 2.2.0.
- **Levels and XP** for distance, clean passes, close passes, points and finished Sprints.
- **Challenges:** three a day and ten lasting ones with three steps each. A challenge met in the middle of a run is paid at once.
- **24 rewards:** eight colour-shift paints, two finishes, four wheel designs, four wheel colours, two caliper colours and four number plates. Nothing that was free before is locked.
- **Top 10 and run history**, both of which open a run's setup again. Bests from 2.0.0 onwards are brought in once, marked "Earlier".
- **Real clouds** from a sky photograph you supplied, on the whole road at every time of day: white by day, lit from the low sun at sunset, faintly lit by the city at night. They drift slowly, hide the stars behind them, and show in the water and the car's paint.
- **While driving:** the nearest challenge of the day in the corner (can be turned off in Display), messages for finished challenges and new levels, and the XP of every run.

| Check, 2.3.0 | Result |
| --- | --- |
| Unit tests, supplied tests, Sprints in traffic | 138, 6 and 14 pass. The shareable set passes 103 |
| Browser checks | 445 in Chrome and in Edge. In the full run one of them failed in Edge: its test driver does not steer and got caught in traffic. It now uses an empty road, and that part then passed 12 of 12 repeats. The game itself was not changed after the full run |
| Text contrast | At least 4.5 to 1 on every screen, with the new clouds behind it |
| Repeated menu visits | Listeners and sounds stay the same. Graphics memory settles once every car has been loaded |
| Time to level 25 | About 2 to 2.5 hours, worked out from simulated drivers, not from people |
| Benchmark, 2560x1440 High | 179 FPS with the new clouds, 184 without, one run each. 99% of frames within 10.1 ms in both |
| ZIPs | Private 18.4 MB, shareable 10.9 MB. Both match their builds, and the shareable one holds no trace of the private cars |

Not tried: a real gamepad, other graphics cards, Firefox and Safari. Records are kept in one browser only; there is no online list.

## What changed in 2.2.0

- **The handling is untouched.** The whole simulation folder is byte for byte the same as in 2.1.0.
- **Customise screen** in the Garage: paint, five finishes, five new wheel designs, wheel and caliper colours, four window tints, and plate text in three plate colours, live on the real car. One look is kept per car.
- **Wheels** are built from the size of the ones they replace, so every design fits all eight cars.
- **Menu pictures** of a customised car are photographed in the game when you save, and stored in the browser.
- **Clearer cockpit:** glass is nearly clear from the driver's seat, whatever the tint. The M4's windscreen used to be dark from inside.

| Check, 2.2.0 | Result |
| --- | --- |
| Unit tests, supplied tests, Sprints in traffic | 118, 6 and 14 pass. The shareable set passes 83 |
| Browser checks | 380 of 380 in Chrome and in Edge, on the final build |
| Changing a look | About 2 ms. The menu photograph takes about 0.15 s when you save |
| 120 changes and 8 photographs | Textures, geometries and shaders stay the same after the first round |
| Benchmark, 2560x1440 High | 181 FPS, the same as 2.1.0 |
| ZIPs | Private 18.2 MB, shareable 10.7 MB. Both match their builds, and the shareable one holds no trace of the private cars |

A real gamepad has not been tried on this screen. A simulated one works, but it cannot type a plate, so **Surprise me** draws one.

## What changed in 2.1.0

- **The handling is untouched.** The driver approved it, and every file of it is byte for byte the same as in 2.0.0.
- **Bodies:** swollen wheel arches, drawn-in doors, a shoulder line, rounded mirrors, roof rails, two alloy wheel designs and seats behind the glass.
- **Faults fixed:** pale outlines on dark cars, front number plates that read backwards, floating mirrors, and headlamps that glared in daylight.
- **New types:** taxi, estate, pickup, box lorry, coach and a five-axle articulated truck, all with fictional firms, plus a lighter version of the M4. 24 colours instead of 10, and taxis, vans, lorries and coaches have colours of their own.
- **Rules:** lorries and coaches keep to the two slower lanes, only move right, and never join side by side. A robot driver gets through traffic as fast as in 2.0.0.

| Check, 2.1.0 | Result |
| --- | --- |
| Unit tests, supplied tests, Sprints in traffic | 115, 6 and 14 pass. The shareable set passes 80 |
| Browser checks | 334 of 334 in Chrome and in Edge, on the final build |
| Robot driver, 12 runs of 90 s each, against 2.0.0 | Normal 153 against 158 km/h, dense 126 against 127 km/h, both within the spread of the runs. Average best runs 16,333 against 16,446 and 7,974 against 7,609 points |
| Benchmark, 2560x1440 High | 180 FPS, 99% of frames within 10.1 ms, slowest 10.3 ms. 2.0.0 ran at 191 to 193 |
| ZIPs | Private 18.2 MB, shareable 10.7 MB. Both match their builds, and the shareable one holds no trace of the private cars |

Not judged by a person yet: how the new traffic looks in motion, and the deeper sound of passing lorries. The M4 traffic car's front bumper is a little rough when seen from very close.

## What changed in 2.0.0, and why

- **Physics:** the old model leaned 0.28 degrees in a full-grip corner and tied engine speed to road speed, so the car felt like a sliding block. The new one has springs, dampers and anti-roll bars at each wheel, tyres that peak and then slide, wheels that can spin and lock, weight transfer, downforce, anti-lock brakes and traction control. Bodies lean 1.3 to 3 degrees and dive 1.2 to 2.3.
- **Steering:** the input asks for a cornering force and the front wheels are pointed to deliver it. The car reaches 0.63 g in about a quarter of a second at 200 km/h and does not wag afterwards.
- **Camera and sound:** the view runs on a spring, widens with speed, leans and shakes with the road, and the driver's head moves in the cockpit. Exhaust pops, gear changes, turbo valve, tyre squeal, bridge joints and the rush of near misses are all synthesized.
- **Road:** 24 km, 81% straight, four corners of 670 m radius or more, an opposite carriageway with traffic, a taller city, trees, and three times of day.
- **Rules:** modelled on highway traffic servers: speed, proximity and combo multiply, and a crash ends the run and starts the next.
- **Traffic:** never more than two cars abreast, and walls of three are opened, so there is always a way through.
- **Interface:** a tile hub in the spirit of recent open-world racers: bold colour blocks, black tab bar, lime focus frame, class badges, card garage, illustrated map, round rev counter (all replaced after 2.4.0 by the wheel menu and the Tail Light look). All artwork, icons and layout code are original. No logos, fonts or images from other games are used.

## Verified on this computer

Ryzen 7 5800H, RTX 3060 Laptop, 200 Hz display, Windows 11, Chrome 159. The renderer reported the RTX 3060 through Direct3D 11.

| Check | Result |
| --- | --- |
| M4 stock: 0-100, 0-200, top speed | 4.8 s, 12.1 s, 276 km/h |
| M4 street tune: 0-100, 0-200, top speed | 3.8 s, 8.9 s, 341 km/h |
| Countach street tune: 0-100, top speed | 2.4 s, 392 km/h |
| Every car, both tunes | 0-100 and top speed match the garage card, checked by a test |
| Body movement, stock | Leans 1.6 to 3.0 degrees in a full-grip corner (0.28 before), dives 1.3 to 2.3 under braking |
| Keyboard lane change at 210 km/h | A 0.15 s tap moves 0.9 m, 0.3 s moves 2.9 m, with no overshoot and a final angle under 0.1 degrees |
| Raw against Standard | Raw locks and spins its wheels, Standard keeps them near peak grip |
| A robot driver in Cut Up for three minutes | Normal traffic: 145 to 170 km/h average, combos up to 38. Light: 212 km/h, combos up to 48 |
| Unit tests, supplied tests, 8 km Sprints in traffic | 114, 6 and 14 pass (all eight cars). The shareable set passes 78 or more |
| Browser checks | 334 each in Chrome and Edge. The last full run had one miss in each, white text on a bright sky on the results screen. It was fixed, and that part then passed in both |
| Text contrast | At least 4.5 to 1 on every screen, and while driving by day, at sunset, at night and in the tunnel, at three window sizes |
| Benchmark, 2560x1440 High, 2.0.0 | 191 to 193 FPS on a 200 Hz display, 99% of frames within 10 ms, slowest 15 to 20 ms |
| Eight rounds through every menu, a drive, pause and restart | One loop, listeners, audio nodes and bodies flat. Graphics memory grows only as new cars load. A texture leak when changing the time of day was found here and fixed |
| Three-minute soak, next car at every restart | No warnings, 198 to 200 FPS, memory 20.6 to 22.4 MB |
| ZIPs | Private 17.9 MB, shareable 10.4 MB. Both match their builds and pass their browser checks after unpacking. The shareable one holds no trace of the private cars |
| Loading from localhost | about 4.4 s until playable |


The benchmark is in `test-results/`, and pictures are in `screenshots/interface/` and `screenshots/driving/`.

## Not verified

- How the driving feels in a person's hands. Lean, dive, response, overshoot and lane changes were measured, and robot drivers played it, but nobody has judged the feel yet.
- How the exhaust pops, gear changes, joints and near-miss rush sound. They were checked for running, not by ear.
- A physical gamepad. The mapping is tested with a simulated one.
- How the sound feels to a listener, including the new V8, V10 and V12 engine voices. Level, clipping, engine pitch, tunnel reverb and mute were measured, not heard.
- How the new menu sounds feel. They were checked for running, not by ear.
- Ultrawide windows with the new interface. It was checked at 1280x720, 1920x1080, 1920x1200 and 2560x1440.
- Other graphics cards, integrated graphics, Firefox and Safari.

## Open points

- `sedan.glb`, `suv.glb` and `van.glb` were not supplied, so most traffic uses models built by the game. See "Replace art" in `README.md`.
- The Carrera 4S and Countach models have no usable interior, so those cars have no cockpit view.
- The F90 file has no colours or badge artwork. Its colours were chosen here and its roundels are plain. A third-party picture on its centre screen was replaced with a dark display.
- The Porsche licences come from metadata inside the files. Porsche's trademark and design rights need the same check as BMW's before any public release.
- The E39, E60, Countach and Stradale are licensed for non-commercial use only, and the F90's origin is doubtful. Keep `dist/` and the private ZIP to yourself. See `ASSETS.md`.
- The Porsche 930 and the 33 Stradale have no visible brake calipers, so theirs cannot be coloured. The Carrera 4S and Countach have no cabin, so their windows cannot be clear.
- The cockpit's own dials are static, and the 930's partial steering wheel does not turn.
- The M4 licence could not be confirmed on Sketchfab, and BMW design and trademark rights need checking before any public release. See `ASSETS.md`.

## Commands

Install `npm install`, play `npm run dev`, check `npm run typecheck`, `npm test` and `npm run test:browser`, package `npm run package` (private) and `npm run package:share`.

## Next step

None required. Optional: add the three traffic models, then run `npm run assets:prepare` and `npm run test:browser`.
