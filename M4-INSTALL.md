# BMW M4 Competition for Vesper Run

## Install

1. Extract this pack. Keep an existing hero.glb as a backup. Open the extracted folder and copy the included car into your project's `art-source/hero.glb`. Copy this guide and `M4-CREDITS.txt` into the project root.
2. Paste the instruction below into Claude Code. The other cars are linked in `FREE-CAR-LIST.md` for individual download. You can use the included M4 without downloading any other vehicle.
3. Check the wheel motion from the side, then check the brake lights and wheel contact from the chase camera. Use your project's normal browser preview command.

## Instruction for Claude Code

Read M4-INSTALL.md and M4-CREDITS.txt. Use the local BMW M4 as the player car. Preserve my other work. Skip remote hero downloads. Correct any hardcoded Innerscene or CC0 metadata in tools/fetch-assets.mjs, generated reports, the game credits and ASSETS.md for this replacement. Bind source and license to the actual file used. Retain the CC BY 4.0 author, source, license link and transformation history from M4-CREDITS.txt and include them with the shipped game. Mark your further edits. Preserve the model’s existing node hierarchy. Drive the four suspension and steering pivots and four wheel spin pivots from the existing physics. Align the collider and axles to the measured model. Test the car in a browser and inspect all camera views. Continue using traffic fallbacks for any unavailable models.

## Geometry and controls

- GLB 2.0. About 7.89 MB, 205,005 triangles, 39 mesh nodes, 20 materials and nine embedded WebP textures. Three.js GLTFLoader supports the WebP texture extension on browsers with WebP support. This edition uses plain vertex buffers. No Meshopt or Draco decoder is needed. Load it once as the player car and use much cheaper assets for traffic.
- Metres. +Y up, -Z forward, +X right. The local origin is on the ground under the midpoint between axles. The root can sit below your physics body origin. Offset the visual root by the negative centre-of-mass height when the body origin represents that centre. Do not auto-centre on the bounding box.
- Dimensions here describe the prepared art. They are not manufacturer measurements. Approximate overall length 4.795 m, front track 1.579 m, rear track 1.635 m, wheelbase 2.857 m. Replace the starter's 2.70 m wheelbase setting for this car.
- Four wheel groups, each with an independently movable hub. Each caliper follows its hub and stays still relative to wheel spin. Each rim and tire follows the spin pivot. No automatic physics, animation clips or baked movements are included.
- For steering apply local Y rotation to the front hubs. For suspension change each hub's local Y using its original position plus suspension displacement, positive for compression. For wheel spin apply local X rotation to each Spin node. With -Z forward, subtract the forward distance divided by rolling radius from the angle. When using the physics controller's angle, check its sign and avoid applying spin twice. Keep the chassis fixed relative to its own root.
- Use material BodyPaint for tuning paint and BrakeLights for brake emissive intensity. Use image-based lighting and verify glass sorting. Retain paint and trim textures when adjusting the clearcoat.

| Wheel | Steering and travel | Rotation | Centre X, Y, Z in metres | Approx. radius |
| --- | --- | --- | --- | --- |
| Front left | Hub_FL | Spin_FL | -0.790, 0.363, -1.428 | 0.363 m |
| Front right | Hub_FR | Spin_FR | 0.789, 0.363, -1.428 | 0.363 m |
| Rear left | Hub_RL | Spin_RL | -0.818, 0.371, 1.428 | 0.371 m |
| Rear right | Hub_RR | Spin_RR | 0.818, 0.371, 1.428 | 0.371 m |

## Verification

The upstream model matched its published SHA-256. This prepared version was imported in Blender and inspected from both ends. Local checks covered index ranges, normals, wheel parenting, wheel-centre offsets and tire contact height over a full rotation. The preview shows the prepared GLB in a Blender studio. Browser performance and the connection to your running game still need testing in the project.
