import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,vnorm,vscale,vadd,planetSurfaceRadius,excavateVolume,volumeChunkKey} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {safeVolumeExteriorCamera} from './volume-interior-camera.js';
import {localVolumeChunkIds,volumeCameraGroundChunkIds,volumeVisibleEditedChunks,volumePreviewWarmIds} from './planet-volume-renderer.js';
test('the real owner seed at grazing pitch requires surface chunks beyond the actor-only neighbourhood',()=>{
 const world=createPlanetVolume(117167442),p=[0,0,3071],frame=planetTangentBasis(p),base=makePlanetCamera(p,frame,{yaw:.95758,pitch:.087266,distance:580,perspective:.16}),camera=safeVolumeExteriorCamera(world,base,p,1.324815),local=new Set(localVolumeChunkIds(p)),ids=volumeCameraGroundChunkIds(world,camera);
 assert.ok(ids.includes('-2:-2:11')&&ids.filter(x=>!local.has(x)).length>=5);
 assert.ok(ids.length<=20&&new Set(ids).size===ids.length);
 assert.deepEqual(volumeCameraGroundChunkIds(world,{...camera,interior:true}),[]);
 assert.deepEqual(volumeCameraGroundChunkIds(world,{...camera,pitch:.8}),[]);
});

test('temporary coarse terrain is extracted from actual density for the new visible foreground without full chunk generation',async()=>{
 const {meshVolumeChunk}=await import('../shared/simulation/planet-volume-mesh.js');const w=createPlanetVolume(117167442),id='-1:-2:11',preview=meshVolumeChunk(w,id,{preview:true}),full=meshVolumeChunk(w,id);assert.ok(preview.triangles>10&&preview.triangles<full.triangles*.42);assert.ok([...preview.positions].every(Number.isFinite));assert.equal(preview.revision,full.revision);
});

test('distant visible excavations remain in the physical mesh request before the explorer approaches',()=>{const w=createPlanetVolume(512),n=vnorm([-.11,.07,1]),r=planetSurfaceRadius(w,n),position=vscale(n,r),frame=planetTangentBasis(position),ahead=vadd(vscale(frame.forward,Math.cos(-Math.PI/6)),vscale(frame.right,Math.sin(-Math.PI/6))),pit=vnorm(vadd(position,vscale(ahead,560))),surface=planetSurfaceRadius(w,pit),point=vscale(pit,surface);for(const d of [0,20,36])excavateVolume(w,vscale(pit,surface-d),38);const camera=makePlanetCamera(position,frame,{yaw:-Math.PI/6,pitch:.7,distance:580,perspective:.16,zoom:.55,far:4300});const ids=volumeVisibleEditedChunks(w,{...camera,cutaway:0},position);assert.ok(ids.length>0&&ids.length<=12);assert.ok(ids.includes(volumeChunkKey(point)));assert.ok(ids.some(id=>!localVolumeChunkIds(position).includes(id)));assert.deepEqual(volumeVisibleEditedChunks(w,{...camera,interior:true},position),[]);});

// A real grazing ray from the reported thin slit hit the full density mesh,
// but missed the previous 64 m preview approximation completely.
test('temporary density mesh covers the actual grazing ray before full detail arrives',async()=>{
 const {meshVolumeChunk}=await import('../shared/simulation/planet-volume-mesh.js');
 const w=createPlanetVolume(512),o=[-464.5420431508024,775.4124416346874,3041.4559811388767],d=[.7642326835413169,-.6295712579558901,-.13995869591802962];
 const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const hit=mesh=>{const p=mesh.positions;let nearest=Infinity;for(let i=0;i<p.length;i+=9){const a=[...p.subarray(i,i+3)],b=[...p.subarray(i+3,i+6)],c=[...p.subarray(i+6,i+9)],e=sub(b,a),f=sub(c,a),h=cross(d,f),det=dot(e,h);if(Math.abs(det)<1e-8)continue;const q=sub(o,a),u=dot(q,h)/det;if(u<0||u>1)continue;const r=cross(q,e),v=dot(d,r)/det;if(v<0||u+v>1)continue;const t=dot(f,r)/det;if(t>0)nearest=Math.min(nearest,t);}return nearest;};
 const preview=hit(meshVolumeChunk(w,'-1:2:11',{preview:true})),full=hit(meshVolumeChunk(w,'-1:2:11'));assert.ok(Number.isFinite(preview)&&Math.abs(preview-full)<2);
});

// The two LODs must intersect the chunk face at identical coordinates, not
// merely place similar heights on opposite sides of its boundary.
test('temporary and final terrain share exact physical contour on chunk faces',async()=>{
 const {meshVolumeChunk}=await import('../shared/simulation/planet-volume-mesh.js');const w=createPlanetVolume(512),id='-2:-2:12',preview=meshVolumeChunk(w,id,{preview:true}),full=meshVolumeChunk(w,id);
 const segments=(m,axis,coord)=>{const a=m.positions,out=new Set();for(let i=0;i<a.length;i+=9)for(let j=0;j<3;j++){const v=[...a.subarray(i+j*3,i+j*3+3)],k=(j+1)%3,u=[...a.subarray(i+k*3,i+k*3+3)];if(Math.abs(v[axis]-coord)<.001&&Math.abs(u[axis]-coord)<.001){const key=[v.map(x=>Math.round(x*1000)).join(':'),u.map(x=>Math.round(x*1000)).join(':')].sort().join('|');out.add(key);}}return [...out].sort();};
 const expected=segments(full,1,-256);assert.ok(expected.length>0);assert.deepEqual(segments(preview,1,-256),expected);
});

// The two observed turn-time gaps sit in different yaw directions; both
// are prepared ahead of camera movement by the bounded surface ring.
test('background warm ring covers reported opposite horizon headings within its cache bound',()=>{const w=createPlanetVolume(512),p=[-333.326,212.116,3030.2],ids=volumePreviewWarmIds(w,p);assert.ok(ids.includes('-1:2:11')&&ids.includes('-2:-2:12'));assert.ok(ids.length<=160&&new Set(ids).size===ids.length);assert.ok(ids.some(id=>!localVolumeChunkIds(p,2).includes(id)));});
