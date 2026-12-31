import {createServer} from 'node:http';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
const root=resolve(process.argv[2]||'dist'),label=process.argv[3]||'current',width=Number(process.env.BENCH_WIDTH)||1739,height=Number(process.env.BENCH_HEIGHT)||1039;
if(!/^[a-zA-Z0-9_-]+$/.test(label))throw Error('Use an alphanumeric label');
const out=resolve('.dot-reports/building-render-bench-'+label);await mkdir(out,{recursive:true});
const chrome=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p&&existsSync(p));if(!chrome)throw Error('Set CHROME_PATH');
const profile=await mkdtemp(join(tmpdir(),'ashfall-render-bench-'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'};
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1'),path=resolve(root,'.'+decodeURIComponent(u.pathname));if(!path.startsWith(root+sep)){res.writeHead(403);res.end();return;}const content=await readFile(path);res.setHeader('content-type',mime[extname(path)]??'application/octet-stream');res.end(content);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(chrome,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--window-size='+width+','+height,'about:blank'],{stdio:'ignore',windowsHide:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<100;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break;}catch{}await wait(250);}
 if(!port)throw Error('Chrome debug port unavailable');const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
 let id=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);console.log('JSERROR',errors.at(-1));}else if(m.method==='Runtime.consoleAPICalled'){const msg=m.params.args.map(a=>a.value??a.description).join(' ');if(msg.startsWith('BUILDING_BENCH')||m.params.type==='error')console.log(msg);}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))reject(Error('CDP timeout '+method));},60000).unref();});
 const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const cases=process.env.BENCH_CASES?JSON.parse(process.env.BENCH_CASES):null;
 await call('Page.navigate',{url:base+'/renderer-bench.html'+(cases?'':'?auto=1&suite='+encodeURIComponent(process.env.BENCH_SUITE||'quick'))});
 if(cases){for(let i=0;i<100&&!await evaluate('typeof window.runAshfallBenchmark==="function"');i++)await wait(150);await evaluate('void window.runAshfallBenchmark('+JSON.stringify(cases)+')');}
 let result;for(let i=0;i<180;i++){if(errors.length)throw Error(errors[0]);const error=await evaluate('window.__ashBenchError??null');if(error)throw Error(error);result=await evaluate('window.__ashBenchResult??null');if(result)break;await wait(1000);}
 if(!result)throw Error('Benchmark timeout');const screenshot=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,'result.png'),Buffer.from(screenshot.data,'base64'));
 const report={browser:await call('Browser.getVersion'),viewport:{width,height},result,errors};await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));if(errors.length||result.some(r=>r.glError||!r.webgl||!r.phases.warm.frame.frames))throw Error('Incomplete benchmark');
 console.log('BUILDING_BENCH_PASS',JSON.stringify({results:result.length,gpu:result[0].gpu,report:join(out,'report.json')}));
}finally{socket?.close();browser.kill();server.close();await wait(300);if(profile.startsWith(join(tmpdir(),'ashfall-render-bench-')))await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});}
