# Basic planetary factory — model transition

The spherical world now uses the same cached, depth-tested GPU body model for each of the seven basic structures (drill, conveyor, furnace, crate, generator, turret, lamp), plus the existing relay. Natural props and actors retain their pixel-art paths. This is the existing game, not a second demo. The old map keeps its former mesh footprint rule and `?render=2d` is still an explicit fallback. The GPU path composes one shared geometry render per type/shape/phase, not a separate renderer for each structure.

Powered straight/elbow conveyor meshes update their slats at 30 Hz; cargo is a separate, cached artwork instance positioned by the same track geometry. It uses actual authoritative material and elapsed progress, with at most 80ms of capped visual interpolation. When unpowered, belts use a static mesh; their cargo does not advance. Removal and visibility also remove/hide cargo. Existing mechanism details, output indicators, glow and actor occlusion remain separate from the rigid mesh.

Advanced production recipes remain implemented and saved, but are temporarily grey in the spherical catalogue and blocked by both UI and authoritative crafting/build commands. This is an intentional scope cut, not deletion. The familiar 45-degree camera gains bounded inertia with a dedicated exact-centering toggle; terrain-only resolution is fixed at 65% by the player’s request; the selector is removed, with full-resolution sprites and HUD preserved.

## Verification

- 488 tests passed (216 + 224 + 18 + 30), `npm run build` passed.
- `tools/volume-main-smoke.mjs`: real worker simulation, placement, movement, excavation of 20 cells, reload and rotation, fog/local lights and post effects, zero JS errors.
- `tools/volume-basic-factory-smoke.mjs`: actual solo authority loaded a ten-structure fixture; eight basic types plus straight and curved belts were real GPU models, all three powered belts animated. Real cargo moved along the track, arrived at the receiving crate, drill produced material; rotation, grey catalogue, rejection of advanced build, fixed camera toggle and zero JS errors verified. Screenshots from isolated QA fixture do not imply its creation in the user's save.
- Frame rates from isolated rendering benchmark are not full-game frame rates. Actual heavy game performance and remaining terrain/shadow/creature/projectile polish are separate work.

The local touch toggle uses the same scene actions and movement commands, with a virtual joystick, world tapping, camera/zoom, mining, inspection, rotation, dismantling, jump, inventory and cancel. The keyboard remains available. Conveyor outlet chevrons are incorporated in the mesh, and placement preview rotation refreshes the matching geometry.
