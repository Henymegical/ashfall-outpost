// The visible geometry and material use precisely the same mined-cell mask.
export function caveExcavationMap(layout){
 return layout.grid.map((row,y)=>row.map((c,x)=>['#','d'].includes(c)?layout.dug.has(y*row.length+x)?'.':'#':c));
}
