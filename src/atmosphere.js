import {starTintHex} from './volume-star-visual.js';
import {graphicsSettings} from './graphics-settings.js';
import {randomSource} from './world.js';
// A single reusable radial texture per color, no per-frame re-painting.
export function lightPool(scene,x,y,w,h,color,alpha=.72,depth=-1.9,profile='legacy'){
  const hex='#'+color.toString(16).padStart(6,'0');
  const key='exostratum-pool-'+hex.slice(1)+(profile==='legacy'?'':'-'+profile);
  if(!scene.textures.exists(key)){
    const tex=scene.textures.createCanvas(key,64,64),ctx=tex.context;
    const radial=ctx.createRadialGradient(32,32,1,32,32,31);
    const stops=profile==='source'?[[0,'e8'],[.16,'bc'],[.36,'62'],[.64,'19'],[1,'00']]
      :profile==='field'?[[0,'ad'],[.12,'91'],[.30,'60'],[.50,'31'],[.74,'0b'],[1,'00']]
      :[[0,'bd'],[.13,'a1'],[.32,'61'],[.58,'29'],[.81,'09'],[1,'00']];
    for(const [offset,a] of stops)radial.addColorStop(offset,hex+a);
    ctx.fillStyle=radial;ctx.fillRect(0,0,64,64);tex.refresh();tex.setFilter(0);
  }
  const view=scene.add.image(x,y,key).setDisplaySize(w,h).setDepth(depth).setAlpha(alpha);
  // Premultiplied over is essential on our transparent sprite canvas.
  // Phaser ADD uses DST_ALPHA and darkens a translucent mist destination,
  // leaving the light's silhouette as a cutout. The bright source texture
  // supplies the soft in-scattering instead of subtracting the backdrop.
  if(profile!=='legacy')view.setBlendMode(0);
  // Every light pool obeys the global light toggle.
  view.lightActive=true;
  const visibility=enabled=>{
    const visible=view.lightActive&&enabled,changed=view.visible!==visible;
    if(changed)view.setVisible(visible);
    if(changed&&visible)view.lightRefresh?.();
  };
  view.setLightActive=active=>{view.lightActive=Boolean(active);visibility(graphicsSettings.enabled('lights'));return view;};
  const stop=graphicsSettings.subscribe(state=>visibility(state.lights));view.once('destroy',stop);
  return view;
}

// Cache three soft, irregular ribbons per environment. No shaders, no
// texture rebuilding, no flat rectangles when a local bank approaches.
export function fogBankTexture(scene,underground,variant){
  const key='exostratum-wisp-v5-'+(underground?'cave':'surface')+'-'+variant;
  if(scene.textures.exists(key))return key;
  const w=192,h=96,texture=scene.textures.createCanvas(key,w,h),ctx=texture.context,pixels=ctx.createImageData(w,h);
  const random=randomSource((underground?122731:482731)+variant*997);
  const fields=[[6,4],[12,7],[25,14]].map(([cols,rows])=>({cols,rows,data:Float32Array.from({length:cols*rows},()=>random())}));
  const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  function sample(field,u,v){
    const x=(field.cols-1)*Math.max(0,Math.min(1,u)),y=(field.rows-1)*Math.max(0,Math.min(1,v));
    const i=Math.min(field.cols-2,Math.floor(x)),j=Math.min(field.rows-2,Math.floor(y)),k=i+j*field.cols,s=smooth(x-i),t=smooth(y-j);
    const d=field.data,c=field.cols;return (d[k]*(1-s)+d[k+1]*s)*(1-t)+(d[k+c]*(1-s)+d[k+c+1]*s)*t;
  }
  const lobes=Array.from({length:7},(_,i)=>({x:-.66+i*.22+(random()-.5)*.31,y:(random()-.5)*.96,rx:.25+random()*.34,ry:.25+random()*.37}));
  const color=underground?[121,142,146]:[141,151,160];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=(x+.5)/w,v=(y+.5)/h,a=u*2-1,b=v*2-1;
    const coarse=sample(fields[0],u,v),detail=sample(fields[1],u,v),fine=sample(fields[2],u,v);
    const warp=b+(coarse-.5)*.40+Math.sin(a*4+variant)*.13;
    let body=0;
    for(const l of lobes){const xx=(a-l.x)/l.rx,yy=(warp-l.y)/l.ry;body=Math.max(body,Math.exp(-xx*xx-yy*yy));}
    const interior=smooth((body-.055)/.72),edge=smooth((.94-Math.abs(a))*4)*smooth((.94-Math.abs(b))*4);
    const density=interior*edge*smooth((coarse*.45+detail*.44+fine*.11-.14)/.68);
    const i=(y*w+x)*4;
    pixels.data[i]=color[0];pixels.data[i+1]=color[1];pixels.data[i+2]=color[2];pixels.data[i+3]=Math.round(density*(underground?99:132));
  }
  ctx.putImageData(pixels,0,0);texture.refresh();texture.setFilter(0);return key;
}

// Render the analytic ellipsoid footprint as two batched triangles. It
// retains vertical and lateral thickness even at grazing camera angles.
export function worldMistView(view){
  const vertices=[[0,1,3],[0,3,2]];
  const screen=(src,camera,quad)=>{
    const m=camera.matrix,x=src.x-camera.scrollX,y=src.y-camera.scrollY;
    return quad?.map(p=>({x:m.getX(x+p.x,y+p.y),y:m.getY(x+p.x,y+p.y),u:p.u,v:p.v,z:p.z}));
  };
  const sheets=src=>[[src.mistQuad,1]];
  view.renderWebGL=(renderer,src,camera)=>{
    if(src.alpha<=0)return;
    const pipe=renderer.pipelines.set(src.pipeline,src);let unit=pipe.setGameObject(src);
    for(const [quad,weight] of sheets(src)){
      const points=screen(src,camera,quad);if(!points)continue;
      const tint=(((Math.min(1,src.alpha*weight*(camera.alpha??1))*255|0)<<24)|(src.volumeStarTint?starTintHex(src.volumeStarTint):0xffffff))>>>0;
      if(pipe.shouldFlush(6)){pipe.flush();unit=pipe.setGameObject(src);}
      for(const face of vertices)for(const i of face){const p=points[i];pipe.batchVert(p.x,p.y,p.u,p.v,unit,src.mistDepthFlag?.(p)??0,tint);}
    }
    camera.addToRenderList?.(src);
  };
  view.renderCanvas=(renderer,src,camera)=>{
    if(src.alpha<=0)return;
    const ctx=renderer.currentContext,source=src.texture.getSourceImage();
    for(const [quad,weight] of sheets(src)){
      const points=screen(src,camera,quad);if(!points)continue;
      const [a,b,c]=points;
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=src.alpha*weight*(camera.alpha??1);
      ctx.transform((b.x-a.x)/source.width,(b.y-a.y)/source.width,(c.x-a.x)/source.height,(c.y-a.y)/source.height,a.x,a.y);
      ctx.drawImage(source,0,0);ctx.restore();
    }
    camera.addToRenderList?.(src);
  };
}
