# RevSector

A 3D highway racing game for desktop browsers. Cut through traffic at 200 km/h and more on a 24 km highway that is 81% straight, by sunset, night or day.

![Driving through traffic at sunset](docs/driving.jpg)

| Main menu | Pause |
| --- | --- |
| ![The main menu, a list beside a lit arc around the car's front wheel](docs/menu.jpg) | ![The pause screen over the frozen road](docs/pause.jpg) |

**Three cars come with this repository:** the BMW M4 Competition, Porsche 911 Carrera 4S and Porsche 911 Turbo (930). The code also knows five more, but their models may not be shared, so they are not here. The game, its builds and its tests notice that and leave them out.

## Run it

Needs Node 22.12 or newer, and a current Chrome or Edge. Run these in PowerShell from this folder.

| Task | Command |
| --- | --- |
| Install | `npm install` |
| Play the development build | `npm run dev`, then open http://localhost:5173 |
| Build | `npm run build`, output in `dist/` |
| Play the finished build | `npm run preview`, then open http://localhost:4173 |
| Make a ZIP you can share, three cars | `npm run package:share`, output in `release/` |
| Make your own ZIP, all eight cars | `npm run package`, needs the five models that are not in the repository |

**If you have all eight cars, do not share or upload `dist/` or the ZIP ending in `-private`.** Four of the models are licensed for non-commercial use only, and the origin of a fifth is doubtful. See [ASSETS.md](ASSETS.md).

## Cars

Press **C** in the main menu, or open **Garage**, and click a car. Every car comes stock or with a street tune (more power, sticky tyres, firmer springs, downforce). Times are measured in the game's own physics, not brochure figures, and checked by a test.

| Car | Engine | Stock 0-100, top | Street 0-100, top | In this repository |
| --- | --- | --- | --- | --- |
| BMW M4 Competition | Twin-turbo straight six, front | 4.8 s, 276 km/h | 3.8 s, 341 km/h | Yes |
| Porsche 911 Carrera 4S | Flat six, rear | 4.7 s, 286 km/h | 3.5 s, 315 km/h | Yes |
| Porsche 911 Turbo (930) | Turbo flat six, rear | 6.0 s, 242 km/h | 4.4 s, 276 km/h | Yes |
| BMW M5 (E39) | V8, front | 5.8 s, 245 km/h | 4.4 s, 303 km/h | No |
| BMW M5 (E60) | V10, front | 5.1 s, 293 km/h | 3.9 s, 337 km/h | No |
| BMW M5 (F90) | Twin-turbo V8, front | 3.6 s, 296 km/h | 2.8 s, 344 km/h | No |
| Lamborghini Countach LPI 800-4 | V12, behind the driver | 3.1 s, 340 km/h | 2.4 s, 392 km/h | No |
| Alfa Romeo 33 Stradale | V8, behind the driver | 6.1 s, 248 km/h | 4.5 s, 269 km/h | No |

Only the chosen car's full model is loaded. All of them except the M4 also appear in traffic.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate, brake | W S or up, down | Right, left trigger |
| Steer | A D or left, right | Left stick |
| Reverse | Stop, release the brake, press it again | Same |
| Handbrake | Space | A |
| Change camera | C | Y |
| Look back | Hold V | Hold B |
| Recover to the road | R (5 second penalty in Sprint) | X |
| Pause | Esc | Start |
| Mute, diagnostics | M, F3 | |
| Choose in the main menu | Up and down, the mouse wheel, or point and click | D-pad or left stick |
| Change car, Race Setup in the main menu | C, R | Y, X |
| Move in other menus | Arrow keys | D-pad or left stick |
| Confirm, go back | Enter, Esc | A, B |
| Next tab, or stock and street tune in the garage | Arrow keys | LB, RB |

Driving keys can be changed in Settings, under Controls. Gamepad buttons are fixed. Only pads that the browser reports in its standard layout are used.

On a touch screen, slide a thumb anywhere on the left to steer and hold **Go** or **Brake** on the right. The buttons for the camera and for pause are at the top right.

## Career

Every run you finish earns experience (XP). Open **Career** in the main menu:

- **Challenges:** three new ones every day, and ten lasting ones with a bronze, silver and gold step. They count by themselves while you drive. Gold also earns a title to wear.
- **Rewards:** one for each level from 2 to 25. Colour-shift paints, finishes, wheels, colours and number plates. Press any of them to try it on, even before it is unlocked. Everything the game had before stays free.
- **Top 10:** your best runs per mode, for all cars or one.
- **Run History:** your last 60 runs. Press a run to open its setup.

End a drive with **End run** to keep it. A run you leave with **Main menu** or **Restart** does not count, but a challenge you met on the way does. Neither does a drive under 300 metres without a single pass. Your career is stored in this browser only; clearing the browser's data for the game removes it.

## Customise your car

Open **Garage**, then **Customise**. Every car can have its own paint (23 colours or one you mix), finish, wheel design and colour, brake caliper colour, window tint and number plate. Changes show live on the car and are kept only when you press **Save**. **Reset to original** brings the car back as it came. Looks never change how a car drives, and they do not affect your best results.

## Modes

- **Cut Up:** weave through traffic. Points are 100 × **Speed** × **Proximity** × **Combo**. Speed grows by 1 for every 100 km/h above 100. Proximity reaches 3 for the closest passes and fades in 3.5 seconds. Combo grows by a tenth per pass and lapses after 4.5 seconds. Passing between two cars earns extra. One real crash ends the run, banks it and rolls the next one. A light touch costs a tenth of the points and the combo. Staying under 70 km/h for 4 seconds also ends the run.
- **Breakwater Sprint:** 8 km against the clock. A recovery adds 5 seconds. After a best time, the next run shows the live gap to it.
- **Cruise:** the same points with nothing to lose.

Bests are kept for every mix of mode, traffic, assist, car and tune. Results from version 1 stay stored but are not compared, because the road and the physics are new.

## Test it

| Check | Command | Time |
| --- | --- | --- |
| Types | `npm run typecheck` | seconds |
| Handling, traffic, scoring, supplied tests | `npm test` | about 15 s |
| Full laps in traffic | `npm run test:laps` | about 15 s |
| Browser checks in Chrome and Edge | `npm run test:browser` | about 3 min |
| 60-second benchmark at 1080p High | `npm run benchmark` | about 75 s |
| Ten-minute soak | `npm run build:test` then `npm run soak` | 10 min |
| Menu visits and driving display cost | `npm run build:test` then `npm run test:menus` | about 90 s |
| Screenshots | `npm run build:test` then `npm run screenshots` | about 1 min |

The benchmark is also in the game under Settings. Close other heavy programs first. Playwright uses the Chrome and Edge already installed.

## Replace art

1. Save files into `art-source/`. Player cars are `hero.glb` (the M4), `carrera4s.glb`, `turbo930.glb`, `e39.glb`, `e60.glb`, `f90.glb`, `countach.glb` and `stradale.glb`. Traffic cars are `sedan.glb`, `suv.glb`, `van.glb`. Textures are `road-*` and `wall-*`, ending in `diffuse`, `nor_gl` or `rough`. The sky light is `evening.hdr` and the clouds come from `clouds.hdr`, a daytime sky photograph. The game takes only the clouds out of it and lights them for each time of day.
2. Run `npm run assets:prepare`, then `npm run dev`.
3. Open Credits in the game. Any slot still using a stand-in is listed at the bottom.

- **All cars:** metres, +Y up, facing -Z, origin on the ground midway between the axles.
- **Player car:** needs `Hub_FL`, `Spin_FL` and `Caliper_FL`, and the same for `FR`, `RL`, `RR`, with calipers outside the spin nodes. See `M4-INSTALL.md`. If the size changes, edit `M4` in `src/config/vehicle.ts`.
- **Another player car:** put the GLB in `art-source/`, describe its materials and wheels in `RECIPES` in `tools/prepare-cars.mjs`, and add its size, physics and cameras to `src/config/cars.ts` (or `src/config/carsPrivate.ts` if it must not be shared). The tool straightens and splits the wheels and makes the traffic version. It refuses files whose embedded licence is not CC0, CC BY or CC BY-SA, unless the recipe is marked `private` with a reason. Private cars are left out of the shareable build.
- **Traffic cars:** use one model per file. Three CC0 candidates are in `FREE-CAR-LIST.md`. Download them by hand, because the site refuses scripted downloads and the asset tool rejects its placeholder file.
- **Credits:** record the source and licence in `ASSETS.md`, and in `tools/fetch-assets.mjs` if the file is not one it already knows.

Tuning is in `src/config/`: cars, vehicle, traffic, scoring, camera, graphics and audio.

## Change the interface

- **Name:** `src/config/game.ts`. The page title and every screen read it from there.
- **Colours, type, corners and timing:** `src/ui/tokens.css`. `--r1` to `--r3` set how round small, middle and large panels are. Shared buttons, sliders and choices are in `src/ui/controls.ts`, and each screen has its own file in `src/ui/screens/`.
- **Routes:** `src/config/routes.ts` lists what the Map screen offers. Only one route exists. A second one also needs its own centreline, scenery, traffic checks and a way to choose it on the Map screen.
- **Main menu:** the names and what they open are in `src/ui/screens/menu.ts`, the list and its lit arc in `src/ui/arc.ts`. `RING` in `src/render/camera.ts` sets where the wheel stands and how large it is, for every car.
- **Speedometer:** `src/ui/tacho.ts` draws the rev scale and the pedal bars, `src/ui/hud.ts` holds the rest of the driving display.
- **Shadows:** `src/render/shadows.ts`. `SHADOWS` in `src/config/graphics.ts` sets how sharp each level is and how far it reaches.
- **Start-up and page changes:** the loading screen is in `src/ui/screens/fault.ts`, the change from page to page in `swap` in `src/ui/screens/index.ts`, and the movements themselves in `src/ui/style.css`. **Reduce motion** in the settings turns them off.
- **Menu camera:** `SHOTS` in `src/render/camera.ts`. `gate` is the start screen, and `GATE` in `src/config/routes.ts` is where the car stands for it.
- **Driving feel:** `src/sim/player.ts` (suspension, steering, wheels), `src/sim/tyre.ts` (grip), `src/config/cars.ts` (each car and the street tune), `src/config/camera.ts` (how the view reacts).
- **Sense of speed:** `src/render/speed.ts` (motion blur worked out from the distance of every pixel, and dust in the air), `src/config/camera.ts` (widening, drop, tremble and the push of air), and the roadside in `src/render/roadWorld.ts`. Players can turn it down with **Motion blur**, **Speed effect** and **Camera shake**, or off with **Reduce motion**.
- **Engine sound:** every engine's firing order, pipe lengths, silencer and intake are in `src/config/audio.ts`. `src/audio/engine.ts` works the sound out live from them, on its own audio thread.
- **Customising:** colours and choices are in `src/config/looks.ts`, wheel designs in `src/render/rims.ts`.
- **Career:** challenges, XP, level costs and the order of rewards are in `src/config/career.ts`.
- **Traffic:** `KINDS` in `src/config/traffic.ts` sets each type's size, speed class and how common it is. Shapes are in `src/render/carShapes.ts` and `heavyShapes.ts`, colours in `src/render/trafficCars.ts`.
- **Road:** `BENDS` and `WAVES` in `seed/route.mjs`. Times of day: `TIMES` in `src/config/graphics.ts`.
- **Menu pictures:** `npm run art` retakes them inside the game. See the notes in `tools/make-ui-art.mjs`.

## Host it

Use only the shareable build: `npm run package:share`, or the `dist-share/` folder. Paths are relative, so the same build works at a domain root, in a subfolder or in an itch.io frame.

- **itch.io:** upload the ZIP from `release/` that does **not** end in `-private`, as an HTML game. `index.html` is at its root.
- **GitHub Pages:** publish the contents of `dist-share/` from a `gh-pages` branch or a Pages workflow. `base` in `vite.config.ts` is `./`, which already suits `https://name.github.io/repository/`. To use an absolute path instead, set `base: '/repository/'`.

Read the notes on the car models in [ASSETS.md](ASSETS.md) before publishing.

## Limits

- WebGL 2 is required. Phones and tablets can drive with thumbs, but the game was only tried in a phone-sized window on a computer, never on a real phone.
- The Carrera 4S and Countach models have no usable interior, so they have no cockpit view.
- The cockpit's own dials do not move. The steering wheel turns in five cars. The 930's model only has part of a wheel, so it stays still.
- Cars do not show damage, and tyres do not wear or heat up.

## Licences

The code is under the [MIT licence](LICENSE). The art is not; each piece keeps its own:

| Asset | Licence |
| --- | --- |
| BMW M4 Competition, by SRT Performance | [CC BY 4.0](M4-CREDITS.txt) |
| Porsche 911 Carrera 4S, by Karol Miklas | CC BY-SA 4.0, also for the changed files here |
| Porsche 911 Turbo (930), by Lionsharp Studios | CC BY 4.0 |
| Sky and surface pictures, from Poly Haven | CC0 |
| Archivo and Inter fonts | SIL Open Font License 1.1 |

Sources and changes are in [ASSETS.md](ASSETS.md) and [public/licences](public/licences). BMW, M, Porsche, 911, Carrera and the other car names are trademarks of their owners. This game is not affiliated with or endorsed by them.
