// Nature is screen-facing artwork, not one atlas frame per camera angle.
// Only ground coordinates and depth change as the world rotates.
const kinds=new Set(['tree','rock','crystal','deposit']);
export const isSurfaceBillboard=kind=>kinds.has(kind);
