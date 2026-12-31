import {VOLUME_SURFACE_BIOMES} from '../shared/simulation/volume-biome.js';
export function volumePropStyle(prop,variation){
 const b=VOLUME_SURFACE_BIOMES[prop.biome];
 const styles=b&&(prop.kind==='tree'?b.plants:prop.kind==='rock'?b.rocks:prop.kind==='crystal'?b.crystals:null);
 return styles?.[variation%styles.length]??'standard';
}
