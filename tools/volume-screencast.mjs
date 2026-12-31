import {mkdir,writeFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {spawn} from 'node:child_process';

// Opt-in recording of real CDP browser frames. No fabricated interpolation,
// no audio, no recording of the user's desktop. Keep Discord file size low.
export async function beginVolumeScreencast(socket,call,out,label,{seconds=18}={}){
 const folder=join(out,label+'-frames');await mkdir(folder,{recursive:true});
 const frames=[],pending=[];let recording=true;const start=performance.now();
 const onMessage=event=>{
  const m=JSON.parse(event.data);if(m.method!=='Page.screencastFrame')return;
  const {sessionId,data,metadata}=m.params;
  call('Page.screencastFrameAck',{sessionId}).catch(()=>{});
  if(!recording||performance.now()-start>seconds*1000||frames.length>=360)return;
  const name=String(frames.length).padStart(4,'0')+'.jpg';
  frames.push({name,time:metadata.timestamp??Date.now()/1000});
  pending.push(writeFile(join(folder,name),Buffer.from(data,'base64')));
 };
 socket.addEventListener('message',onMessage);
 await call('Page.startScreencast',{format:'jpeg',quality:76,maxWidth:960,maxHeight:600,everyNthFrame:2});
 return async()=>{
  recording=false;await call('Page.stopScreencast').catch(()=>{});socket.removeEventListener('message',onMessage);await Promise.all(pending);
  if(frames.length<2){console.warn('VIDEO_TOO_FEW_FRAMES',frames.length);return null;}
  const manifest=frames.map((f,i)=>"file '"+f.name+"'\nduration "+Math.max(.042,Math.min(1,(frames[i+1]?.time??f.time+.1)-f.time)).toFixed(3)).join('\n')+"\nfile '"+frames.at(-1).name+"'\n";
  await writeFile(join(folder,'frames.txt'),manifest);
  if(process.env.VOLUME_CAPTURE_ONLY==='1'){console.log('VOLUME_CAPTURE_ONLY',JSON.stringify({frames:frames.length,folder}));return folder;}
  const target=join(out,label+'.mp4');
  await new Promise((ok,fail)=>{const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i','frames.txt','-vf','fps=24,scale=trunc(iw/2)*2:trunc(ih/2)*2','-an','-c:v','libx264','-preset','fast','-crf','25','-maxrate','1600k','-bufsize','3200k','-pix_fmt','yuv420p','-movflags','+faststart',target],{cwd:folder,stdio:'inherit'});ff.on('error',fail);ff.on('close',code=>code===0?ok():fail(Error('ffmpeg '+code)));});
  const size=(await stat(target)).size;if(size>20_000_000)throw Error('Recording exceeds 20 MB');
  console.log('VOLUME_VIDEO_PASS',JSON.stringify({frames:frames.length,bytes:size,target}));return target;
 };
}
