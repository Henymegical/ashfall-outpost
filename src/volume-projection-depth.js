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
