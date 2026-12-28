# Login scene

Source of `src/assets/img/login/ride-scene.{mp4,webp}`, the scene behind the login screen
(`src/screens/Login/RideScene.tsx`): three riders on a cypress road at dusk, a closed 17.5 s loop.
Everything is procedural: there is no `.blend` file and no downloaded model or texture. Not part of
the app build.

| File | What |
|---|---|
| `rider.py` | The riders' bodies, as smooth distance-field shapes, in every pedalling position → `rider_<kind>.pkl` |
| `world.py` | Bikes, road, hills, trees, traffic, animals, light, camera, choreography; renders the frames |
| `check_clearance.py` | Smallest distance between any two bikes over the whole loop. Run it after touching `formation` |
| `encode.sh` | Frames → the clip (HEVC) and the poster |

```
pip install bpy numpy numba scikit-image                      # bpy = Blender as a Python module
for k in short suit tail; do python3 rider.py $k; done             # about 10 minutes
python3 check_clearance.py
python3 world.py 720 1560 8 frames 0,270     # width height samples folder frames: stills first
python3 world.py 720 1560 8 frames all       # all 525 frames; a stopped run carries on where it was
./encode.sh frames ../../src/assets/img/login
```

Written with Python 3.13 and bpy 5.3.1; `encode.sh` needs an ffmpeg with libx265 and libwebp. A frame
takes 19-27 s on two CPU cores, the whole clip about 3.5 hours. It renders on the CPU; to use a
graphics card, set the Cycles device in `setup_render`.

What to turn, all in `world.py`: colours in `PAL` and `KITS`, sun in `SUN_AZ` / `SUN_EL`, the bends in
`road_x`, the camera in `CAM`, who rides where in `GROUP`, the pass in `PULL_OUT` … `FALL_IN`, tail
lights in `LAMP`, oncoming traffic in `build`, the fox in `FOX`, the birds in `BIRDS`.

What holds the scene together:

- **The loop.** The land repeats every `PERIOD` metres and the riders cover exactly one period in the
  clip. Anything periodic (pedalling, tail lights) must fit a whole number of times into 525 frames.
- **The pass.** Riders change lines only while a full bike length apart.
- **The buttons.** `CONTACT_Y` keeps the tyres above the sign-in buttons on a 19.5:9 screen. Move the
  buttons and it has to follow.
- **The first frame.** `encode.sh` starts the clip at frame 160, where the sun has come into view, and
  saves the same frame as the poster, so the app goes from picture to video without a jump.
- **The veils.** The dark top and bottom are not in the clip: the app draws them
  (`theme.colors.rideScene`). Over the brightest frames they leave the tagline 4.6:1 and "Sign In with
  Email" 5:1. A paler sky or a wider road line needs that measured again.
- **Shimmer.** Detail finer than a few pixels boils as the camera moves. So the fields
  have no grain, the asphalt's fades with distance, and the helmets are matt.
