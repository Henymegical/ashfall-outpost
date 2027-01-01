// A local testing copy never writes into the campaign save. No test flag
// travels in network room options or can be authenticated by a saved object.
export const volumeTestRequested=(search=location.search)=>{const p=new URLSearchParams(search);return !p.has('coop')&&p.get('test')==='1';};
export const volumeSaveKey=(seed,test=false)=>`ashfall.volume.${test?'test.':''}v2.${seed}`;
export const volumeTrailKey=(seed,test=false)=>`ashfall.cave-trail.${test?'test.':''}v1.${seed}`;
export function volumeTestURL(href,enable){const url=new URL(href);if(url.searchParams.has('coop'))return null;if(enable)url.searchParams.set('test','1');else url.searchParams.delete('test');return url.href;}
export function seedVolumeTestCopy(storage,seed){
 const dest=volumeSaveKey(seed,true);if(storage.getItem(dest)!==null)return false;
 const source=storage.getItem(volumeSaveKey(seed));if(!source)return false;
 let raw;try{raw=JSON.parse(source);}catch{return false;}
 if(raw?.version!==2||raw.seed!==seed)return false;
 // A copy from the campaign is explicitly a fresh testing copy; its actual
 // research, geometry, resources and player position are preserved.
 delete raw.testKitIssued;delete raw.testBatteryIssued;delete raw.testCoolerIssued;delete raw.testAssemblerIssued;delete raw.testMedbayIssued;storage.setItem(dest,JSON.stringify(raw));const trail=storage.getItem(volumeTrailKey(seed));if(trail!==null&&storage.getItem(volumeTrailKey(seed,true))===null)storage.setItem(volumeTrailKey(seed,true),trail);return true;
}
