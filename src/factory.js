import { CELL, gameState } from './world.js';

export const items = {
  drill: ['Бур', 4, 'Ставится на жилу. Добывает руду каждые 4 секунды и передаёт по стрелке.'],
  belt: ['Конвейер', 1, 'Переносит груз на соседнюю клетку. Поверни выход для поворота линии.'],
  furnace: ['Плавильня', 5, 'Переплавляет одну руду в один слиток за 3 секунды. Принимает руду и вручную.'],
  crate: ['Склад', 2, 'Хранит руду и слитки. Наведи курсор и нажми C, чтобы забрать содержимое.'],
  machine: ['Генератор', 6, 'Питает всю базу. Для работы устройств нужен хотя бы один включённый генератор.'],
  turret: ['Турель', 5, 'Автоматически обстреливает существ в радиусе 300 единиц.'],
  relay: ['Ядро', 0, 'Центр базы. Переносится между волнами. Пока ядро снято, производство и отсчёт остановлены.'],
};
export const slots=Object.keys(items);
export const directions=[[1,0],[0,1],[-1,0],[0,-1]];
export const outputs=['drill','belt','furnace'];
export const footprints={belt:[1,1],crate:[2,1],drill:[2,2],furnace:[2,2],machine:[2,2],turret:[2,2],relay:[4,4]};
export function outputCell(p){
  const [dx,dy]=directions[p.dir];
  const laneX=Math.floor((p.w/CELL-1)/2)*CELL;
  const laneY=Math.floor((p.h/CELL-1)/2)*CELL;
  return {x:p.x+(dx>0?p.w:dx<0?-CELL:laneX),y:p.y+(dy>0?p.h:dy<0?-CELL:laneY)};
}
export function unit(kind,x,y,dir=2) {
  const [cols,rows]=footprints[kind];
  const rotated=kind==='crate' && dir%2===1;
  return {kind,x,y,w:(rotated?rows:cols)*CELL,h:(rotated?cols:rows)*CELL,dir,hp:100,maxHp:100,enabled:true,ore:0,metal:0,elapsed:0};
}
export function supply(units) {
  const online=units.some(p=>p.kind==='machine' && p.enabled) &&
    units.some(p=>p.kind==='relay' && p.enabled);
  for(const p of units) p.powered=p.enabled && (online || p.kind==='machine');
  return online;
}
export function take(p) {
  gameState.ore+=p.ore;
  gameState.metal+=p.metal;
  p.ore=p.metal=0;
  p.elapsed=0;
}
export function tick(units,dt) {
  const map=new Map();
  for(const p of units) for(let x=p.x;x<p.x+p.w;x+=CELL) for(let y=p.y;y<p.y+p.h;y+=CELL) map.set(x+','+y,p);
  for(const p of units) {
    if(!p.powered) continue;
    if(p.kind==='drill' && p.ore<8) {
      p.elapsed+=dt;
      if(p.elapsed>=4000){ p.ore++; p.elapsed-=4000; }
    }
    if(p.kind==='furnace' && p.ore && p.metal<8) {
      p.elapsed+=dt;
      if(p.elapsed>=3000){ p.ore--; p.metal++; p.elapsed-=3000; }
    }
    if(p.kind==='belt' && (p.ore || p.metal)) p.elapsed=Math.min(900,p.elapsed+dt);
  }
  for(const p of units) {
    if(!p.powered || !outputs.includes(p.kind) || (p.kind==='belt' && p.elapsed<900)) continue;
    const cargo=p.kind==='furnace'||p.metal?'metal':'ore';
    if(!p[cargo]) continue;
    const {x,y}=outputCell(p);
    const dest=map.get(x+','+y);
    if(!dest?.powered) continue;
    if(dest.kind==='crate' || (dest.kind==='belt' && !dest.ore && !dest.metal) ||
      (dest.kind==='furnace' && cargo==='ore' && dest.ore<8)) {
      p[cargo]--;
      dest[cargo]++;
      if(p.kind==='belt') p.elapsed=0;
      dest.pulse=6;
      if(dest.kind==='belt')dest.inDir=p.dir;
    }
  }
}
