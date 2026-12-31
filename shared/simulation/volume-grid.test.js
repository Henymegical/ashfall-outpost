import test from 'node:test';
import assert from 'node:assert/strict';
import {PLANET_FACES,chartRadial} from './planet-sphere.js';
import {VOLUME_GRID_SIZE,VOLUME_GRID_CELL,radialToVolumeGrid,volumeGridToRadial,canonicalVolumeCell,volumeGridNeighbor,gridFaceAt,volumeFootprintCells,validVolumeFootprint,volumeGridOutput,volumeUnitCenter,physicalGridDistance,createVolumeFootprintIndex,volumeFootprintsOverlap,volumePlacementRadii} from './volume-grid.js';
import {createPlanetVolume,vlength,vsub} from './planet-volume.js';
test('every edge of all six physical cube charts has exact reversible cell adjacency, never atlas-wrap teleporting',()=>{
 const size=VOLUME_GRID_SIZE,cell=VOLUME_GRID_CELL,n=size/cell;
 let checked=0;
 for(const face of PLANET_FACES)for(let d=0;d<4;d++)for(let i=0;i<n;i++){
  const x=d===0?size-cell/2:d===2?cell/2:(i+.5)*cell,y=d===1?size-cell/2:d===3?cell/2:(i+.5)*cell;
  const a=canonicalVolumeCell(chartRadial(face.id,x,y,size)),b=volumeGridNeighbor(a,d);
  assert.notEqual(a.face,b.face);assert.ok(b.reverse>=0);const back=volumeGridNeighbor(b,b.reverse);assert.deepEqual([back.x,back.y],[a.x,a.y]);
  const distance=physicalGridDistance(createPlanetVolume(7),{x:a.x+16,y:a.y+16},{x:b.x+16,y:b.y+16});assert.ok(distance<34&&distance>8);
  checked++;
 }
 assert.equal(checked,4608);
});
test('global chart roundtrip and building footprints crossing chart edges are physically canonical',()=>{
 const world=createPlanetVolume(7);
 for(const face of PLANET_FACES){
  for(const [x,y] of [[11,10],[1000,3000],[5100,3200],[6143,6143]]){
   const n=chartRadial(face.id,x,y,VOLUME_GRID_SIZE),a=radialToVolumeGrid(n),back=volumeGridToRadial(a.x,a.y);assert.ok(vlength(vsub(n,back))<1e-7);
  }
  const a=canonicalVolumeCell(chartRadial(face.id,VOLUME_GRID_SIZE-16,3000,VOLUME_GRID_SIZE)),p={...a,w:64,h:64,dir:0};
  assert.ok(validVolumeFootprint(p));assert.equal(volumeFootprintCells(p).length,4);assert.equal(new Set(volumeFootprintCells(p).map(cell=>cell.face)).size,2);assert.ok(volumeUnitCenter(world,p));
  const out=volumeGridOutput(p,{x:p.x+p.w,y:p.y});assert.ok(gridFaceAt(out.x,out.y));assert.notEqual(out.face,a.face);
 }
});
test('the established factory carries real ore across a physically adjoining face with rotated belt heading',async()=>{
 const {unit,outputCell,supply,tick}=await import('./factory.js');
 const size=VOLUME_GRID_SIZE;
 for(const face of PLANET_FACES)for(const d of [0,1,2,3]){
  const x=d===0?size-16:d===2?16:size/2+16,y=d===1?size-16:d===3?16:size/2+16;
  const a=canonicalVolumeCell(chartRadial(face.id,x,y,size)),b=volumeGridNeighbor(a,d),c=volumeGridNeighbor(b,b.dir);
  const source=Object.assign(unit('belt',a.x,a.y,d),{volumeGrid:true,ore:1,elapsed:900});
  const dest=Object.assign(unit('belt',b.x,b.y,b.dir),{volumeGrid:true});
  const storage=Object.assign(unit('crate',c.x-(c.dir===2?32:0),c.y-(c.dir===3?32:0),c.dir),{volumeGrid:true});
  const units=[source,dest,storage];supply(units,true);assert.equal(dest.inDir,b.dir);
  const out=outputCell(source);assert.equal(out.x,dest.x);assert.equal(out.y,dest.y);
  tick(units,50,[]);assert.equal(source.ore,0);assert.equal(dest.ore,1);
  tick(units,900,[]);assert.equal(dest.ore,0);assert.equal(storage.ore,1);
 }
});

test('canonical footprint index matches exact linear tests through all face seams and live health changes',()=>{
 const size=VOLUME_GRID_SIZE,props=[];
 for(const face of PLANET_FACES)for(const [x,y] of [[16,16],[size-16,16],[16,size-16],[size-16,size-16],[size/2+16,size/2+16]])props.push({...canonicalVolumeCell(chartRadial(face.id,x,y,size)),w:64,h:64,hp:10});
 const index=createVolumeFootprintIndex(props),active=p=>p.hp!==0;
 for(const p of props)for(const c of volumeFootprintCells(p)){
  const q={...c,w:32,h:32};assert.equal(index.some(q,active),props.some(other=>active(other)&&volumeFootprintsOverlap(q,other)));
  assert.equal(index.at(c,active),props.find(other=>active(other)&&volumeFootprintsOverlap(q,other))??null);
 }
 props[0].hp=0;const only=p=>p===props[0]&&active(p);assert.equal(index.some(props[0],only),false);
});

test('short conveyor accepts an even uphill or downhill slab but rejects jagged and steep terrain',()=>{assert.equal(volumePlacementRadii('belt',[100,116,116,100,108]),true);assert.equal(volumePlacementRadii('belt',[116,100,100,116,108]),true);assert.equal(volumePlacementRadii('machine',[100,116,116,100,108]),false);assert.equal(volumePlacementRadii('belt',[100,126,126,100,113]),false);assert.equal(volumePlacementRadii('belt',[100,100,100,100,110]),false);assert.equal(volumePlacementRadii('belt',[100,115,100,115,108]),false);});
