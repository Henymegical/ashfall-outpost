import {resolve} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import express from 'express';
import {Server,ServerError} from '@colyseus/core';
import {Encoder} from '@colyseus/schema';
import {WebSocketTransport} from '@colyseus/ws-transport';
import {OutpostRoom} from './outpost-room.js';
import {ROOM_NAME,PROTOCOL_VERSION} from '../shared/protocol/index.js';
import {createPreviewAuth,localReturnPath,loginPage,previewReconnectPage} from './hosted-auth.js';

const limitAttempts=({windowMs=5*60*1000,max=8,clock=()=>Date.now()}={})=>{
 let attempts=new Map();return ip=>{const time=clock();if(attempts.size>5000)attempts=new Map([...attempts].filter(([,v])=>v.expires>time));if(attempts.size>6000)return false;let e=attempts.get(ip);if(!e||e.expires<=time){e={count:0,expires:time+windowMs};attempts.set(ip,e);}return ++e.count<=max;};
};
const releaseVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
export function createHostedPreview({accessKey,secret,secure=true,dist=resolve('dist'),maxRooms=1,gracefullyShutdown=true,buildCommit=process.env.RENDER_GIT_COMMIT}={}){
 const deployedCommit=/^[a-f0-9]{40}$/.test(buildCommit??'')?buildCommit:null;
 if(!existsSync(resolve(dist,'index.html')))throw Error('Hosted build missing: npm run build:hosted');
 const auth=createPreviewAuth({accessKey,secret,secure}),rate=limitAttempts(),globalRate=limitAttempts({max:100});let activeRooms=0;const hostedRooms=new Set();
 const hostAllowed=(req)=>auth.sameOrigin(req.headers.origin,req.headers.host);
 const validCookie=req=>auth.authenticated(req.headers.cookie);
 Encoder.BUFFER_SIZE=Math.max(Encoder.BUFFER_SIZE,256*1024);
 const transport=new WebSocketTransport({maxPayload:4096,verifyClient:info=>validCookie(info.req)&&hostAllowed(info.req)});
 class HostedRoom extends OutpostRoom {
  static onAuth(_token,options,context){
   if(!auth.authenticated(context?.headers?.get('cookie'))||!auth.sameOrigin(context?.headers?.get('origin'),context?.headers?.get('host')))throw new ServerError(401,'Private preview: sign in first');
   if(options?.world!=='volume'||options?.version!==PROTOCOL_VERSION)throw new ServerError(4000,'Incompatible preview client');
   return true;
  }
  onCreate(options){
   if(activeRooms>=maxRooms)throw new ServerError(429,'Тестовая комната занята. Используйте приглашение владельца.');
   if(options.world!=='volume')throw new ServerError(4000,'Only the spherical game is hosted');
   super.onCreate(options);activeRooms++;hostedRooms.add(this);this.hostedCounted=true;
  }
  onDispose(){hostedRooms.delete(this);if(this.hostedCounted)activeRooms=Math.max(0,activeRooms-1);}
 }
 const server=new Server({transport,gracefullyShutdown,greet:false,express(app){
  app.disable('x-powered-by');
  // Only immutable release identifiers are public; room and player state
  // stay behind the existing cookie-protected preview-status endpoint.
  app.get('/healthz',(_req,res)=>{res.set('X-Exostratum-Version',releaseVersion);if(deployedCommit)res.set('X-Exostratum-Commit',deployedCommit.slice(0,7));return res.status(200).type('text').send('ok');});
  // Body fallback for proxies that omit custom health-response headers.
  app.get('/release-info',(_req,res)=>res.json({version:releaseVersion,...(deployedCommit?{commit:deployedCommit.slice(0,7)}:{})}));
  // Authenticated, minimal health of the preview room. The owner can check
  // whether a manual deploy would interrupt a session without entering it.
  // No room IDs, player IDs, game state or credentials are returned.
  app.get('/preview-status',(_req,res)=>res.json({rooms:hostedRooms.size,connected:[...hostedRooms].reduce((n,r)=>n+r.clients.length,0),protocol:PROTOCOL_VERSION,...(deployedCommit?{commit:deployedCommit}:{})}));
  app.get('/login',(req,res)=>res.status(200).type('html').send(loginPage(String(req.query.next??'/'))));
  app.get('/reconnect-auth',(_req,res)=>res.status(200).type('html').send(previewReconnectPage()));
  app.post('/login',express.urlencoded({extended:false,limit:'2kb'}),(req,res)=>{
   const next=localReturnPath(req.body?.next);const ip=req.socket.remoteAddress??'unknown';
   if(!rate(ip)||!globalRate('global'))return res.status(429).type('html').send(loginPage(next,'Слишком много попыток. Подожди пять минут.'));
   if(!hostAllowed(req)||!auth.verifyKey(req.body?.key))return res.status(401).type('html').send(loginPage(next,'Ключ не принят.'));
   res.setHeader('Set-Cookie',auth.cookie());return res.redirect(303,next);
  });
  // Render's Docker build need not receive .git or runtime env variables.
  // Bind the served HTML to this exact deployment at request time, rather
  // than ask a newer server for a hash after an older script has loaded.
  if(deployedCommit){const page=readFileSync(resolve(dist,'index.html'),'utf8').replace(/<\/head>/i,'<meta name="exostratum-build-commit" content="'+deployedCommit+'"></head>');app.get(['/','/index.html'],(_req,res)=>res.status(200).type('html').send(page));}
  app.use(express.static(dist,{index:'index.html',dotfiles:'deny',fallthrough:true}));
  app.use((_req,res)=>res.status(404).type('text').send('Not found'));
 }});
 server.define(ROOM_NAME,HostedRoom);
 // Colyseus sends its matchmaking routes directly to its router before
 // Express; wrap the complete HTTP dispatcher so neither matchmaking nor
 // static game files bypass the same cookie. The listening callback runs
 // synchronously before the event loop can serve a network request.
 const protect=()=>{
  const http=transport.server,delegates=http.listeners('request');http.removeAllListeners('request');
  http.on('request',(req,res)=>{
   const path=(req.url??'/').split('?')[0];res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
   if(!validCookie(req)&&path!=='/healthz'&&path!=='/release-info'&&path!=='/login'){
    if(req.method==='GET'&&!path.startsWith('/matchmake/')){res.writeHead(401,{'Content-Type':'text/html; charset=utf-8'});res.end(loginPage(localReturnPath(req.url)));return;}
    res.writeHead(401,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Private preview: sign in first'}));return;
   }
   if(path.startsWith('/matchmake/')&&(!validCookie(req)||!hostAllowed(req))){res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Origin rejected'}));return;}
   // Browser matchmaking uses POST; no cross-origin preflight is required.
   for(const listener of delegates)listener.call(http,req,res);
  });
 };
 return {server,transport,listen:(port,host)=>{if(!secure&&host!=='127.0.0.1')throw Error('Insecure preview tests must bind loopback only');return server.listen(port,host,undefined,protect);}};
}
if(import.meta.url===pathToFileURL(resolve(process.argv[1]??'')).href){
 const local=process.argv.includes('--local-test'),host=local?'127.0.0.1':'0.0.0.0',port=Number(process.env.PORT??8080);
 const preview=createHostedPreview({accessKey:process.env.OUTPOST_ACCESS_KEY,secret:process.env.OUTPOST_COOKIE_SECRET,secure:!local,dist:resolve(process.env.OUTPOST_DIST??'dist')});
 await preview.listen(port,host);console.log('Exostratum protected preview listens on '+host+':'+port);
}
