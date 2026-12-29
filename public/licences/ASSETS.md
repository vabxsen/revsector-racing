# Assets

Everything the game loads is bundled. Nothing is fetched from another site while playing. Source files live in `art-source/`, processed files in `public/assets/`. `src/generated/credits.json` records the SHA-256 of each source file, and the in-game credits read from it.

## Loaded files

| File | Asset and creator | Source | Licence | Changes |
| --- | --- | --- | --- | --- |
| `hero.glb` | BMW M4 Competition M Package by SRT Performance (@TheRealSRT) | https://sketchfab.com/3d-models/bmw-m4-competition-m-package-5c0a2dafb1ad408d9fc9eeef9aee531b | **CC BY 4.0** https://creativecommons.org/licenses/by/4.0/ | See below |
| `m4-traffic.glb` | The same BMW M4 model by SRT Performance (@TheRealSRT) | Same as above | **CC BY 4.0** | Simplified to three levels of detail, one flat colour per part, without its cabin, engine or livery |
| `carrera4s.glb`, `carrera4s-traffic.glb` | (FREE) Porsche 911 Carrera 4S by Karol Miklas | https://sketchfab.com/3d-models/free-porsche-911-carrera-4s-d01b254483794de3819786d93e0e1ebf | **CC BY-SA 4.0** https://creativecommons.org/licenses/by-sa/4.0/ | See below |
| `turbo930.glb`, `turbo930-traffic.glb` | FREE 1975 Porsche 911 (930) Turbo by Lionsharp Studios | https://sketchfab.com/3d-models/free-1975-porsche-911-930-turbo-8568d9d14a994b9cae59499f0dbed21e | **CC BY 4.0** https://creativecommons.org/licenses/by/4.0/ | See below |
| `evening.hdr` | Modern Evening Street by Grzegorz Wronkowski, Poly Haven | https://polyhaven.com/a/modern_evening_street | CC0 1.0 | None. Used only for reflections and ambient light |
| `clouds.webp` | Kloofendal 48d Partly Cloudy (Pure Sky) by Greg Zaal (original) and Jarod Guest (sky edits), Poly Haven | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0 1.0 | Cloud shapes and shading taken out of the photograph as two grey pictures, 5.5 MB down to 0.2 MB. The game colours them for day, sunset and night. The supplied 2K file matches Poly Haven's published checksum |
| `road-*.webp` | Clean Asphalt by Dimitrios Savva, Poly Haven | https://polyhaven.com/a/clean_asphalt | CC0 1.0 | Re-encoded to WebP |
| `wall-*.webp` | Concrete Wall 007 by Dario Barresi, Rico Cilliers and Charlotte Baglioni, Poly Haven | https://polyhaven.com/a/concrete_wall_007 | CC0 1.0 | Re-encoded to WebP |
| `archivo-*.woff2` | Archivo, variable, Latin, by The Archivo Project Authors | https://www.npmjs.com/package/@fontsource-variable/archivo 6.0.1 | SIL OFL 1.1, text in `licences/FONTS.txt` | None |
| `inter-*.woff2` | Inter, variable, Latin, by The Inter Project Authors | https://www.npmjs.com/package/@fontsource-variable/inter 6.0.1 | SIL OFL 1.1, text in `licences/FONTS.txt` | None |

## The BMW M4

The full credit is in `M4-CREDITS.txt`. It ships in `licences/`, and the attribution inside the GLB is kept.

- **Before this project:** decoded, welded, scaled to metres, and separated into hub, spin and caliper pivots, as listed in `M4-CREDITS.txt`.
- **File changes here:** quantised attributes and Meshopt compression. No triangles were removed (205,005).
- **Changes at load:** static parts that share a material are merged. Paint, glass, trim, rim, tire and lamp materials are retuned. A fictional number plate, wheel blur discs and light effects are added. Hubs, spins, calipers and the livery texture are kept.
- **Licence evidence:** the supplied credits file, the GLB metadata and the upstream attribution file all say CC BY 4.0. Sketchfab's public API returned "not found" for the model on 27 December 2026, so it could not be confirmed at the original page.
- **Before a public release:** CC BY 4.0 covers the 3D work, not BMW's trademarks or design rights. Some material names, such as `m8rim`, also suggest that parts may have come from other models.

## The two Porsches

Full credits are in `licences/CAR-CREDITS.txt`. The attribution inside each GLB is kept.

- **Changes:** rescaled to the real wheelbase, front wheels straightened, wheels and calipers separated, meshes merged by material and simplified, lacquer shell and ground shadow removed, plates replaced with fictional ones, textures re-encoded, compressed. `tools/prepare-cars.mjs` does all of it.
- **Triangles:** Carrera 4S 652,660 to about 219,000. 930 Turbo 241,260 to about 147,000. Traffic versions are about 15,000, 4,200 and 1,100.
- **ShareAlike:** the changed Carrera files stay under CC BY-SA 4.0. Keep that label if you share them.
- **Licence evidence:** the creator, source and licence come from metadata Sketchfab wrote into each file. The pages themselves were not checked.
- **Before a public release:** these licences do not cover Porsche's trademarks or design rights. The models carry Porsche badges and lettering, and the 930 also has dealer stickers.

<!-- private -->
## Private cars

**Keep any build with these cars to yourself.** They are in `dist/` and in the ZIP ending in `-private`. `npm run package:share` makes a ZIP without them, and refuses to finish if it finds a trace of one.

| File | Asset and creator | Source | Licence | Why private |
| --- | --- | --- | --- | --- |
| `e39.glb` | 2003 BMW M5 E39 by OUTPISTON | https://sketchfab.com/3d-models/2003-bmw-m5-e39-87a1187aa393464892810a314de62954 | CC BY-NC-SA 4.0 | NonCommercial. Part names such as `bmw_m5e39_03_caliperlf_lod0` also follow a game's naming style |
| `e60.glb` | 2009 BMW M5 E60 by OUTPISTON | https://sketchfab.com/3d-models/2009-bmw-m5-e60-cf06f6e9cdd74b1687e313c12ef8b529 | CC BY-NC-SA 4.0 | Same as the E39 |
| `countach.glb` | 2021 Lamborghini Countach LPI 800-4 by Lexyc16 | https://sketchfab.com/3d-models/2021-lamborghini-countach-lpi-800-4-d76b94884432422b966d1a7f8815afb5 | CC BY-NC 4.0 | NonCommercial |
| `stradale.glb` | Alfa Romeo Stradale 1967 by Ipatov Kirill | https://sketchfab.com/3d-models/alfa-romeo-stradale-1967-fbb6adc7a6e84c3db6969e1debcd364b | CC BY-NC 4.0 | NonCommercial |
| `f90.glb` | BMW M5 F90 by DR1KING100K | https://sketchfab.com/3d-models/bmw-m5-f90-810ef7951c61493898923cae5e589a8b | CC BY 4.0 as labelled | Parts are named `CSR2_Wheel1A_Tire`, which suggests they came from another game, so the label may not hold |

Each also has a `-traffic.glb`. Changes are listed in `licences/PRIVATE-CARS.txt`. The F90 file has no colours, so its paint, trim and leather colours were chosen here, and a picture on its centre screen was replaced with a dark display. A recipe in `tools/prepare-cars.mjs` marks a car private with a reason, and the build reads that mark.
<!-- /private -->

## Made for this game

Route geometry, barriers, lamps, tunnel, buildings, containers, cranes, bridges, signs, the other traffic vehicles and their plates, icon, interface, the nine extra wheel designs, menu pictures and every sound. The menu pictures are photographs taken inside the game by `tools/make-ui-art.mjs`, so the car cutouts fall under the licence of each car model. The engines are worked out live from each one's firing order, pipes and intake, not recorded. There is no music.

## Fallbacks

| Slot | Status |
| --- | --- |
| `sedan.glb`, `suv.glb`, `van.glb` | Not supplied. The game builds its own sedan, taxi, hatchback, estate, SUV, pickup, van, lorry, coach and articulated truck. The firms on them are made up |
| Player cars, their traffic versions, textures, clouds, HDR | Loaded. If a file goes missing, a plain built-in stand-in is used and named on the credits screen |

The two fonts are built into the game, not fetched from a font service.

## Software

Three.js (MIT), Rapier (Apache 2.0) and the meshoptimizer decoder (MIT). Full texts are in `licences/THIRD-PARTY.txt`.
