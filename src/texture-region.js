// CPU bilinear upsample of the same low-resolution material grid. Avoid a
// GPU-backed canvas draw/readback of the entire cave just to update one area.
export function materialRegion(base,bw,bh,left,top,width,height,ratio=2,out=new Uint8ClampedArray(width*height*4)){
 const a=new Int32Array(width),b=new Int32Array(width),f=new Float32Array(width);
 const clamp=(n,m)=>Math.max(0,Math.min(m-1,n));
 for(let x=0;x<width;x++){const q=(left+x+.5)/ratio-.5,t=Math.floor(q);a[x]=clamp(t,bw)*4;b[x]=clamp(t+1,bw)*4;f[x]=q-t;}
 for(let y=0;y<height;y++){
  const q=(top+y+.5)/ratio-.5,t=Math.floor(q),v=q-t,r0=clamp(t,bh)*bw*4,r1=clamp(t+1,bh)*bw*4;
  for(let x=0;x<width;x++){
   const k=(y*width+x)*4,u=f[x],l=a[x],r=b[x];
   for(let c=0;c<3;c++){const p=base[r0+l+c]*(1-u)+base[r0+r+c]*u,z=base[r1+l+c]*(1-u)+base[r1+r+c]*u;out[k+c]=p*(1-v)+z*v;}
   out[k+3]=255;
  }
 }
 return out;
}

// Update only changed opaque texels in the existing Phaser canvas texture.
// The CPU backing canvas is updated first; Canvas2D and context restoration
// therefore use the same material. Preserve all WebGL state and never retain
// the underlying raw texture beyond the call.
export function uploadOpaqueRegion(renderer,texture,image,left,top){
 const gl=renderer?.gl,source=texture?.source?.[0],wrapper=source?.glTexture;
 if(!gl)return 'canvas';
 if(gl.isContextLost())return 'context-lost';
 if(!wrapper?.webGLTexture||wrapper.flipY||!Number.isInteger(left)||!Number.isInteger(top)||left<0||top<0||left+image.width>source.width||top+image.height>source.height){
  texture.refresh();return 'full';
 }
 const active=gl.getParameter(gl.ACTIVE_TEXTURE),binding=gl.getParameter(gl.TEXTURE_BINDING_2D);
 const alignment=gl.getParameter(gl.UNPACK_ALIGNMENT),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),pma=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
 const extra=['UNPACK_ROW_LENGTH','UNPACK_SKIP_ROWS','UNPACK_SKIP_PIXELS'].filter(key=>typeof gl[key]==='number').map(key=>[gl[key],gl.getParameter(gl[key])]);
 let uploaded=false;
 try{
  gl.bindTexture(gl.TEXTURE_2D,wrapper.webGLTexture);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  for(const [key] of extra)gl.pixelStorei(key,0);
  const bytes=new Uint8Array(image.data.buffer,image.data.byteOffset,image.data.byteLength);
  gl.texSubImage2D(gl.TEXTURE_2D,0,left,top,image.width,image.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);uploaded=true;
 }catch{ /* conservative full-upload fallback after restoring bindings */ }finally{
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,alignment);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,pma);
  for(const [key,value] of extra)gl.pixelStorei(key,value);
  gl.activeTexture(active);gl.bindTexture(gl.TEXTURE_2D,binding);
 }
 if(!uploaded){texture.refresh();return 'full';}
 return 'partial';
}
