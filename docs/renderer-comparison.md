# Ashfall rendering stress test

The test page is `/renderer-bench.html`. It is independent of the actual
expedition save and runs the same game rendering code on a controlled dense
scene. Every case uses the same world positions, viewport, oriented shapes and
camera path. The current gameplay rule (large rigid buildings as meshes,
natural billboards, small directional equipment sprites and ground decals)
remains unchanged until the loaded-conveyor test is complete.

## First static comparison — 31 December 2026

Windows Chrome, actual ANGLE Intel UHD Graphics Direct3D 11 renderer, 1724×707
rendering area, unpowered conveyors without cargo; 1.8 s static, four cold
90-degree rotations, explicit atlas preparation, and four warm rotations.
The benchmark is isolated visual rendering, not the entire factory simulation.
p99 is the frame-time 99th percentile (lower is better). Individual short
runs are noisy; a comparison of distributions matters more than 1–2 FPS.

| Objects | Method | Static FPS | Cold FPS / p99 ms | Warm FPS / p99 ms | RGBA texture MiB |
|---|---|---:|---:|---:|---:|
| 1024 belts | 36-direction atlas | 59.7 | 54.4 / 66.3 | 59.8 / 48.0 | 3.480 |
| 1024 belts | shared GPU mesh | 59.4 | 57.6 / 50.7 | 57.8 / 50.8 | 0.176 |
| 1024 belts | per-instance procedural | 7.3 | 7.3 / 157.3 | 7.7 / 145.9 | 0 |
| 256 relays | 36-direction atlas | 58.2 | 58.2 / 56.5 | 57.8 / 50.2 | 2.722 |
| 256 relays | shared GPU mesh | 59.9 | 60.0 / 17.6 | 60.0 / 17.4 | 0.100 |
| 256 relays | per-instance procedural | 3.6 | 3.5 / 412.0 | 2.4 / 434.9 | 0 |

Mesh geometry buffers additionally occupy about 207 KB (belt variants) and
93 KB (relay). RGBA estimate does not include driver allocation, CPU texture
copies, depth buffers or engine overhead. All six tests reported WebGL error
0. In this implementation a true GPU mesh is rendered into a shared model
texture once per type/shape and pose, then composited as an image for every
instance; it is not one independent 3D draw call per building.

The hardware result strongly supports the relay mesh and rules out painting
every individual conveyor or core on every visual frame. Static belt atlases
and meshes both approach the display's refresh limit; cold p99 and memory
favor meshes. The loaded conveyor needs a separate test.

## Loaded-belt benchmark

The additional suite puts a moving load on every one of 1,024 belts, animates
the seven slats, and traverses the actual straight/quarter-turn path. Compare
per-instance procedural, shared procedural body cache, 36-direction body atlas
with shared moving slats, shared GPU body with layered slats, and real GPU mesh
with animated slat geometry in the same model texture. Cargo is an independent
cached sprite whose position follows the gameplay's 900 ms track progress.
This is a renderer-only stress fixture; actual gameplay remains authoritative.
