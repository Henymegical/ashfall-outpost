import {PixelBrush} from './pixel-brush.js';

// A lair is recognizable from fossil-like flakes and shallow mineral scars
// sunk into the existing material. It is not a collider or a luminous decal.
// The deterministic marks follow actual walkable terrain for every orbit.
const rand=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
export function caveLairMarks(layout,site){
  if(!site)return [];
  const {home,id}=site,marks=[],crusher=site.species==='crusher',prism=site.species==='prism';
  const seed=id*137+home.x*.031+home.y*.017;
  const allowed=(x,y,r=5)=>layout.open(x,y,r)&&layout.grid?.[Math.floor(y/64)]?.[Math.floor(x/64)]==='.';
  // Clumps on two flanks of the chamber, not a perfect circle. Every fragment
  // is small and flush to the floor, so it never looks like a blocking prop.
  for(let i=0;i<34;i++){
    const side=i%2,angle=(side?2.45:-.45)+(rand(seed+i*6)-.5)*1.5;
    const reach=45+rand(seed+i*6+1)*88;
    const x=home.x+Math.cos(angle)*reach,y=home.y+Math.sin(angle)*reach;
    const orientation=crusher?(side?2.45:-.45)+(rand(seed+i*6+2)-.5)*.8:angle+(rand(seed+i*6+2)-.5)*2;
    const size=(crusher?8:4)+rand(seed+i*6+3)*(crusher?16:11),dx=Math.cos(orientation)*size,dy=Math.sin(orientation)*size;
    const nx=-dy*.28,ny=dx*.28;
    const points=[{x:x-dx*.55,y:y-dy*.55},{x:x-nx,y:y-ny},{x:x+dx*.6,y:y+dy*.6},{x:x+nx,y:y+ny}];
    if(!points.every(p=>allowed(p.x,p.y)))continue;
    marks.push({points,tint:prism?[0x657695,0x6d6890,0x8292ae][i%3]:crusher?[0x806058,0x584850,0x805f56][i%3]:[0x8c827e,0x6b697b,0x5d7971][i%3],edge:prism?0xb7c7e9:crusher?0xc08c6b:i%3===2?0xa2c2ad:0xa99a8d});
  }
  return marks;
}
export function createCaveLair(scene,site){
  if(!site)return null;
  const marks=caveLairMarks(scene.layout,site),view=scene.add.graphics().setDepth(-10.7).setName(site.species==='crusher'?'crusher-lair':site.species==='prism'?'prism-lair':'warden-lair');
  const redraw=()=>{
    const g=new PixelBrush(view.clear()),ground=scene.layout.relief.project;
    for(const {points,tint,edge} of marks){
      const p=points.map(v=>ground(v.x,v.y));
      g.fillStyle(0x28262f,.72).fillPoints(p,true);
      // Slightly offset facets highlight individual minerals as before, while
      // the darkest exterior remains in contact with the actual ground.
      const mid={x:(p[0].x+p[1].x+p[2].x+p[3].x)/4,y:(p[0].y+p[1].y+p[2].y+p[3].y)/4};
      g.fillStyle(tint,.8).fillPoints([p[0],p[1],p[2],mid],true);
      g.lineStyle(1.6,edge,.57).lineBetween(p[0].x,p[0].y,p[1].x,p[1].y);
    }
  };
  view.orbitAnchor=redraw;redraw();return view;
}
