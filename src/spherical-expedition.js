import {outpostEndpoint} from '../shared/protocol/endpoint.js';
import {createSphereGroundRenderer,buildSphereGroundMesh,sphereStoneColor} from './spherical-ground-renderer.js';
import {PLANET_RADIUS,PLANET_FACE_SIZE,PLANET_FACES,chartRadial,canonicalChart,chartCell,cellKey,localPlanetCells,stablePlanetHash,spherePoint,planetDistance,tangentFrame,walkSphere,sphericalRelief,dot3,add3,scale3,normalize3} from '../shared/simulation/planet-sphere.js';
import {Client} from '@colyseus/sdk';
import {MATERIALS} from '../shared/simulation/materials.js';
import {SPHERE_ROOM_NAME,SPHERE_PROTOCOL,SPHERE_COMMAND,SPHERE_RESULT} from '../shared/protocol/spherical.js';
import {SPHERE_BASE,SPHERE_CELL,createSphericalWorld,createSphericalPlayer,planetCellMaterial,sphereTerrainHeight,stepSphericalPlayer,mineSphericalCell,buildSphericalBeacon,sphereBagCount,describeSphereBag,serializeSphericalWorld,serializeSphericalPlayer} from '../shared/simulation/spherical-world.js';
const $=id=>document.getElementById(id),canvas=$('planet-view'),ctx=canvas.getContext('2d',{alpha:true}),groundCanvas=$('planet-ground'),gpu=new URLSearchParams(location.search).get('renderer')==='canvas'?null:createSphereGroundRenderer(groundCanvas),globe=$('globe-view'),gc=globe.getContext('2d');
const params=new URLSearchParams(location.search),online=params.get('coop')==='online';let seed=Number(params.get('seed')||10000)>>>0;
const key='ashfall.spherical-expedition.v1:'+seed,CELL=SPHERE_CELL,BASE=SPHERE_BASE,radius=PLANET_RADIUS,TAU=Math.PI*2;
const sub=(a,b)=>a.map((v,i)=>v-b[i]),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
let saved={};if(!online)try{saved=JSON.parse(localStorage.getItem(key)||'{}')??{};}catch{}
const oldBeacons=Array.isArray(saved.beacons)?saved.beacons.filter(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&Math.hypot(...v)>.01).map(v=>({id:cellKey(chartCell(v,CELL)),owner:'solo'})):[];
const oldReserves=Object.fromEntries((Array.isArray(saved.depleted)?saved.depleted:[]).filter(id=>typeof id==='string').map(id=>[id,0]));
let world=createSphericalWorld(seed,saved.world??{reserves:oldReserves,beacons:oldBeacons}),player=createSphericalPlayer('solo',saved.player??{...saved,bag:{hematite:Number(saved.bag)||0}});
let frame=player.frame,yaw=Number.isFinite(saved.yaw)?saved.yaw:0,targetYaw=yaw;
const height=n=>sphereTerrainHeight(world,n),ground=n=>scale3(n,radius+height(n)),beaconPositions=()=>[...world.beacons.values()].map(v=>v.radial);
const oreLeft=cell=>cell.ore&&(world.reserves[cell.key]??cell.ore.reserve)>0;
let room=null,networkConnected=false,sequence=0,sendAt=0,peers=[],connection=online?'Подключение…':'Соло',notice='';
let quick=false,guide=false,last=performance.now(),lastSave=last,lastUI=-Infinity,lastGlobe=-Infinity,lastCell='',mesh=[],nearOre=null;
const keys=new Set();window.addEventListener('keydown',e=>{if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyF','KeyB','KeyV','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();keys.add(e.code);if(!e.repeat){if(e.code==='KeyQ')targetYaw-=Math.PI/2;if(e.code==='KeyE')targetYaw+=Math.PI/2;if(e.code==='KeyV')toggleSpeed();if(e.code==='KeyF')mine();if(e.code==='KeyB')build();}}});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());
function save(){if(online)return;try{localStorage.setItem(key,JSON.stringify({world:serializeSphericalWorld(world),player:serializeSphericalPlayer(player),yaw:targetYaw}));}catch{}}
window.addEventListener('pagehide',save);
function toggleSpeed(){quick=!quick;$('survey-speed').setAttribute('aria-pressed',String(quick));$('survey-speed').textContent=quick?'Разведка: быстрое движение':'Режим разведки';canvas.focus();}
$('survey-speed').onclick=toggleSpeed;$('return-base').onclick=()=>{guide=!guide;$('return-base').setAttribute('aria-pressed',String(guide));canvas.focus();};
function send(type,extra={}){if(room&&networkConnected)room.send(SPHERE_COMMAND,{type,seq:++sequence,...extra});}
function feedback(result){notice=result.error?({depleted:'Жила истощена',occupied:'Маяк здесь не помещается',materials:'Нужно 2 минерала', 'out-of-range':'Подойди ближе'}[result.error]??'Действие недоступно'):result.resource?'+1 '+(MATERIALS[result.resource]?.short??result.resource):'Маяк установлен';setTimeout(()=>{notice='';},1600);}
function mine(){if(!nearOre)return;if(online){send('mine',{cell:nearOre.key});return;}feedback(mineSphericalCell(world,player,nearOre.key));save();}
function build(){if(online){send('beacon');return;}feedback(buildSphericalBeacon(world,player));save();}
function resize(){const w=Math.max(320,Math.round(innerWidth*.76)),h=Math.max(260,Math.round(innerHeight*.76));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;groundCanvas.width=w;groundCanvas.height=h;ctx.imageSmoothingEnabled=false;}}
window.addEventListener('resize',resize);resize();
function rebuild(){
 const id=cellKey(chartCell(frame.up,256));if(id===lastCell)return;lastCell=id;
 const cells=localPlanetCells(frame.up,{cell:CELL,span:1320}),vertices=new Map();
 const vertex=(face,i,j)=>{const k=face+':'+i+':'+j;if(!vertices.has(k)){const n=chartRadial(face,i*CELL,j*CELL);const h=height(n);vertices.set(k,{n,p:scale3(n,radius+h),h});}return vertices.get(k);};
 mesh=cells.map(a=>{const {face,i,j}=a,n=chartRadial(face,(i+.5)*CELL,(j+.5)*CELL),hash=stablePlanetHash(a,seed),h=height(n),corners=[vertex(face,i,j),vertex(face,i+1,j),vertex(face,i+1,j+1),vertex(face,i,j+1)];return {key:cellKey(a),n,h,p:scale3(n,radius+h),corners,hash,ore:planetCellMaterial(a,seed),plant:hash%13===0,rock:hash%17===0};});
 if(gpu&&!gpu.lost)gpu.setMesh(buildSphereGroundMesh(mesh,seed));
}
function camFrame(){
 const c=Math.cos(yaw),s=Math.sin(yaw),right=add3(scale3(frame.right,c),scale3(frame.forward,s)),forward=add3(scale3(frame.forward,c),scale3(frame.right,-s));
 return {right,forward,up:frame.up};
}
let camera,center,renderFrame=0;
function project(p){const d=sub(p,center),x=dot3(d,camera.right),y=dot3(d,camera.forward),z=dot3(d,camera.up);
 const perspective=clamp(1/(1+y/2200),.55,1.9),scale=1.16*perspective;
 return {x:Math.round(canvas.width*.5+x*scale),y:Math.round(canvas.height*.48-y*.55*scale-z*.94*scale),depth:-y+z*.08,scale};}
function poly(points,color){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fill();}
function paintTerrain(cell,ps){
 const color=sphereStoneColor(cell,seed);poly(ps,'rgb('+color.join(',')+')');
 const p=project(cell.p);for(let n=0;n<3;n++){
   const shift=((cell.hash>>>(n*5))%17)-8,dy=((cell.hash>>>(n*6+5))%11)-5;
   ctx.fillStyle=n===1?'#a2a19a32':'#232c364d';ctx.fillRect(p.x+shift,p.y+dy,1+(cell.hash%2),1);
 }
 if(cell.hash%11===0){ctx.strokeStyle='#a5a09835';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(p.x-4,p.y+2);ctx.lineTo(p.x,p.y-1);ctx.lineTo(p.x+3,p.y+1);ctx.stroke();}

}
function shadow(p,w=19,h=7){ctx.fillStyle='#171d2990';ctx.beginPath();ctx.ellipse(p.x,p.y,w*p.scale,h*p.scale,0,0,TAU);ctx.fill();}
function shape(p,points,color){poly(points.map(([x,y])=>({x:Math.round(p.x+x*p.scale),y:Math.round(p.y+y*p.scale)})),color);}
function drawProp(cell,p){shadow(p,10,4);
 if(oreLeft(cell)){
  const c='#'+MATERIALS[cell.ore.resource].color.toString(16).padStart(6,'0');shape(p,[[-11,0],[-8,-7],[-2,-16],[6,-13],[11,-4],[8,2],[-7,4]],'#303943');
  shape(p,[[-8,-5],[-3,-14],[4,-12],[7,-5],[2,0]],c);shape(p,[[-3,-14],[4,-12],[1,-7],[-5,-8]],'#e0c6a9');
 }else if(cell.plant){
  const variant=(cell.hash>>>10)%3,colors=variant===0?['#394c4b','#627e73','#a0ad87']:variant===1?['#4c454f','#8b7180','#c7a69d']:['#324b52','#4e8891','#9ec1b9'];
  const height=variant===1?25:variant===2?36:43;
  shape(p,[[-3,1],[-2,-height*.60],[1,-height],[4,-height*.52],[3,1]],colors[0]);
  shape(p,[[-2,-height*.32],[-13,-height*.65],[-19,-height*.73],[-15,-height*.40],[-4,-height*.19]],colors[1]);
  shape(p,[[2,-height*.4],[10,-height*.80],[18,-height*.61],[11,-height*.29],[4,-height*.15]],colors[1]);
  shape(p,[[-2,-height*.58],[-7,-height*.91],[1,-height-4],[6,-height*.83],[3,-height*.5]],colors[2]);
  if(variant===1){shape(p,[[-10,-18],[-13,-25],[-7,-30],[-2,-24],[-4,-17]],'#b2a1a0');shape(p,[[7,-20],[7,-28],[14,-30],[17,-24],[13,-20]],'#b4a1a1');}
 } else if(cell.rock){shape(p,[[-12,0],[-8,-9],[0,-15],[12,-8],[13,0],[4,4]],'#333c49');shape(p,[[-8,-9],[0,-15],[12,-8],[1,-5]],'#7d7a80');}
}
function drawBeacon(p,base=false){shadow(p,base?30:13,base?12:5);if(base){shape(p,[[-27,3],[-27,-15],[-3,-29],[25,-15],[28,4],[2,17]],'#3a4651');shape(p,[[-27,-15],[-3,-29],[25,-15],[1,-3]],'#9b886e');shape(p,[[1,-3],[25,-15],[28,4],[2,17]],'#5a625f');shape(p,[[-18,-9],[-6,-15],[7,-8],[-4,-2]],'#a6d9c9');}
 shape(p,[[-3,0],[-3,-33],[2,-38],[5,-34],[4,0]],'#555f65');shape(p,[[-8,-37],[1,-43],[10,-38],[2,-31]],base?'#ffbf81':'#a0e0cb');ctx.fillStyle=base?'#dca8774a':'#9ed0d84a';ctx.beginPath();ctx.arc(p.x,p.y-37*p.scale,11*p.scale,0,TAU);ctx.fill();}
function drawActor(p,peer=null){shadow(p,14,6);const t=performance.now(),walking=peer?peer.moving:[...keys].some(k=>['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k)),stride=walking?Math.sin(t*.016)*3:0;
 shape(p,[[-7,-3+stride],[-2,-5+stride],[-1,4+stride],[-8,4+stride]],'#293341');shape(p,[[2,-5-stride],[7,-3-stride],[8,4-stride],[1,4-stride]],'#293341');
 shape(p,[[-10,-8],[-10,-21],[-5,-26],[6,-26],[11,-19],[9,-8],[4,-4],[-5,-4]],peer?'#a29bbb':'#c0a183');
 shape(p,[[-7,-19],[-6,-28],[-2,-31],[6,-30],[10,-24],[7,-17],[-2,-15]],'#e4cfaf');shape(p,[[-4,-25],[7,-25],[7,-20],[-4,-20]],'#4f8d92');shape(p,[[-10,-19],[-14,-15],[-13,-7],[-9,-7]],'#8f806b');
}
function drawWorld(){rebuild();renderFrame++;camera=camFrame();center=ground(frame.up);const drawn=gpu?.draw(camera,center);ctx.clearRect(0,0,canvas.width,canvas.height);if(!drawn){ctx.fillStyle='#29323d';ctx.fillRect(0,0,canvas.width,canvas.height);}
 const visible=[],props=[];nearOre=null;
 for(const cell of mesh){const p=project(cell.p);
  if(p.x<-150||p.y<-150||p.x>canvas.width+150||p.y>canvas.height+150)continue;if(!drawn){const pp=cell.corners.map(v=>{if(v.frame!==renderFrame){v.screen=project(v.p);v.frame=renderFrame;}return v.screen;});visible.push({cell,pp,p});}
  if(oreLeft(cell)||cell.plant||cell.rock){props.push({depth:p.depth,p,cell});if(oreLeft(cell)){const r=planetDistance(frame.up,cell.n);if(r<82&&(!nearOre||r<nearOre.r))nearOre={key:cell.key,r,resource:cell.ore.resource,reserve:world.reserves[cell.key]??cell.ore.reserve};}}
 }
 visible.sort((a,b)=>a.p.depth-b.p.depth);for(const v of visible)paintTerrain(v.cell,v.pp);
 for(const [i,n] of [BASE,...beaconPositions()].entries()){if(planetDistance(n,frame.up)<920){const p=project(ground(n));props.push({depth:p.depth,p,base:i===0,beacon:true});}}
 for(const peer of peers)if(planetDistance(peer.frame.up,frame.up)<920){const p=project(ground(peer.frame.up));props.push({depth:p.depth,p,actor:true,peer});}
 const actor=project(center);props.push({depth:actor.depth,p:actor,actor:true});props.sort((a,b)=>a.depth-b.depth);for(const v of props){if(v.actor)drawActor(v.p,v.peer);else if(v.beacon)drawBeacon(v.p,v.base);else drawProp(v.cell,v.p);}
 if(guide){const dir=sub(BASE,scale3(frame.up,dot3(BASE,frame.up))),x=dot3(dir,camera.right),y=dot3(dir,camera.forward),l=Math.hypot(x,y)||1,px=actor.x+x/l*45,py=actor.y-y/l*28-20;ctx.strokeStyle='#e7c499';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(actor.x,actor.y-21);ctx.lineTo(px,py);ctx.stroke();ctx.fillStyle='#f0bd83';ctx.fillRect(px-3,py-3,6,6);}
}
function paintGlobe(){const w=globe.width,r=w*.44,c=w/2,f=camera;gc.fillStyle='#17212b';gc.fillRect(0,0,w,w);const n=80,image=gc.createImageData(n,n);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const u=(x+.5)/n*2-1,v=(y+.5)/n*2-1,i=(y*n+x)*4,d=u*u+v*v;if(d>1)continue;const z=Math.sqrt(1-d),dir=normalize3(add3(scale3(frame.up,z),add3(scale3(f.right,u),scale3(f.forward,-v)))),h=sphericalRelief(dir,seed),a=canonicalChart(dir),edge=Math.min(a.x,a.y,PLANET_FACE_SIZE-a.x,PLANET_FACE_SIZE-a.y),light=.55+.45*z,hue=clamp(h*.09,-16,16);image.data[i]=(75+hue+(edge<900?15:0))*light;image.data[i+1]=(106+hue*.3)*light;image.data[i+2]=(113+hue*.6)*light;image.data[i+3]=255;}
 const tmp=document.createElement('canvas');tmp.width=n;tmp.height=n;tmp.getContext('2d').putImageData(image,0,0);gc.imageSmoothingEnabled=false;gc.drawImage(tmp,c-r,c-r,r*2,r*2);gc.strokeStyle='#92c3bf';gc.beginPath();gc.arc(c,c,r,0,TAU);gc.stroke();
 const mark=(v,color,size)=>{const z=dot3(v,frame.up);if(z<=0)return;gc.fillStyle=color;gc.beginPath();gc.arc(c+dot3(v,f.right)*r,c-dot3(v,f.forward)*r,size,0,TAU);gc.fill();};
 mark(BASE,'#ffb77a',4);for(const b of beaconPositions())mark(b,'#9bdfc9',2);for(const p of peers)mark(p.frame.up,'#d7a2d9',2.4);mark(frame.up,'#fff2dc',3);
}
function ui(){const c=canonicalChart(frame.up),d=planetDistance(frame.up,BASE),h=height(frame.up),bag=sphereBagCount(player);$('sector').textContent='Грань '+c.face.toUpperCase()+' · высота '+Math.round(h);$('distance').textContent='До станции '+Math.round(d)+' ед.';$('travel').textContent='Пройдено '+Math.round(player.travel)+' / '+Math.round(TAU*radius)+' ед.';$('world-info').textContent='Физический радиус '+radius.toLocaleString('ru-RU')+ ' · '+(gpu&&!gpu.lost?'WebGL':'Canvas')+' · шесть непрерывных участков · локальные ячейки '+mesh.length;$('planet-bag').textContent='Минералы '+bag+' · '+(describeSphereBag(player)||'нет сырья')+' · маяки '+world.beacons.size;$('planet-hint').textContent=notice||(nearOre?'F — '+(MATERIALS[nearOre.resource]?.short??'Минерал')+' · запас '+nearOre.reserve:bag>=2?'B — поставить маяк':'Исследуй поверхность · V — быстрая разведка');$('sphere-connection').textContent=connection+(online&&room?' · '+(peers.length+1)+' игрока':'');}
function tick(now){const dt=Math.min(quick?.12:.05,(now-last)/1000);last=now;yaw+=(targetYaw-yaw)*Math.min(1,dt*9);const x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')),y=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
 if(online){if(room&&now-sendAt>45){sendAt=now;send('move',{x,y,yaw:targetYaw%(2*Math.PI),quick});}const f=player.frame,a=Math.min(1,dt*18);frame=planetDistance(frame.up,f.up)>4000?f:tangentFrame(normalize3(add3(scale3(frame.up,1-a),scale3(f.up,a))),normalize3(add3(scale3(frame.forward,1-a),scale3(f.forward,a))));}
 else{stepSphericalPlayer(world,player,{x,y,yaw:targetYaw,quick},dt*1000);frame=player.frame;}
 drawWorld();if(now-lastUI>180){ui();lastUI=now;}if(now-lastGlobe>600){paintGlobe();lastGlobe=now;}if(now-lastSave>3000){save();lastSave=now;}requestAnimationFrame(tick);
}
async function connect(){
 try{
  const client=new Client(outpostEndpoint(import.meta.env.VITE_OUTPOST_SERVER)),opts={version:SPHERE_PROTOCOL,seed};
  room=params.get('room')?await client.joinById(params.get('room'),opts):await client.create(SPHERE_ROOM_NAME,opts);
  const u=new URL(location.href);u.searchParams.set('room',room.roomId);history.replaceState(null,'',u);$('sphere-online-link').hidden=false;$('sphere-online-link').href=u.href;$('sphere-online-link').textContent='Комната '+room.roomId+' · копировать';$('sphere-online-link').onclick=event=>{if(navigator.clipboard?.writeText){event.preventDefault();navigator.clipboard.writeText(u.href).then(()=>{notice='Ссылка комнаты скопирована';setTimeout(()=>{notice='';},1600);}).catch(()=>{notice='Скопируй адрес из строки браузера';});}};
  player.id=room.sessionId;room.reconnection.minUptime=0;networkConnected=true;connection='Онлайн';
  const receive=state=>{
   if(seed!==state.seed){seed=state.seed;world=createSphericalWorld(seed);lastCell='';}
   const own=state.players.get(room.sessionId);if(!own)return;
   const pstate=v=>({frame:tangentFrame([v.nx,v.ny,v.nz],[v.fx,v.fy,v.fz]),moving:v.moving,quick:v.quick});
   const data=pstate(own);Object.assign(player,data,{travel:own.travel});const bag=state.bags.get(room.sessionId);if(bag)player.bag={hematite:bag.hematite,cuprite:bag.cuprite,crystal:bag.crystal};
   world.reserves=Object.fromEntries(state.reserves);world.beacons=new Map([...state.beacons].map(([id,json])=>[id,JSON.parse(json)]));peers=[...state.players].filter(([id,p])=>id!==room.sessionId&&p.connected).map(([,v])=>pstate(v));
  };
  room.onStateChange(receive);room.onMessage(SPHERE_RESULT,feedback);room.onDrop(()=>{networkConnected=false;connection='Переподключение…';});room.onReconnect(()=>{networkConnected=true;connection='Онлайн';});room.onLeave(()=>{networkConnected=false;connection='Связь потеряна';room=null;peers=[];});room.onError(()=>{connection='Ошибка связи';});if(room.state?.players?.size)receive(room.state);
 }catch(e){connection='Не удалось подключиться';notice=String(e?.message??e);}
}
if(online)connect();else $('sphere-online-link').href='?seed='+seed+'&coop=online';
canvas.focus();requestAnimationFrame(tick);
