// The procedural art routines under test do not call Phaser. This loader
// explicitly stubs only the browser-only engine dependency, not the art.
export async function resolve(specifier,context,nextResolve){
 if(specifier==='phaser')return {url:'data:text/javascript,export default {}',shortCircuit:true};
 return nextResolve(specifier,context);
}
