#!/usr/bin/env python3
"""Optional surfaceless Mesa ES2 shader compiler/pixel regression, not browser FPS."""
import os,sys,json,base64,ctypes as C,hashlib,time,statistics,struct,zlib
os.environ.setdefault('EGL_PLATFORM','surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE','1')
os.environ.setdefault('MESA_SHADER_CACHE_DISABLE','true')
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2')
I=C.c_int;U=C.c_uint;F=C.c_float;P=C.c_void_p;S=C.c_char_p
def bind(lib,name,result,*args):
 fn=getattr(lib,name);fn.restype=result;fn.argtypes=args;return fn
getdisplay=bind(E,'eglGetDisplay',P,P);initialize=bind(E,'eglInitialize',U,P,C.POINTER(I),C.POINTER(I))
choose=bind(E,'eglChooseConfig',U,P,C.POINTER(I),C.POINTER(P),I,C.POINTER(I));bindapi=bind(E,'eglBindAPI',U,U)
pbuffer=bind(E,'eglCreatePbufferSurface',P,P,P,C.POINTER(I));context=bind(E,'eglCreateContext',P,P,P,P,C.POINTER(I))
makecurrent=bind(E,'eglMakeCurrent',U,P,P,P,P);terminate=bind(E,'eglTerminate',U,P)
destroycontext=bind(E,'eglDestroyContext',U,P,P);destroysurface=bind(E,'eglDestroySurface',U,P,P)
createshader=bind(G,'glCreateShader',U,U);source=bind(G,'glShaderSource',None,U,I,C.POINTER(S),C.POINTER(I))
compile_shader=bind(G,'glCompileShader',None,U);shaderiv=bind(G,'glGetShaderiv',None,U,U,C.POINTER(I))
shaderlog=bind(G,'glGetShaderInfoLog',None,U,I,C.POINTER(I),P);delete_shader=bind(G,'glDeleteShader',None,U)
createprog=bind(G,'glCreateProgram',U);attach=bind(G,'glAttachShader',None,U,U);link=bind(G,'glLinkProgram',None,U)
progiv=bind(G,'glGetProgramiv',None,U,U,C.POINTER(I));proglog=bind(G,'glGetProgramInfoLog',None,U,I,C.POINTER(I),P);use=bind(G,'glUseProgram',None,U);deleteprog=bind(G,'glDeleteProgram',None,U)
attrib=bind(G,'glGetAttribLocation',I,U,S);uniform=bind(G,'glGetUniformLocation',I,U,S)
uf=bind(G,'glUniform1f',None,I,F);ui=bind(G,'glUniform1i',None,I,I)
uv={n:bind(G,'glUniform%dfv'%n,None,I,I,C.POINTER(F)) for n in [1,2,3,4]}
gen=bind(G,'glGenBuffers',None,I,C.POINTER(U));bb=bind(G,'glBindBuffer',None,U,U);bd=bind(G,'glBufferData',None,U,C.c_ssize_t,P,U)
enableattr=bind(G,'glEnableVertexAttribArray',None,U);disableattr=bind(G,'glDisableVertexAttribArray',None,U);pointer=bind(G,'glVertexAttribPointer',None,U,I,U,C.c_ubyte,I,P)
deletebuffers=bind(G,'glDeleteBuffers',None,I,C.POINTER(U));gentex=bind(G,'glGenTextures',None,I,C.POINTER(U));activetex=bind(G,'glActiveTexture',None,U);bt=bind(G,'glBindTexture',None,U,U)
teximage=bind(G,'glTexImage2D',None,U,I,I,I,I,I,U,U,P);texparam=bind(G,'glTexParameteri',None,U,U,I);deletetex=bind(G,'glDeleteTextures',None,I,C.POINTER(U))
viewport=bind(G,'glViewport',None,I,I,I,I);clearcolor=bind(G,'glClearColor',None,F,F,F,F);cleardepth=bind(G,'glClearDepthf',None,F);clear=bind(G,'glClear',None,U);depthmask=bind(G,'glDepthMask',None,C.c_ubyte);blendfunc=bind(G,'glBlendFunc',None,U,U)
enable=bind(G,'glEnable',None,U);disable=bind(G,'glDisable',None,U);depthfunc=bind(G,'glDepthFunc',None,U);depthrange=bind(G,'glDepthRangef',None,F,F);cullface=bind(G,'glCullFace',None,U)
draw=bind(G,'glDrawArrays',None,U,I,I);finish=bind(G,'glFinish',None);readpix=bind(G,'glReadPixels',None,I,I,I,I,U,U,P)
error=bind(G,'glGetError',U);getstring=bind(G,'glGetString',S,U)
def arr(vals):return (I*len(vals))(*vals)
def check(label):
 e=error()
 if e:raise RuntimeError('%s GL error 0x%x'%(label,e))
def shader(stage,text):
 sh=createshader(stage);b=text.encode();sp=(S*1)(b);ln=(I*1)(len(b));source(sh,1,sp,ln);compile_shader(sh);ok=I();shaderiv(sh,0x8B81,C.byref(ok))
 if not ok.value:
  l=I();shaderiv(sh,0x8B84,C.byref(l));buf=C.create_string_buffer(max(1,l.value));shaderlog(sh,len(buf),None,buf);raise RuntimeError(buf.value.decode(errors='replace'))
 return sh
def program(name,src):
 p=createprog();v=shader(0x8B31,src['vertex']);f=shader(0x8B30,src['fragment']);attach(p,v);attach(p,f);link(p);delete_shader(v);delete_shader(f);ok=I();progiv(p,0x8B82,C.byref(ok))
 if not ok.value:
  l=I();progiv(p,0x8B84,C.byref(l));buf=C.create_string_buffer(max(1,l.value));proglog(p,len(buf),None,buf);raise RuntimeError(name+': '+buf.value.decode(errors='replace'))
 return p
def upload_mesh(m,name):
 result={'count':m['count'],'attributes':[]}
 attributes=m.get('attributes')
 entries=[(item['data'],item['name'],item['size'],item.get('type',0x1406),item.get('normalized',0)) for item in attributes] if attributes else [(m[k],attr,dim,typ,norm) for k,attr,dim,typ,norm in ([('positions','a',2,0x1406,0)] if name=='sky' else [('positions','aPosition',3,0x1406,0),('normals','aNormal',3,0x1406,0),('colors','aColor',3,0x1401,1)])]
 for encoded,attr,dim,typ,norm in entries:
  dat=base64.b64decode(encoded);buf=U();gen(1,C.byref(buf));bb(0x8892,buf);bd(0x8892,len(dat),C.cast(C.create_string_buffer(dat),P),0x88E4);result['attributes'].append((attr,dim,typ,norm,buf))
 return result
def load_texture(t):
 h=U();gentex(1,C.byref(h));activetex(0x84C0+t['unit']);target=0x8513 if t.get('cube') else 0x0DE1;bt(target,h);data=base64.b64decode(t['data']);buf=C.create_string_buffer(data);ptr=C.cast(buf,P)
 for face in range(6) if t.get('cube') else [None]:teximage(0x8515+face if face is not None else target,0,0x1908,t['w'],t['h'],0,0x1908,0x1401,ptr)
 filtering=0x2601 if t['filter']=='linear' else 0x2600;wrap=0x2901 if t['wrap']=='repeat' else 0x812F
 for key,val in [(0x2801,filtering),(0x2800,filtering),(0x2802,wrap),(0x2803,wrap)]:texparam(target,key,val)
 return h
def set_uniforms(p,values):
 for key,(typ,value) in values.items():
  loc=uniform(p,key.encode())
  if loc<0:continue
  if typ=='1f':uf(loc,value)
  elif typ=='1i':ui(loc,value)
  else:
   n=int(typ[0]);uv[n](loc,len(value)//n,(F*len(value))(*value))
def render(p,case,geometries,w,h,readback=True,programs=None):
 viewport(0,0,w,h);depthrange(0,1);depthmask(1);clearcolor(*case.get('clearColor',[13/255,17/255,23/255,1]));cleardepth(1);clear(0x4000|0x100);disable(0x0BE2);disable(0x0B44);disable(0x0C11)
 if case['program']=='sky':disable(0x0B71)
 else:enable(0x0B71);depthfunc(0x0203)
 use(p);set_uniforms(p,case['uniforms']);active=p
 for group in case.get('draws',[{'geometry':case.get('geometry'),'uniforms':{},'cull':False}]):
  gp=programs[group['program']] if programs and 'program' in group else p
  if gp!=active:use(gp);set_uniforms(gp,case['uniforms']);active=gp
  depthmask(1 if group.get('depthWrite',True) else 0)
  if group.get('blend'):enable(0x0BE2);blendfunc(0x0302,0x0303)
  else:disable(0x0BE2)
  set_uniforms(gp,group.get('uniforms',{}));depthrange(*group.get('depthRange',[0,1]))
  if group.get('cull'):enable(0x0B44);cullface(0x0405)
  else:disable(0x0B44)
  for m in geometries[group['geometry']]:
   indices=[]
   for key,dim,typ,norm,buf in m['attributes']:
    index=attrib(gp,key.encode())
    if index<0:continue
    bb(0x8892,buf);enableattr(index);pointer(index,dim,typ,norm,0,None);indices.append(index)
   draw(0x0004,0,m['count'])
   for index in indices:disableattr(index)
 depthrange(0,1);depthmask(1);finish()
 if not readback:return None
 pix=(C.c_ubyte*(w*h*4))();depth=(C.c_ushort*(w*h))();readpix(0,0,w,h,0x1908,0x1401,pix);readpix(0,0,w,h,0x1902,0x1403,depth);check(case['name']);return bytes(pix),bytes(depth)
def main():
 if len(sys.argv)<2:raise SystemExit('usage: volume-gles-audit.py fixture.json [reference-programs.json]')
 fixture=json.load(open(sys.argv[1]));reference=json.load(open(sys.argv[2])) if len(sys.argv)>2 else None;w,h=fixture['width'],fixture['height']
 if reference and 'opaqueDepth' in fixture['programs']:reference.setdefault('opaqueDepth',reference['depth'])
 if reference and 'starShadow' in fixture['programs']:reference.setdefault('starShadow',fixture['programs']['starShadow'])
 d=getdisplay(None);ma=I();mi=I();assert d and initialize(d,C.byref(ma),C.byref(mi));assert bindapi(0x30A0)
 config=P();n=I();assert choose(d,arr([0x3033,1,0x3040,4,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,16,0x3038]),C.byref(config),1,C.byref(n)) and n.value
 shadow_size=512 if fixture.get('shadowMaps') else 0
 surf=pbuffer(d,config,arr([0x3057,max(w,shadow_size),0x3056,max(h,shadow_size),0x3038]));ctx=context(d,config,None,arr([0x3098,2,0x3038]));assert surf and ctx and makecurrent(d,surf,surf,ctx)
 print('GLES_RENDERER',getstring(0x1F01).decode(),getstring(0x1F02).decode())
 current={k:program(k,v) for k,v in fixture['programs'].items()};prior={k:program(k+' reference',v) for k,v in reference.items()} if reference else None
 textures=[load_texture(t) for t in fixture['textures']];geometries={k:[upload_mesh(m,k) for m in values] for k,values in fixture['geometry'].items()};check('setup')
 clear_pixel=bytes([13,17,23,255]);results=[];depths={};colors={};dump=os.environ.get('VOLUME_GLES_DUMP_DIR')
 base_shadow=next((tex for spec,tex in zip(fixture['textures'],textures) if spec['unit']==4),None);shadow_textures={};shadow_maps={}
 for case in fixture.get('shadowMaps',[]):
  pixels,depth=render(current['starShadow'],case,geometries,512,512,programs=current)
  terrain=sum(pixels[i+2]==0 and pixels[i:i+2]!=b'\xff\xff' for i in range(0,len(pixels),4));objects=sum(pixels[i+2]>127 for i in range(0,len(pixels),4));assert terrain>0 and objects>0,'empty actual shadow map '+case['name']
  tex=load_texture({'unit':4,'w':512,'h':512,'data':base64.b64encode(pixels).decode(),'filter':'nearest','wrap':'clamp'});textures.append(tex);shadow_textures[case['name']]=tex;shadow_maps[case['name']]={'terrainPixels':terrain,'objectPixels':objects}
 def bind_case_shadow(case):
  if base_shadow is not None:activetex(0x84C0+4);bt(0x0DE1,shadow_textures.get(case.get('shadowMap'),base_shadow));
 if dump:os.makedirs(dump,exist_ok=True)
 for case in fixture['cases']:
  bind_case_shadow(case)
  pixels,depth=render(current[case['program']],case,geometries,w,h,programs=current);depths[case['name']]=depth;colors[case['name']]=pixels;covered=sum(pixels[i:i+4]!=clear_pixel for i in range(0,len(pixels),4))
  assert covered>=case.get('minCovered',1) or case.get('allowEmpty'),'insufficient coverage '+case['name'];changed=0
  if dump:
   def chunk(tag,data):return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
   raw=b''.join(b'\0'+pixels[y*w*4:(y+1)*w*4] for y in range(h-1,-1,-1))
   with open(os.path.join(dump,case['name']+'.png'),'wb') as out:out.write(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))
  if prior:
   old,old_depth=render(prior[case['program']],case,geometries,w,h,programs=prior);changed=sum(old[i:i+4]!=pixels[i:i+4] for i in range(0,len(pixels),4))
   changed_depth=sum(old_depth[i:i+2]!=depth[i:i+2] for i in range(0,len(depth),2))
   if (changed or changed_depth) and not case.get('allowChanged'):raise AssertionError(case['name']+' changed '+str(changed)+' color / '+str(changed_depth)+' depth pixels')
  results.append({'case':case['name'],'covered':covered,'changed':changed,'sha256':hashlib.sha256(pixels).hexdigest()[:16],'depthSha256':hashlib.sha256(depth).hexdigest()[:16]})
 repeat=int(os.environ.get('VOLUME_GLES_REPEAT','0'));timings={}
 if prior and repeat>0:
  for case in fixture['cases']:
   if case['name'] not in ['surface-grazing','surface-overhead','physical-cave','coarse-surface','sky-deep','sky-local','sky-day','surface-grazing-depth','surface-overhead-depth','physical-cave-depth','stream-0-full-depth','real-shadow-day-grazing','real-shadow-low-grazing','real-shadow-dusk-grazing','real-shadow-dusk-overhead','real-shadow-day-overhead','real-shadow-day-overhead-map-off']:continue
   bind_case_shadow(case)
   old,new=prior[case['program']],current[case['program']];meshes=geometries;a=[];b=[]
   for i in range(repeat):
    for prog,series,program_set in ([(old,a,prior),(new,b,current)] if i%2==0 else [(new,b,current),(old,a,prior)]):
     t=time.perf_counter();render(prog,case,meshes,w,h,False,program_set);series.append((time.perf_counter()-t)*1000)
   timings[case['name']]={'oldMedianMs':statistics.median(a),'newMedianMs':statistics.median(b)}
 mouth_times={}
 for row in fixture.get('mouthProxyComparisons',[]):
  n=int(os.environ.get('VOLUME_GLES_MOUTH_REPEAT','0'))
  if n<=0:continue
  by_name={c['name']:c for c in fixture['cases']};samples=[[],[]]
  for i in range(n):
   for j in ([0,1] if i%2==0 else [1,0]):
    case=by_name[row[['before','after'][j]]];t=time.perf_counter();render(current[case['program']],case,geometries,w,h,False,current);samples[j].append((time.perf_counter()-t)*1000)
  mouth_times[row['name']]={'oldMedianMs':statistics.median(samples[0]),'newMedianMs':statistics.median(samples[1])}
 for p in list(current.values())+list((prior or {}).values()):deleteprog(p)
 for t in textures:deletetex(1,C.byref(t))
 for meshes in geometries.values():
  for m in meshes:
   for *_,buf in m['attributes']:deletebuffers(1,C.byref(buf))
 makecurrent(d,None,None,None);destroycontext(d,ctx);destroysurface(d,surf);terminate(d)
 pairs=fixture.get('depthPairs',[])+[('surface-grazing','surface-grazing-depth'),('surface-overhead','surface-overhead-depth'),('coarse-surface','coarse-depth'),('coarse-mouth-and-edit-mask','coarse-mouth-edit-depth'),('physical-cave','physical-cave-depth'),('local-aperture','local-aperture-depth'),('physical-connected-mask-light','physical-connected-depth'),('diagnostic-section','diagnostic-section-depth')]
 matched={}
 for a,b in pairs:
  if a in depths and b in depths:
   count=sum(depths[a][i:i+2]!=depths[b][i:i+2] for i in range(0,len(depths[a]),2));matched[a]=count
   if count:raise AssertionError(a+' actual color/depth pass differ at '+str(count)+' depth pixels')
 coverage={}
 for reference_name,partial_name in fixture.get('coveragePairs',[]):
  from array import array
  from collections import deque
  reference=array('H');reference.frombytes(depths[reference_name]);partial=array('H');partial.frombytes(depths[partial_name]);seen=bytearray(w*h);queue=deque()
  for i in [*range(w),*range((h-1)*w,h*w),*(y*w for y in range(h)),*(y*w+w-1 for y in range(h))]:
   if partial[i]==65535 and not seen[i]:seen[i]=1;queue.append(i)
  while queue:
   i=queue.popleft();x=i%w;y=i//w
   for j in ([i-1] if x>0 else [])+([i+1] if x<w-1 else [])+([i-w] if y>0 else [])+([i+w] if y<h-1 else []):
    if partial[j]==65535 and not seen[j]:seen[j]=1;queue.append(j)
  missing=sum(a!=65535 and b==65535 for a,b in zip(reference,partial))
  interior=sum(a!=65535 and b==65535 and not seen[i] for i,(a,b) in enumerate(zip(reference,partial)))
  expected=sum(a!=65535 for a in reference);fraction=missing/max(1,expected)
  coverage[partial_name]={'missing':missing,'enclosed':interior,'fraction':fraction}
  if os.environ.get('VOLUME_GLES_STRICT_COVERAGE')=='1' and (interior>fixture.get('coverageMaxEnclosed',0) or fraction>fixture.get('coverageMaxMissingFraction',1)):raise AssertionError(partial_name+' exposed '+str(interior)+' enclosed pixels, missing '+str(fraction))
 occlusion={}
 for a,b,expected in fixture.get('occlusionPairs',[]):
  count=sum(colors[a][i:i+4]!=colors[b][i:i+4] for i in range(0,len(colors[a]),4));occlusion[b]={'changed':count,'expected':expected}
  if os.environ.get('VOLUME_GLES_ASSERT_OCCLUSION')=='1' and ((expected=='same' and count) or (expected=='different' and not count)):raise AssertionError(b+' wrong wall occlusion; '+str(count)+' changed pixels')
 real_shadow_differences={}
 for case in fixture['cases']:
  name=case['name']
  if case.get('shadowMap') and not name.endswith('-map-off') and name+'-map-off' in colors:
   changed=sum(colors[name][i:i+4]!=colors[name+'-map-off'][i:i+4] for i in range(0,len(colors[name]),4));assert changed>0,'actual shadow map had no visible effect in '+name;real_shadow_differences[name]=changed
 shadow_fades={}
 for row in fixture.get('shadowFadeSequences',[]):
  names=row['list'];base=colors[names[0]];end=colors[names[-1]]
  delta=lambda a,b:sum(abs(x-y) for x,y in zip(a,b))
  full=delta(base,end);steps=[delta(colors[a],colors[b]) for a,b in zip(names,names[1:])]
  assert full>0,'actual terminator map has no effect'
  assert max(steps)<.40*full,'shadow fade still changes too much in one step'
  assert all(depths[names[0]]==depths[k] for k in names),'fade changed physical depth'
  shadow_fades[row['view']]={'frames':len(names),'hardCutDelta':full,'peakFadeDelta':max(steps),'ratio':max(steps)/full}
 mouth_proxy={}
 for row in fixture.get('mouthProxyComparisons',[]):
  from array import array
  data=[]
  for key in ['before','after','physical']:
   vals=array('H');vals.frombytes(depths[row[key]]);data.append(vals)
  x0,y0,x1,y1=row['roi'];indices=[y*w+x for y in range(y0,y1) for x in range(x0,x1) if data[2][y*w+x]!=65535]
  assert len(indices)>10,'empty actual mouth ROI'
  errors=[sum(abs(data[j][i]-data[2][i]) for i in indices) for j in [0,1]]
  missing=[sum(data[j][i]==65535 for i in indices) for j in [0,1]]
  mouth_proxy[row['name']]={'roiPixels':len(indices),'oldDepthError':errors[0],'newDepthError':errors[1],'oldMissing':missing[0],'newMissing':missing[1],**mouth_times.get(row['name'],{})}
 ice_masks={}
 for row in fixture.get('iceMaskComparisons',[]):
  if row.get('fill'):
   x0,y0,x1,y1=row['roi'];roi=[(y*w+x)*4 for y in range(max(0,y0),min(h,y1)) for x in range(max(0,x0),min(w,x1))]
   old=sum(colors[row['unmasked']][i]>127 for i in roi);new=sum(colors[row['masked']][i]>127 for i in roi)
   assert old>new,'placed stone still painted as ice'
   ice_masks[row['masked']]={'oldIcePixels':old,'actualIcePixels':new,'spent':row['spent']}
   continue
  count=lambda k:sum(colors[row[k]][i]>127 for i in range(0,len(colors[row[k]]),4))
  old,far,near=[count(k) for k in ['old','far','near']]
  assert old==0 and near>100 and far>100,'ice disappeared in '+row['far']
  assert .70<far/near<1.38,'ice coverage unstable '+row['far']+' '+str([far,near])
  ice_masks[row['far']]={'oldFarPixels':old,'farPixels':far,'nearPixels':near,'ratio':far/near}
 cave_stream={}
 for row in fixture.get('caveStreamComparisons',[]):
  from array import array
  a=array('H');a.frombytes(depths[row['old']]);b=array('H');b.frombytes(depths[row['new']])
  old_missing=sum(x==65535 for x in a);new_missing=sum(x==65535 for x in b)
  restored=sum(x==65535 and y!=65535 for x,y in zip(a,b));lost=sum(x!=65535 and y==65535 for x,y in zip(a,b))
  cave_stream[row['new']]={'oldMissing':old_missing,'newMissing':new_missing,'restored':restored,'lost':lost}
 if cave_stream:assert sum(x['restored'] for x in cave_stream.values())>sum(x['lost'] for x in cave_stream.values()),'cave streaming did not improve real coverage'
 print('GLES_AUDIT_PASS',json.dumps({'cases':results,'matchingDepthPasses':matched,'reference':bool(reference),'softwareTimings':timings,'coverage':coverage,'occlusion':occlusion,'realShadowMaps':shadow_maps,'realShadowEffects':real_shadow_differences,'solarShadowFade':shadow_fades,'mouthProxy':mouth_proxy,'iceMasks':ice_masks,'caveStream':cave_stream}))
if __name__=='__main__':main()
