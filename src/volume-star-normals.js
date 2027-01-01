// Static triangle normals for the authored low-poly bodies. A separate
// attribute leaves the existing instance stride (and reuse cache) unchanged.
export function volumeBodyNormals(vertices){
 const normals=new Float32Array(vertices.length/7*3);
 for(let i=0,k=0;i+20<vertices.length;i+=21,k+=9){const ax=vertices[i+7]-vertices[i],ay=vertices[i+8]-vertices[i+1],az=vertices[i+9]-vertices[i+2],bx=vertices[i+14]-vertices[i],by=vertices[i+15]-vertices[i+1],bz=vertices[i+16]-vertices[i+2];const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx,l=Math.hypot(x,y,z)||1;for(let j=0;j<3;j++){normals[k+j*3]=x/l;normals[k+j*3+1]=y/l;normals[k+j*3+2]=z/l;}}
 return normals;
}
export const starBodyNormalGLSL=`
vec3 worldBodyNormal(vec3 n,vec3 x,vec3 y,vec3 z){vec3 a=cross(y,z),b=cross(z,x),c=cross(x,y);return normalize((a*n.x+b*n.y+c*n.z)*sign(dot(x,a)));}
float starBodyShade(vec3 point,vec3 normal,vec3 star){return mix(1.,.79+.27*max(0.,dot(normal,star)),starDay(normalize(point),star));}
`;
