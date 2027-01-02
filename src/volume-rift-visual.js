import {gameState} from './world.js';
import {RIFT_RESERVE_KJ,RIFT_SERVICE_CELL_KJ} from '../shared/simulation/volume-rift-facility.js';
import {sampleVolumeDensity,vnorm,vscale,vadd,vsub,vlength} from '../shared/simulation/planet-volume.js';
import {surveyRiftBasins,riftCoordinates} from '../shared/simulation/volume-rift-facility.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {floodSurfacePatches} from '../shared/simulation/volume-hydrology.js';
// Each rendered triangle occupies the same surveyed radial water column as
// the authoritative pool; no screen-aligned rectangle or terrain-independent fill.
export function riftWaterMesh(f,columns,level,visible=()=>true){
 const out=[];
 for(const patch of floodSurfacePatches(columns,level,f.point)){
  const [a,b,c,d]=patch.corners,center=a.map((v,i)=>(v+b[i]+c[i]+d[i])*.25);if(!visible(center))continue;const deep=Math.min(1,patch.depth/25),color=[.086-.036*deep,.26-.075*deep,.30-.065*deep];
  for(const p of [a,b,c,a,c,d])out.push(...p,...color);
 }
 return {vertices:new Float32Array(out),opacity:.70};
}

export function riftPanelMesh(point,enabled=false){
 const frame=planetTangentBasis(point),out=[];
 const pointAt=(x,y,z)=>vadd(point,vadd(vscale(frame.right,x),vadd(vscale(frame.forward,y),vscale(frame.up,z))));
 function box(x0,y0,z0,x1,y1,z1,c){
  const v=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]].map(p=>pointAt(...p));
  const faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
  for(let k=0;k<faces.length;k++){const [a,b,d,e]=faces[k],t=k===1?1.18:k===4?.66:.84;for(const i of [a,b,d,a,d,e])out.push(...v[i],...c.map(n=>n*t));}
 }
 box(-7,-3,-8,7,3,7,[.16,.19,.22]);box(-8,-4,-8,8,4,-5,[.25,.25,.23]);box(-5,-4,1,5,-3.3,5,[.085,.11,.13]);box(-3,-4.5,2,3,-4,4,enabled?[.30,.72,.56]:[.67,.43,.22]);
 return {vertices:new Float32Array(out),opacity:1};
}

export function riftPipeMesh(f,density){
 const out=[],c=[.23,.25,.24],band=[.34,.26,.17],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 for(let i=1;i<f.pipePath.length;i++){const a=f.pipePath[i-1],b=f.pipePath[i],delta=vsub(b,a),length=vlength(delta),axis=vnorm(delta),r=vnorm(cross(axis,vnorm(a))),u=vnorm(cross(r,axis)),segments=Math.ceil(length/10);
  for(let k=0;k<segments;k++){const start=vadd(a,vscale(delta,k/segments)),end=vadd(a,vscale(delta,(k+1)/segments)),mid=vscale(vadd(start,end),.5);if(density(mid)>-2)continue;
   const radius=k%5===0?2.75:1.9,color=k%5===0?band:c;
   const ring=(p,j)=>vadd(p,vadd(vscale(r,Math.cos(j*Math.PI/3)*radius),vscale(u,Math.sin(j*Math.PI/3)*radius)));
   for(let j=0;j<6;j++){const v=[ring(start,j),ring(start,j+1),ring(end,j+1),ring(end,j)],shade=.68+.32*(j===0||j===1);for(const n of [0,1,2,0,2,3])out.push(...v[n],...color.map(x=>x*shade));}
  }
 }
 return {vertices:new Float32Array(out),opacity:1};
}
export function riftSurveyObjective(f,progress={},position,extension=null){
 const q=riftCoordinates(f.radius,position),w=f.surveyWaypoints,entryHeight=riftCoordinates(f.radius,f.archiveEntry)?.h??0;
 const toArchive=()=>{if(q&&q.x< -650&&q.y<142)return {point:w.galleryRamp,label:'Поднимись на переход галереи'};if(q&&q.x< -485&&q.y>=100)return {point:w.bridge,label:'Через верхний переход к архиву'};if(q&&q.y>100&&q.x> -485&&q.x< -410)return {point:w.archiveRampBottom,label:'Спустись по рампе архива'};return null;};
 if(!progress.pumpUsed||!progress.archiveCleared){const route=toArchive();if(route)return route;const inside=vlength(vsub(position,f.archiveEntry))<150||q&&q.x< -200&&q.x> -600&&q.h<entryHeight-18;return {point:inside?f.pumpPanel:f.archiveEntry,label:progress.pumpUsed?'Дождись безопасной глубины архива':'Найди управление насосом'};}
 if(!progress.archive){const route=toArchive();return route??{point:f.surveyStations.archive,label:'Считать архив'};}
 if(!progress.gallery){if(q&&q.x> -650&&q.y<80)return {point:w.archiveRampBottom,label:'Рампа верхнего перехода'};if(q&&q.x> -650&&q.y<142)return {point:w.bridge,label:'Верхний переход'};return {point:f.surveyStations.gallery,label:'Обследовать верхнюю галерею'};}
 if(!progress.complete){const route=toArchive();return route??{point:f.pumpPanel,label:'Передать данные на пульт'};}
 if(extension?.started&&!extension.complete){
  const archiveInside=q&&q.x< -218&&q.x> -600&&q.h<entryHeight-12,galleryHeight=riftCoordinates(f.radius,f.galleryEntry)?.h??0,galleryInside=q&&q.x< -660&&q.x> -1100&&q.h<galleryHeight-12;
  const nearArchive=vlength(vsub(position,f.archiveEntry))<100,nearGallery=vlength(vsub(position,f.galleryEntry))<110;
  if(!extension.sample&&(!extension.cleared||extension.route?.unsafe)){if(galleryInside)return {point:f.galleryEntry,label:'Выйди из галереи к пульту'};return {point:archiveInside||nearArchive?f.pumpPanel:f.archiveEntry,label:'Осушить нижнюю галерею обратной перекачкой'};}
  if(!extension.sample){if(archiveInside)return {point:f.archiveEntry,label:'Архив затоплен · выйди на поверхность'};return {point:galleryInside||nearGallery?f.surveyStations['gallery-lower']:f.galleryEntry,label:galleryInside||nearGallery?'Считать данные нижней галереи':'Второй вход · по поверхности'};}
  if(galleryInside)return {point:f.galleryEntry,label:'Вернись на поверхность через галерею'};
  return {point:archiveInside||nearArchive?f.pumpPanel:f.archiveEntry,label:'Передать дополнительные данные на пульт'};
 }
 return {point:f.archiveEntry,label:extension?.complete?'Дополнительное обследование завершено · выход':'Обследование завершено · выход'};
}
// Physical camera and diagnostic cutaway are different depth passes. The
// former owns a real stone depth buffer and must not require the DEV mask
// (otherwise water disappears when its notebook/section is closed).
export function createRiftWaterMeshCache(f,survey){
 const cache=new Map();
 return (r,camera,renderer)=>{
  if(!r||!camera)return [];
  const physical=Boolean(camera.interior),aperture=physical?null:renderer.aperture;
  if(!physical&&((camera.cutaway??0)<.56||!aperture))return [];
  const viewKey=physical?'physical':camera.view.map(n=>Math.round(n*16)).join(':'),revision=physical?renderer.geometryRevision??0:0,meshes=[];
  for(const [id,cols] of survey.columns){
   const level=Math.round(r.levels[id]*4)/4;if(!Number.isFinite(level))continue;
   const old=cache.get(id);if(!old||old.level!==level||old.aperture!==aperture||old.viewKey!==viewKey||old.revision!==revision)cache.set(id,{level,aperture,viewKey,revision,mesh:riftWaterMesh(f,cols,level,point=>renderer.isSectionVisible(point,camera))});
   const m=cache.get(id).mesh;if(m.vertices.length)meshes.push(m);
  }
  return meshes;
 };
}
export function attachVolumeRiftVisual(scene,state){
 const f=state.world.riftFacility;if(!f)return;
 const survey=surveyRiftBasins(f,p=>sampleVolumeDensity(state.world,p)),grids=new Map();
 for(const [id,cols] of survey.columns){const b=f.basinSurveys[id];grids.set(id,{...b,cells:new Map(cols.map(c=>[`${Math.floor((c.x-b.x0)/8)}:${Math.floor((c.y-b.y0)/8)}`,c]))});}
 const localWaterDepth=(position,snapshot)=>{if(!snapshot)return 0;const q=riftCoordinates(f.radius,position);if(!q)return 0;
  for(const [id,b] of grids){if(q.x<b.x0||q.x>=b.x1||q.y<b.y0||q.y>=b.y1)continue;const c=b.cells.get(`${Math.floor((q.x-b.x0)/8)}:${Math.floor((q.y-b.y0)/8)}`),level=snapshot.levels?.[id];
   if(c&&q.h>=c.floor-6&&q.h<=c.roof+3&&level>c.floor&&q.h<level)return level-q.h;
  }return 0;
 };
 state.riftWaterInput=(input,position,snapshot=scene.snapshot?.volumeRift)=>{
  if(!snapshot)return input;const d=localWaterDepth(position,snapshot);return {...input,...(d>0?{jump:false,speedScale:Math.max(.15,1-d/22)}:{}),waterDepthAt:p=>localWaterDepth(p,snapshot)};
 };
 const panel=document.createElement('section');panel.id='volume-rift-panel';panel.className='volume-haul-panel';panel.hidden=true;
 panel.innerHTML='<header>ВОДОСБОР РАЗЛОМА <span data-rift-power></span></header><div data-rift-routes></div><small data-rift-progress></small><div class="haul-actions"><button type="button" data-rift-toggle>Запустить насос</button><button type="button" data-rift-recharge>Пополнить энергию</button><button type="button" data-rift-reverse>Вода → архив</button><button type="button" data-rift-survey>Считать данные</button></div>';
 document.getElementById('game')?.append(panel);if(!panel.isConnected)document.body.append(panel);
 const guide=document.createElement('span');guide.className='panel';guide.style.cssText='position:absolute;top:104px;right:12px;padding:8px;pointer-events:none;z-index:6;color:#adc9c6;font-size:11px';guide.hidden=true;document.getElementById('game')?.append(guide);
 const button=panel.querySelector('[data-rift-toggle]'),recharge=panel.querySelector('[data-rift-recharge]'),reverse=panel.querySelector('[data-rift-reverse]'),inspect=panel.querySelector('[data-rift-survey]');let activeSite=null;const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 recharge.onclick=()=>{state.dispatch?.('volume-rift-recharge',{},m=>`Резерв пополнен на ${m} кДж`);recharge.blur();};
 button.onclick=()=>{const r=scene.snapshot?.volumeRift;if(r)state.dispatch?.('volume-rift-pump',{enabled:!r.enabled});button.blur();};reverse.onclick=()=>{const r=scene.snapshot?.volumeRift;if(r)state.dispatch?.('volume-rift-pump',{enabled:!r.galleryEnabled,direction:'gallery'});reverse.blur();};inspect.onclick=()=>{const site=activeSite;if(site)state.dispatch?.('volume-rift-survey',{site},()=>site==='panel'?'Обследование водосбора завершено':site==='gallery-report'?'Дополнительное обследование завершено':'Данные записаны');inspect.blur();};
 const waterMeshes=createRiftWaterMeshCache(f,survey),hardware=[riftPanelMesh(f.pumpPanel,false),riftPanelMesh(f.pumpPanel,true)],surveyHardware=Object.fromEntries(['archive','gallery','gallery-lower'].map(k=>[k,[riftPanelMesh(f.surveyStations[k],false),riftPanelMesh(f.surveyStations[k],true)]])),pipes=riftPipeMesh(f,p=>sampleVolumeDensity(state.world,p));
 state.collectRiftHardware=()=>{const r=scene.snapshot?.volumeRift,p=state.actor.position,visible=vlength(vsub(p,f.pumpPanel))<600?[hardware[r?.enabled||r?.galleryEnabled?1:0],pipes]:[];for(const k of ['archive','gallery','gallery-lower'])if((k!=='gallery-lower'||r?.progress?.complete)&&vlength(vsub(p,f.surveyStations[k]))<400)visible.push(surveyHardware[k][(k==='gallery-lower'?r?.extension?.sample:r?.progress?.[k])?1:0]);return visible;};
 state.collectRiftWater=()=>{
  const r=scene.snapshot?.volumeRift,p=state.actor.position,progress=r?.progress??{},extension=r?.extension??{},near=vlength(vsub(p,f.pumpPanel))<=48;
  activeSite=Object.keys(f.surveyStations).find(k=>(k!=='gallery-lower'||progress.complete)&&vlength(vsub(p,f.surveyStations[k]))<=42)??null;if(activeSite==='panel'&&progress.complete&&extension.sample&&!extension.complete)activeSite='gallery-report';panel.hidden=!r||(!near&&!activeSite)||scene.inBag||state.menuOpen;
  guide.hidden=!r||scene.inBag||state.menuOpen;const objective=riftSurveyObjective(f,progress,p,extension),distance=vlength(vsub(p,objective.point));
  if(!guide.hidden){const delta=vsub(objective.point,p),heading=state.camera&&Math.atan2(delta.reduce((n,v,i)=>n+v*state.camera.right[i],0),delta.reduce((n,v,i)=>n+v*state.camera.up[i],0)),arrows=['↑','↗','→','↘','↓','↙','←','↖'];text(guide,objective.label+' '+arrows[((Math.round((heading||0)/(Math.PI/4))%8)+8)%8]+' '+Math.round(distance)+' м');}
  if(!panel.hidden){
   const running=r.galleryEnabled||r.enabled,status=r.galleryEnabled?r.galleryStatus:r.status;
   text(panel.querySelector('[data-rift-power]'),Math.round(r.energyKJ/RIFT_RESERVE_KJ*100)+'% · '+(status==='flowing'?'● ПЕРЕКАЧКА':running?'○ ОЖИДАНИЕ':'○ ВЫКЛ'));
   const routeText=x=>x.depth.toFixed(1)+' м'+(x.unsafe?' · опасно':' · доступно');
   text(panel.querySelector('[data-rift-routes]'),r.routes.map(x=>(x.basin==='archive'?'Архив':'Галерея')+': '+routeText(x)).join(' / ')+(progress.complete&&extension.route?' / Нижняя: '+routeText(extension.route):''));
   text(panel.querySelector('[data-rift-progress]'),progress.complete?(extension.complete?'Доп. обследование завершено':extension.started?'Доп. обследование · '+objective.label:'Данные сохранены · доступны обратная перекачка и второй вход'):`Обследование ${Number(!!progress.archive)+Number(!!progress.gallery)+Number(!!progress.complete)}/3 · ${objective.label}`);
   recharge.hidden=!near;recharge.disabled=running||!r.roomForCell||(gameState.cell??0)<1;recharge.textContent=running?'Останови насос для сервиса':!r.roomForCell?'Резерв почти полный':(gameState.cell??0)<1?`Нужна ячейка (+${RIFT_SERVICE_CELL_KJ} кДж)`:`+${RIFT_SERVICE_CELL_KJ} кДж · ячейки ${gameState.cell??0}`;
   button.hidden=!near;button.textContent=r.enabled?'Остановить насос':progress.complete?'Вода → галерея':'Запустить насос';
   reverse.hidden=!near||!progress.complete;reverse.textContent=r.galleryEnabled?'Остановить обратный насос':'Вода → архив';
   inspect.hidden=!activeSite;inspect.disabled=activeSite==='archive'&&(!progress.archiveCleared||progress.archive)||activeSite==='gallery'&&progress.gallery||activeSite==='panel'&&(!progress.archive||!progress.gallery||progress.complete)||activeSite==='gallery-lower'&&(!extension.started||!extension.cleared||extension.route?.unsafe||extension.sample);
   inspect.textContent=activeSite==='gallery-report'?'Передать дополнительные данные':activeSite==='gallery-lower'?'Считать нижнюю галерею':activeSite==='panel'?'Передать данные':activeSite==='archive'?'Считать архив':'Обследовать галерею';
  }
  return waterMeshes(r,state.camera,state.renderer);
 };
 scene.events.once('shutdown',()=>{panel.remove();guide.remove();});
}
