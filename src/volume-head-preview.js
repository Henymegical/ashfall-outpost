import {volumeHeadUnlocked} from '../shared/simulation/volume-programme.js';
import {vadd,vnorm,vscale,vsub,vlength,vdot} from '../shared/simulation/planet-volume.js';
import {undergroundHeadPlacement} from '../shared/simulation/volume-underground-head.js';
import {planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {MATERIALS} from '../shared/simulation/materials.js';

const messages={
 'haul-unavailable':'Сначала закрепи шахтный кабель',
 'head-unavailable':'Нужен свободный бур и подтверждённая доставка 8 ед.',
 'out-of-range':'Встань на пол рядом с нижней площадкой',
 'invalid-head-placement':'Установка только в пещере у нижней площадки',
 'mount-on-sidewall':'Выбери боковую грань, не потолок или пол',
 'no-reachable-mineral-face':'Нужна видимая боковая грань в пределах резака',
 'no-stable-foundation':'Четырём опорам нужен устойчивый пол',
 'foundation-protected':'Первый срез повредит опоры — выбери другую грань',
 'foundation-lost':'Четырём опорам нужен устойчивый пол',
 'vein-exhausted-or-out-of-reach':'У головки нет доступного первого среза',
 'no-target':'Наведи на видимую боковую стену'
};
export const headPreviewMessage=p=>!p?'Наведи на видимую боковую стену':p.ok?`Грань: ${MATERIALS[p.head.material]?.name??'Порода'} · первый срез: ${MATERIALS[p.head.firstCut?.material]?.name??'Порода'} · 4 опоры · ЛКМ — поставить`:(messages[p.reason]??'Установка здесь недоступна');
export function volumeHeadPreview(world,actor,haul,stock,research,hit){
 if(!hit?.fromPointer||hit.reachable===false)return {ok:false,reason:'no-target',hit:hit?.point};
 const direction=hit.direction??vnorm(vsub(hit.point,vadd(actor.position,vscale(actor.frame.up,16))));
 const result=undergroundHeadPlacement(world,actor,{lower:haul?.mode==='trace'?null:haul?.points?.at(-1),hasHead:!!haul?.head,stock,unlocked:volumeHeadUnlocked(research)},direction);
 return result.ok?{ok:true,head:result,direction,hit:result.firstContact}:{...result,hit:hit.point,direction};
}
// All marks live at the actual projected supports and cutter axis. No mineral
// scan or inferred deposits: only the face already visible to the explorer.
export function drawVolumeHeadPreview(graphics,camera,actor,preview){
 if(!preview)return;const color=preview.ok?0x9bdabc:0xef8676;
 const project=p=>p&&projectPlanetPoint(camera,p),line=(a,b,width=1.6)=>{const u=project(a),v=project(b);if(u&&v)graphics.lineStyle(width,color,.9).lineBetween(u.x,u.y,v.x,v.y);};
 if(preview.ok){const h=preview.head,frame=planetTangentBasis(h.base),corners=[h.feet[0],h.feet[1],h.feet[3],h.feet[2]];const q=corners.map(project);if(q.every(Boolean))graphics.lineStyle(2,color,.95).strokePoints(q,true,true);
  for(const foot of h.feet){const delta=vsub(foot,h.base),flat=vsub(delta,vscale(frame.up,vdot(delta,frame.up))),top=vadd(h.base,vadd(flat,vscale(frame.up,5))),p=project(foot);line(foot,top,2);if(p)graphics.fillStyle(color,.95).fillRect(p.x-2,p.y-2,4,4);}
  line(h.origin,h.firstContact,2);const end=project(h.firstContact);if(end)graphics.lineStyle(2,color,.9).strokeCircle(end.x,end.y,5);
 }else{const p=project(preview.hit);if(p){graphics.lineStyle(2,color,.9).lineBetween(p.x-5,p.y-5,p.x+5,p.y+5);graphics.lineStyle(2,color,.9).lineBetween(p.x-5,p.y+5,p.x+5,p.y-5);}}
}
