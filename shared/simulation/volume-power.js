import {volumeGridToRadial} from './volume-grid.js';
import {VOLUME_RADIUS,vdot} from './planet-volume.js';

// Basic generators provide a local field over the spherical surface, never
// across an atlas seam or to the opposite hemisphere. The global override
// remains a deliberate test feature. More distant transmitters will need a
// separate future transport design, not legacy buildings enabled by accident.
export const VOLUME_POWER_RADIUS=480;
const threshold=Math.cos(VOLUME_POWER_RADIUS/VOLUME_RADIUS);
const enabled=p=>p.enabled&&p.hp>0;
const radial=p=>volumeGridToRadial(p.x+(p.w??32)/2,p.y+(p.h??32)/2);
export function volumePowerInRange(a,b){
 const ra=radial(a),rb=radial(b);return !!ra&&!!rb&&vdot(ra,rb)>=threshold-1e-10;
}
export function supplyVolumePower(units,override=false){
 const generator=units.filter(p=>p.volumeGrid&&p.kind==='machine'&&enabled(p));
 const reserves=units.filter(p=>p.volumeGrid&&p.kind==='battery'&&enabled(p)&&p.elapsed>0);
 const core=units.some(p=>p.volumeGrid&&p.kind==='relay'&&enabled(p));
 const sources=[...generator,...reserves].map(p=>radial(p)).filter(Boolean);
 const online=Boolean(override)||(core&&sources.length>0);
 for(const p of units){
  if(!enabled(p)){p.powered=false;continue;}
  if(override||p.kind==='machine'||p.kind==='lamp'){p.powered=true;continue;}
  const at=radial(p);p.powered=Boolean(online&&at&&sources.some(r=>vdot(at,r)>=threshold-1e-10));
 }
 return online;
}
