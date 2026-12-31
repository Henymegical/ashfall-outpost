import {createServer} from 'node:http';
import {createServer as createGameServer} from '../server/server.js';
import {Client} from '@colyseus/sdk';
import {SPHERE_ROOM_NAME,SPHERE_PROTOCOL} from '../shared/protocol/spherical.js';
import {canonicalChart,planetDistance} from '../shared/simulation/planet-sphere.js';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]||'dist'),out=resolve('.dot-reports/spherical-online-'+(process.argv[3]||'current'));
const chrome=process.env.CHROME_PATH;if(!chrome)throw Error('Set CHROME_PATH');
await mkdir(out,{recursive:true});const profile=await mkdtemp(join(tmpdir(),'ashfall-sphere-browser-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const {server:gameServer,transport}=createGameServer({gracefullyShutdown:false});await gameServer.listen(0,'127.0.0.1');const gamePort=transport.server.address().port;
const server=createServer(async(req,res)=>{try{const f=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!f.startsWith(root+sep)){res.writeHead(403);res.end();return;}res.setHeader('content-type',mime[extname(f)]||'application/octet-stream');let data=await readFile(f);if(extname(f)==='.js')data=Buffer.from(data.toString('utf8').replaceAll(':2567',':'+gamePort));res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size=1280,800','about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket,peer;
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
 await call('Page.navigate',{url:base+'/sphere.html?seed=10000&coop=online'});
 async function until(fn,label,count=400){for(let i=0;i<count;i++){const v=await fn();if(v)return v;await wait(100);}throw Error('Timed out: '+label);}
 const roomId=await until(()=>evaluate("new URLSearchParams(location.search).get('room')"),'room allocated');
 await until(()=>evaluate("document.querySelector('#sphere-connection')?.textContent.includes('Онлайн')"),'actual browser connected');
 peer=await new Client('http://127.0.0.1:'+gamePort).joinById(roomId,{version:SPHERE_PROTOCOL,seed:10000});
 await until(()=>peer.state?.players?.size===2,'second real SDK client');const browserId=[...peer.state.players.keys()].find(id=>id!==peer.sessionId);
 const readPeer=()=>{const p=peer.state.players.get(browserId);return [p.nx,p.ny,p.nz];};
 const start=await read();assert.equal(start.face,'PX');await shot('01-online');
 await until(()=>evaluate("document.querySelector('#planet-hint')?.textContent.startsWith('F —')"),'real nearby deposit');
 for(let i=1;i<=2;i++){await press('F');await press('F',false);await until(async()=>{const p=await read();return p.bag===i;},'actual mining '+i);}
 assert.equal([...peer.state.reserves.values()].length,1);assert.deepEqual([...peer.state.bags.keys()],[peer.sessionId]);
 await press('W');await until(async()=>{const p=await read();return p.distance>160;},'ordinary geodesic walk away');await press('W',false);await wait(300);
 await press('B');await press('B',false);const marker=await until(()=>peer.state.beacons.size===1&&[...peer.state.beacons.keys()][0],'actual marker replicated');
 await until(async()=>{const s=await read();return s.bag===0;},'paid marker');await shot('02-marker');
 const before=readPeer();await press('V');await press('V',false);await press('W');
 await until(()=>canonicalChart(readPeer()).face!=='px','real geodesic crossing in second SDK snapshot',1000);
 await press('W',false);await wait(600);const end=await read();assert.notEqual(end.face,'PX');assert.ok(planetDistance(before,readPeer())>10000);await shot('03-seam');
 assert.deepEqual(errors,[]);const result={start,end,marker,roomId,otherPrivateBag:[...peer.state.bags.keys()],errors};await writeFile(join(out,'report.json'),JSON.stringify(result,null,2));console.log('SPHERE_ONLINE_PASS',JSON.stringify(result));

}finally{await peer?.leave().catch(()=>{});socket?.close();browser.kill();server.close();await gameServer.gracefullyShutdown(false);await wait(200);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
