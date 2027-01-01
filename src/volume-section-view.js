// Camera-only staging for an actual connected walkable aperture. The
// underlying rock and player authority never depend on these thresholds.
export const WALK_MASK_START=.42,WALK_MASK_FULL=.76,WALK_ROOF_END=.68;
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export const volumeConnectedMaskBlend=cut=>smooth((cut-WALK_MASK_START)/(WALK_MASK_FULL-WALK_MASK_START));
export function volumeSectionViewDecision(cut,target,depth){
 const preparing=cut>.35||(depth>35&&target>.45);
 const preferWalk=preparing&&depth>45&&(cut>.38||target>.58);
 return {preparing,preferWalk,active:cut>.35};
}
