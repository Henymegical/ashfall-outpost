// Nature is screen-facing artwork, not one atlas frame per camera angle.
// Only ground coordinates and depth change as the world rotates.
const kinds=new Set(['tree','rock','crystal']);
export const isSurfaceBillboard=kind=>kinds.has(kind);

// Ore is a decal on the ground, not an upright screen-facing sprite.
export const isSurfaceDecal=kind=>kind==='deposit';
