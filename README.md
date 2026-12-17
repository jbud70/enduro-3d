# ENDURO 3D — Voxel VCS Edition

A retro blocky 3D homage to Activision's 1983 Atari VCS/2600 classic **Enduro**, built with a zero-dependency WebGL2 voxel renderer and Web Audio TIA-style retro synthesizer.

## Features
- **Blocky Pixel 3D Aesthetic**: Renders true 3D curved & rolling highways, stepped voxel mountains, chunky open-wheel racers, and roadside scenery into a low-res pixel framebuffer (`320×192`, `480×288`, or `640×384`) with nearest-neighbor upscaling, quantized retro lighting, Bayer dithering, and optional CRT scanlines.
- **Authentic Enduro 24-Hour Weather Cycle**:
  - **Dawn & Clear Day**: Crisp Atari blue skies, stepped voxel mountain ridges sliding across the horizon, vibrant rival cars.
  - **Ice & Snow Blizzard**: Snow-covered highway, icy low-traction drift physics, 3D falling snow blocks, snow-capped voxel pines.
  - **Sunset**: Classic Atari horizontal banded magenta/orange/gold sky.
  - **Dense Fog**: Low-visibility mist where approaching rivals emerge as glowing red taillights.
  - **Pitch-Black Midnight**: Starry sky, twin 3D projected headlight cones, roadside reflector posts, and floating glowing red taillight pairs.
- **Classic Enduro Rules**: Pass **150 cars** on Day 1 (200 on Day 2, 250 on Day 3+) before dawn breaks to earn the **Checkered Flag** and advance to the next day. Slowing down or crashing lets rivals re-pass you!
- **Procedural Atari-Style Sound**: Pure Web Audio API engine roar with 4-speed gear shifts, tire/ice skids, overtake blips, crash crunches, and fanfares.

## How to Run
```bash
node server.js
```
Then open `http://127.0.0.1:4173` in any modern browser.

## Controls
- **Speed Up (holds speed on release):** `↑` / `W` / `Space`
- **Slow Down (holds speed on release):** `↓` / `S`
- **Steer:** `←` `→` or `A` `D`
- **Camera View**: `C` (Classic Chase / High Chase / Hood)
- **Pixel Resolution**: `R`
- **CRT Scanlines**: `V`
- **Mute Audio**: `M`
- **Pause**: `P` or `Esc`
- Gamepads and mobile touch buttons are also supported.
