import test from 'node:test';
import assert from 'node:assert/strict';
import {materialRegion,uploadOpaqueRegion} from './texture-region.js';
test('regional upsample has the same bytes as cropping a full upsample',()=>{
 const bw=17,bh=13,base=new Uint8ClampedArray(bw*bh*4);
 for(let i=0;i<base.length;i+=4){base[i]=(i*17)%255;base[i+1]=(i*13)%255;base[i+2]=(i*7)%255;base[i+3]=255;}
 const full=materialRegion(base,bw,bh,0,0,bw*2,bh*2),part=materialRegion(base,bw,bh,7,5,21,17);
 for(let y=0;y<17;y++){assert.deepEqual(part.slice(y*21*4,(y+1)*21*4),full.slice(((y+5)*bw*2+7)*4,((y+5)*bw*2+28)*4));}
 assert.equal(uploadOpaqueRegion({}, {},{},0,0),'canvas');
});
test('partial upload restores WebGL state and uses the exact opaque regional rectangle',()=>{
 const gl={ACTIVE_TEXTURE:1,TEXTURE_BINDING_2D:2,UNPACK_ALIGNMENT:3,UNPACK_FLIP_Y_WEBGL:4,UNPACK_PREMULTIPLY_ALPHA_WEBGL:5,UNPACK_ROW_LENGTH:6,UNPACK_SKIP_ROWS:7,UNPACK_SKIP_PIXELS:8,TEXTURE_2D:9,RGBA:10,UNSIGNED_BYTE:11};
 const state=new Map([[1,17],[2,'previous'],[3,8],[4,true],[5,true],[6,12],[7,2],[8,3]]),before=[...state.entries()];let actual;
 Object.assign(gl,{isContextLost:()=>false,getParameter:k=>state.get(k),bindTexture:(_,value)=>state.set(2,value),pixelStorei:(k,v)=>state.set(k,v),activeTexture:v=>state.set(1,v),texSubImage2D:(...a)=>{actual=a;assert.equal(state.get(2),'wall-texture');}});
 const data=new Uint8ClampedArray(4*5*4).fill(255),texture={source:[{width:128,height:96,glTexture:{webGLTexture:'wall-texture',flipY:false}}],refresh(){assert.fail('unnecessary full texture upload')}};
 assert.equal(uploadOpaqueRegion({gl},texture,{width:4,height:5,data},12,20),'partial');
 assert.deepEqual(actual.slice(0,8),[9,0,12,20,4,5,10,11]);assert.equal(actual[8].byteLength,data.byteLength);
 assert.deepEqual([...state.entries()],before);
});
