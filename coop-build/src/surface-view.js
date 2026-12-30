import {DOCK_STAGE} from '../../shared/simulation/surface-transport.js';
import {surfaceCargoHint} from '../../src/surface-transport-visual.js';
import {surfaceOreName} from '../../shared/simulation/surface-geology.js';
import {refreshSurfaceGrid} from '../../src/surface-build-grid.js';
import {nearbyFieldFind} from '../../shared/simulation/frontier-find.js';
import {canUpgradeScanner} from '../../shared/simulation/actions.js';
import {outputArrow} from '../../src/projection.js';
import Phaser from 'phaser';
import { beltInput, drillOre, items, outputCell, outputLanes, outputs, unit } from '../../shared/simulation/factory.js';
import { totalCargo } from '../../shared/simulation/inventory.js';
import { isInspectableBuilding } from '../../src/ui-model.js';
import { CELL, distanceToProp, HEIGHT, naturalResources, WIDTH } from '../../shared/simulation/world.js';
import {gearMiningTime} from '../../shared/simulation/expedition-gear.js';
import { INTERACT_RANGE, MINE_RANGE, MINE_DURATION, placementError } from '../../shared/simulation/actions.js';
import { surfaceFootprint,projectSurface,unprojectSurface,surfaceLine,terrainHeight } from '../../shared/simulation/terrain.js';
import { createProp, paintEquipment } from './primitives.js';

const placementMessages = {
  'outside-grid': 'Выбери клетку внутри карты',
  'outside-map': 'За границей',
  'too-far': 'Слишком далеко',
  'no-ore': 'Буровая головка должна быть над рудой',
  occupied: 'Место занято',
  'cave-only':'Разворачивается только в пещере',
  'freight-mouth':'Только рядом с входом в пещеру',
  'freight-exists':'Подъёмник уже установлен',
  'freight-clear':'Оставь подход к пещере свободным',
  'uneven-ground':'Нужна ровная площадка',
  'player-blocking': 'Отойди от клетки',
};
export function drawBuildGrid(scene, visible) {
  const grid = scene.add.graphics().setDepth(-1).setVisible(visible);
  refreshSurfaceGrid(scene,grid,true);
  return grid;
}

export class SurfaceView extends Phaser.Scene {
  message(text){
    this.notice=text;
    this.until=this.time.now+2000;
  }

  select(kind,force=false){
    this.ghost?.view.destroy();
    this.ghost?.marker?.destroy();
    this.ghost?.portMarker?.destroy();
    this.ghost=null;
    this.mining=null;
    this.until=0;
    this.building=!force && this.building===kind?false:kind;
    if(this.building && !this.stock[kind]){
      this.building=false;
      this.message(kind==='relay'?'Сначала сними ядро клавишей X':'Нет в рюкзаке · I — собрать');
    }
    if(this.building){
      const p=this.ghost=unit(kind,0,0,this.dir,this.portLane);
      this.portLane=p.portLane;
      createProp(this,p).disableInteractive().setDepth(19998).setVisible(false);
      p.powered=true;
      paintEquipment(p);
      p.marker.setVisible(false);
      p.portMarker?.setVisible(false);
    }
    this.grid.setVisible(Boolean(this.building||this.gridPreference));
    this.updateStatus();
  }

  targetUnit(){
    const pointer=this.input.activePointer;
    const pos=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const cell=this.getCell(pointer);
    const over=this.units.filter(p=>{
      const v=p.view;
      return v.input.hitArea.contains((pos.x-v.x)/v.scaleX+v.displayOriginX,(pos.y-v.y)/v.scaleY+v.displayOriginY);
    });
    return over.sort((a,b)=>b.view.depth-a.view.depth)[0] ||
      (cell && this.units.find(p=>cell.x>=p.x&&cell.x<p.x+p.w&&cell.y>=p.y&&cell.y<p.y+p.h));
  }

  naturalTarget(pointer=this.input.activePointer){
    const pos=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    return this.props.filter(p=>naturalResources[p.kind] && p.view?.scene && pos.x>p.view.x-p.halfWidth && pos.x<p.view.x+p.halfWidth &&
      pos.y>p.top && pos.y<p.front).sort((a,b)=>b.front-a.front)[0];
  }

  surfaceOreTarget(pointer=this.input.activePointer){
    const c=this.getCell(pointer);return c?this.oreCells.find(p=>p.x===c.x&&p.y===c.y):null;
  }
  surfaceMiningTarget(pointer=this.input.activePointer){
    const natural=this.naturalTarget(pointer),ore=this.surfaceOreTarget(pointer);
    return natural??(ore&&ore.reserve>0&&this.near(ore)?ore:null);
  }

  near(p,range=MINE_RANGE){
    return distanceToProp(this.position, p) <= range;
  }

  drawCellPreview() {
    this.cellPreview.clear();
    const cell=this.getCell(this.input.activePointer),hoveredOre=this.pointerInGame&&cell?this.oreCells.find(o=>o.x===cell.x&&o.y===cell.y):null;
    const p=this.pointerInGame && this.targetUnit();
    let hint='';
    if(this.building){
      const reason=this.placementError(cell);
      hint=items[this.building][0]+' · '+(reason||'ЛКМ поставить')+((outputs.includes(this.building)||this.building==='crate')?' · Z повернуть':'');
      const ghost=this.ghost;
      ghost.view.setVisible(Boolean(cell && this.pointerInGame));
      ghost.marker.setVisible(ghost.view.visible);
      ghost.portMarker?.setVisible(ghost.view.visible);
      if(cell){
        const {x,y}=cell,{w,h}=ghost,center=projectSurface(x+w/2,y+h/2);
        ghost.x=x;ghost.y=y;
        if(ghost.kind==='belt'){ghost.inDir=beltInput(ghost,this.units);ghost.animTime=this.time.now;paintEquipment(ghost);}
        if(ghost.kind==='drill'){ghost.deposit=drillOre(ghost,this.oreCells);paintEquipment(ghost);}
        ghost.view.setPosition(center.x,center.y).setAlpha(.63).setTint(reason?0xff7575:0xbaffdf);
        ghost.marker.setPosition(center.x,center.y-(ghost.kind==='turret'?18:0)).setAlpha(.75);
        ghost.portMarker?.setPosition(center.x,center.y).setAlpha(reason?0.6:1);
        if(this.pointerInGame)this.cellPreview.lineStyle(2,reason?0xef8676:0x9bdabc).strokePoints(surfaceFootprint(x,y,w,h),true);
        if(this.pointerInGame&&outputs.includes(ghost.kind)){
          const out=outputCell(ghost);
          this.cellPreview.lineStyle(1,0xe9ba83,.7).strokePoints(surfaceFootprint(out.x,out.y,CELL,CELL),true);
        }
      }
    }else if(p){
      hint=items[p.kind][0]+' · '+(p.powered?'В сети':p.enabled?'Нет питания':'Отключено');
      if(isInspectableBuilding(p))hint+=this.near(p,INTERACT_RANGE)?' · T / ПКМ — открыть':' · Подойди ближе';
      if(p.kind==='crate')hint+=' · Заполнено '+totalCargo(p);
      if(p.kind==='drill')hint+=' · Буфер '+totalCargo(p)+'/8'+(p.deposit?.reserve>0?' · '+surfaceOreName(p.deposit)+' '+p.deposit.reserve:' · Жила истощена');
      else if(outputs.includes(p.kind)||p.kind==='crate')hint+=' · Буфер '+totalCargo(p);
      if(p.kind==='furnace')hint+=' · V загрузить';
      if(outputs.includes(p.kind))hint+=' · Выход '+outputArrow(p.dir)+(outputLanes(p)>1?' '+(p.portLane+1)+'/'+outputLanes(p):'');
      this.cellPreview.lineStyle(1,0xffcb97,.6).strokePoints(surfaceFootprint(p.x,p.y,p.w,p.h),true);
      if(outputs.includes(p.kind)){
        const out=outputCell(p);
        this.cellPreview.lineStyle(1,0xe9ba83,.7).strokePoints(surfaceFootprint(out.x,out.y,CELL,CELL),true);
      }
    }else if(this.pointerInGame && this.naturalTarget()){
      const natural=this.naturalTarget();
      const label={tree:'Растение',rock:'Камень',crystal:'Кристалл'}[natural.kind];
      hint=label+' · F — разобрать / ЛКМ — выстрелить';
    }else if(hoveredOre&&this.near(hoveredOre)){
      const ore=hoveredOre;hint=surfaceOreName(ore)+' · '+(ore.reserve>0?'F — добыть · запас '+ore.reserve:'Залежь истощена');
      this.cellPreview.lineStyle(1.6,0xc0ad8e,.6).strokePoints(surfaceFootprint(ore.x,ore.y,CELL,CELL),true);
    }else if(this.grid.visible&&cell&&this.pointerInGame){
      this.cellPreview.lineStyle(2,0xffcb97).strokePoints(surfaceFootprint(cell.x,cell.y,CELL,CELL),true);
    }else if(canUpgradeScanner(this.position,this.units) && this.snapshot?.cave?.scanner<3 && this.bag.metal>=2){
      hint='J — улучшить сканер · 4 кристалла + 2 слитка';
    }else hint='Q / E — камера · T — взаимодействие · Z — поворот выхода';
    const find=nearbyFieldFind(this.snapshot?.cave?.surfaceFinds,this.motion?.position??this.position);if(find&&!this.building)hint='T — собрать '+find.name;const cargoHint=surfaceCargoHint(this.snapshot?.surfaceTransport??this.surfaceTransport,this.motion?.position??this.position);if(cargoHint&&!this.building)hint=cargoHint.text;
    if(this.mining)hint=(this.mining.target.kind==='deposit'?'Добыча: '+surfaceOreName(this.mining.target):'Разбор препятствия')+' · '+Math.min(100,Math.floor(100*this.mining.elapsed/gearMiningTime(this.gear,MINE_DURATION)))+'%';
    if(this.grid.visible)hint+=' · Высота '+Math.round(terrainHeight((cell?.x??this.position.x)+(cell?CELL/2:0),(cell?.y??this.position.y)+(cell?CELL/2:0)));
    if(this.time.now<this.until)hint=this.notice;
    const label=document.getElementById('hint');
    if(label.textContent!==hint)label.textContent=hint;
  }

  getCell(pointer) {
    const camera = this.cameras.main;
    const screen = camera.getWorldPoint(pointer.x, pointer.y);
    const world = unprojectSurface(screen.x, screen.y);
    const x = Math.floor(world.x / CELL) * CELL;
    const y = Math.floor(world.y / CELL) * CELL;
    if (x < 0 || y < 0 || x + CELL > WIDTH || y + CELL > HEIGHT) return null;
    return { x, y };
  }

  placementError(cell) {
    if(this.ghost?.kind==='dock'&&(this.snapshot?.cave?.rocketModules??this.expedition?.rocketModules??0)<DOCK_STAGE)return 'Нужна 4-я ступень наземной программы';
    const code = placementError(cell, this.ghost, this.position, this.props, this.oreCells);
    return placementMessages[code] ?? '';
  }

}
