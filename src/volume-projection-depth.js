// The hybrid perspective camera has an affine clip W. Its clip Z must also
// be affine in the vertex position so the GPU clips triangles at their actual
// near/far intersections, even when a triangle straddles the camera eye.
// Multiplying a linear depth by W is quadratic and clips crossing triangles
// at the wrong locations, producing enormous stretched rock shards.
export const volumeClipDepthGLSL=`
float volumeClipZ(float z,float w,float nearPlane,float farPlane,float distance,float perspective,float bias){
 float farW=mix(distance,farPlane,perspective);
 return 2.*(z+bias-nearPlane)*farW/(farPlane-nearPlane)-w;
}
// A rooted pixel may have a physical depth different from its facing card.
// Convert that adjusted camera Z through BOTH the real clip Z and W; keep
// the original screen-plane W so the authored image does not resize.
// Geometry outside true near/far clipping never becomes visible from bias.
float volumeBiasedClipZ(float z,float w,float nearPlane,float farPlane,float distance,float perspective,float bias){
 float base=volumeClipZ(z,w,nearPlane,farPlane,distance,perspective,0.);
 if(abs(bias)<.00001||z<=nearPlane||z>=farPlane)return base;
 float shifted=clamp(z+bias,nearPlane+.001,farPlane-.001);
 float shiftedW=mix(distance,shifted,perspective);
 return volumeClipZ(shifted,shiftedW,nearPlane,farPlane,distance,perspective,0.)*w/max(.001,shiftedW);
}
`;
export function volumeDepthLens(camera){
 const p=camera.perspective??1,d=camera.distance;
 return [d*(1-p)+camera.near*p,d*(1-p)+camera.far*p];
}
export function volumeClipZ(camera,z,bias=0){
 const [wn,wf]=volumeDepthLens(camera),t=(z-camera.near)/(camera.far-camera.near),w=wn+(wf-wn)*t;
 return 2*(z+bias-camera.near)*wf/(camera.far-camera.near)-w;
}
// Keep the packed CPU vertex depth linear to retain precision. Convert to
// the exact GPU hardware depth only in the shader after unpacking.
export function volumeMappedDepth(camera,t){
 const [wn,wf]=volumeDepthLens(camera);return t*wf/(wn+(wf-wn)*t);
}

// A positive constant added to clip Z is not a world-space depth shift:
// at a fully perspective lens it exceeded clip W for every distant vertex
// (15 m bias versus a 3 m near plane), erasing the entire fallback planet.
// Apply the intended offset after clipping, through the hardware depth
// range. Match the 15 m displacement at the camera's focus distance and
// taper naturally toward the far plane without changing geometry clipping.
export function volumeBackdropDepthRange(camera,bias=15){
 const {near,far,distance}=camera;if(!(far>near&&distance>0&&bias>0))return [0,1];
 const z=Math.max(near,Math.min(far-BACKDROP_EPS,distance)),a=volumeMappedDepth(camera,(z-near)/(far-near)),b=volumeMappedDepth(camera,(Math.min(far,z+bias)-near)/(far-near));
 return [Math.max(0,Math.min(.2,(b-a)/Math.max(BACKDROP_EPS,1-a))),1];
}
const BACKDROP_EPS=1e-6;

export function volumeBiasedClipZ(camera,z,bias=0){
 const base=volumeClipZ(camera,z);if(Math.abs(bias)<.00001||z<=camera.near||z>=camera.far)return base;
 const shifted=Math.max(camera.near+.001,Math.min(camera.far-.001,z+bias)),p=camera.perspective??1,w=camera.distance*(1-p)+z*p,shiftedW=camera.distance*(1-p)+shifted*p;
 return volumeClipZ(camera,shifted)*w/Math.max(.001,shiftedW);
}
