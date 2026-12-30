// The cave's own wall renderer supplies natural wall geometry and mineral
// seams. This small matte bedrock patch conceals yet-unworked floor. It is
// lifted when the rock is removed, revealing the baked terrain below.
export function caveExcavationMap(layout){
 return layout.grid.map((row,y)=>row.map((c,x)=>c==='d'&&!layout.dug.has(y*row.length+x)?'#':c==='d'?'.':c));
}
export function createExcavationWall(scene,center,id){
 const view=scene.add.graphics().setName('excavation-marker'),cover=scene.add.graphics().setName('excavation-bedrock').setDepth(-10.8);
 const x=center.x,y=center.y,relief=scene.layout.relief;
 view.excavationCover=cover;
 view.once('destroy',()=>{if(cover.scene)cover.destroy();});
 const redraw=()=>{
  cover.clear();
  const color=(a,b)=>{
    const shade=Math.round(17+2.5*Math.sin(a/48+b/67)+1.5*Math.cos(b/26-a/41));
    return (shade<<16)|((shade+1)<<8)|(shade+7);
  };
  // World-space dark shale patches obscure the not-yet-excavated floor;
  // no bright square plane and no seam per projected screen angle.
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
    const a=x-32+i*16,b=y-32+j*16;
    const poly=[[a,b],[a+16,b],[a+16,b+16],[a,b+16]].map(([u,v])=>relief.project(u,v));
    cover.fillStyle(color(a+8,b+8)).fillPoints(poly,true);
  }
 };
 view.orbitAnchor=redraw;redraw();return view;
}
