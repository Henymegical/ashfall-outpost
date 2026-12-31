import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'dist'),out=resolve('.dot-reports/spherical-route-'+(process.argv[3]||'current'));
const chrome=process.env.CHROME_PATH;if(!chrome)throw Error('Set CHROME_PATH');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-sphere-browser-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const server=createServer(async(req,res)=>{try{const f=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<80;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 assert.ok(port);const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
 const shot=async label=>{const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,label+'.png'),Buffer.from(r.data,'base64'));};
 const read=()=>evaluate("(()=>{const t=id=>document.getElementById(id)?.textContent||'',n=s=>Number(s.match(/\\d+/)?.[0]);return {face:t('sector').split(' ')[1],distance:n(t('distance')),travel:n(t('travel')),cells:n(t('world-info').split('ячейки ')[1]||''),bag:n(t('planet-bag'))}})()");
 const press=async(code,down=true)=>call('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code:'Key'+code,key:code.toLowerCase(),windowsVirtualKeyCode:code.charCodeAt(0)});
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:base+'/sphere.html?seed=10000'+(process.env.SPHERE_CANVAS?'&renderer=canvas':'')});
 let start;for(let i=0;i<200;i++){start=await read().catch(()=>null);if(start?.face)break;await wait(100);}
 assert.equal(start.face,'PX');assert.equal(start.distance,0);await shot('01-base');
 for(let k=1;k<=2;k++){await press('F');await press('F',false);for(let i=0;i<80;i++){if((await read()).bag===k)break;await wait(100);}assert.equal((await read()).bag,k,'real finite mining');}
 if(process.env.SPHERE_CANVAS){
  assert.ok(await evaluate("document.querySelector('#world-info').textContent.includes('Canvas')"));await press('W');for(let i=0;i<400;i++){await wait(100);if((await read()).distance>120)break;}await press('W',false);await wait(400);const end=await read();assert.ok(end.distance>100);assert.equal(end.bag,2);await shot('02-canvas-walk');await wait(3300);await call('Page.reload');let restored;for(let i=0;i<200;i++){restored=await read().catch(()=>null);if(restored?.face)break;await wait(100);}assert.equal(restored.bag,2);assert.ok(Math.abs(restored.distance-end.distance)<100);assert.deepEqual(errors,[]);await shot('03-canvas-reload');console.log('SPHERE_CANVAS_PASS',JSON.stringify({start,end,restored,errors}));
 }else{
 await press('V');await press('V',false);await press('W');const faces=new Set([start.face]),samples=[start],goal=2*Math.PI*32768;let last=start,completed=false;
 for(let i=0;i<2400;i++){
   await wait(180);const s=await read();if(s.travel===last.travel)continue;
   assert.ok(s.travel>=last.travel,'continuous distance');assert.ok(s.cells<=4200,'bounded local cells');
   if(!faces.has(s.face)){faces.add(s.face);await shot('face-'+s.face);console.log('crossed',s);samples.push(s);}
   last=s;if(s.travel>=goal-120){completed=true;break;}
 }
 await press('W',false);await wait(350);const circumnavigation=await read();assert.ok(completed,'circumnavigation completed');assert.ok(faces.size>=4,'physical chart traversal');assert.ok(circumnavigation.distance<2500,'returned near original station');assert.ok(circumnavigation.travel>=goal-400);
 await press('V');await press('V',false);const direction=circumnavigation.travel>=goal?'S':'W';
 if(circumnavigation.distance>90){await press(direction);for(let i=0;i<1000;i++){await wait(100);const now=await read();if(now.distance<90)break;}await press(direction,false);await wait(200);}
 const end=await read();await shot('02-return');assert.ok(end.distance<180,'walked back to the same station without teleport');assert.equal(end.bag,2);
 for(let i=0;i<4;i++){await press('E');await press('E',false);await wait(300);}const turned=await read();assert.equal(turned.distance,end.distance);await shot('02-orbit');
 await wait(3300);await call('Page.reload');let restored;for(let i=0;i<200;i++){restored=await read().catch(()=>null);if(restored?.face)break;await wait(100);}
 assert.equal(restored.face,end.face);assert.ok(Math.abs(restored.travel-end.travel)<250);assert.ok(Math.abs(restored.distance-end.distance)<250);assert.equal(restored.bag,2);await shot('03-reloaded');
 assert.deepEqual(errors,[]);const result={start,circumnavigation,end,restored,faces:[...faces],samples,errors};await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));console.log('SPHERE_ROUTE_PASS',JSON.stringify(result));
 }
}finally{socket?.close();browser.kill();server.close();await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
