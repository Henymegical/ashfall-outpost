// Browser-level CDP information from the *isolated test browser we spawned*.
// Never inspects any of the user's normal browser tabs or desktop.
export async function volumeBrowserGpu(port){
 const version=await(await fetch('http://127.0.0.1:'+port+'/json/version')).json(),s=new WebSocket(version.webSocketDebuggerUrl);
 try{
  await new Promise((ok,fail)=>{s.addEventListener('open',ok,{once:true});s.addEventListener('error',fail,{once:true});});
  const result=await new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('GPU info timeout')),10000);s.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id!==1)return;clearTimeout(timer);m.error?fail(Error(m.error.message)):ok(m.result);});s.send(JSON.stringify({id:1,method:'SystemInfo.getInfo'}));});
  const gpu=result.gpu,info={devices:gpu.devices,renderer:gpu.auxAttributes?.glRenderer,vendor:gpu.auxAttributes?.glVendor,webgl:gpu.featureStatus?.webgl,webgl2:gpu.featureStatus?.webgl2};console.log('VOLUME_BROWSER_GPU',JSON.stringify(info));return info;
 }finally{s.close();}
}
