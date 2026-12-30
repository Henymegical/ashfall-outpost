import {registerPropIndex,invalidatePropIndex} from '../../shared/simulation/prop-index.js';
import {creatureImpact} from '../../src/creature-motion.js';
import { unit, items, slots, outputs, supply, tick, take, drillOre, rotateOutput, createStartingUnits } from '../../shared/simulation/factory.js';
import { drawBuildGrid, SurfaceView } from './surface-view.js';
import { setupUI } from './ui.js';
import { machineKinds, depositResource } from '../../shared/simulation/inventory.js';
import Phaser from 'phaser';
import { WIDTH, HEIGHT, SPAWN, CORE_HEALTH, createProps, canStand, naturalResources, moveActor } from '../../shared/simulation/world.js';
import { project, unproject, footprint } from '../../shared/simulation/projection.js';
import { ground, createProp, paintEquipment, placeActor } from './primitives.js';
import { drawRounds } from './projectiles.js';
import {
  advanceRounds, ATTACK_COOLDOWN, carbine, createWave, damageBuilding, damageCreature, damagePlayer,
  fireCarbine, fireTurret, FIRST_WAVE_DELAY, NEXT_WAVE_DELAY, stepEnemy, turretTarget, WAVE_COUNT,
} from '../../shared/simulation/combat.js';
import { PixelBrush } from './pixel-brush.js';
import {
  BUILD_RANGE, damageNaturalResource, INTERACT_RANGE, mineOre, MINE_DURATION,
  repairNearest, selectMiningTarget,
} from '../../shared/simulation/actions.js';
import { FACILITY } from '../../shared/simulation/facility.js';
import { gameState } from './solo-state.js';

const { entrance, surfaceReturn } = FACILITY;
const status = document.getElementById('game-status');

export class Planet extends SurfaceView {
  constructor(key = 'Planet') {
    super(key);
  }

  create({ returning, position, gridVisible } = {}) {
    this.props = createProps();
    this.position = { ...(position || (returning ? surfaceReturn : SPAWN)) };
    this.facing = { x: 1, y: 0 };
    this.weapon = carbine;
    this.equipped=true;
    this.playerShotAt = undefined;
    this.building = false;
    this.notice = '';
    this.dir=2;
    this.portLane=0;
    this.units = createStartingUnits();
    this.props.push(...this.units);registerPropIndex(this.props);
    this.oreCells=this.props.filter(p=>p.kind==='deposit');
    this.debris=[];
    ground(this, WIDTH, HEIGHT);
    this.grid = drawBuildGrid(this, Boolean(gridVisible));
    this.gridPreference = Boolean(gridVisible);
    this.cellPreview = this.add.graphics().setDepth(20000);
    this.pointerInGame = false;
    this.input.on('pointermove', () => { this.pointerInGame = true; });
    this.input.on('gameout', () => { this.pointerInGame = false; });
    this.props.forEach(prop=>this.drawProp(prop));
    const power=document.getElementById('power');
    this.input.mouse.disableContextMenu();
    this.refreshPower=()=>{
      this.online=supply(this.units);
      for(const p of this.units)if(p.kind==='drill')p.deposit=drillOre(p,this.oreCells);
      const all=this.units.every(p=>p.enabled);
      power.textContent=(this.online?'● Сеть':'○ Нет питания')+'  '+this.units.filter(p=>p.powered).length+'/'+this.units.length;
      power.title=all?'Отключить всё':'Включить всё';
      power.setAttribute('aria-pressed',String(this.online));
      this.units.forEach(p=>paintEquipment(p));
    };
    power.onclick=()=>{
      const enabled=!this.units.every(p=>p.enabled);
      for(const p of this.units)p.enabled=enabled;
      this.refreshPower();
      power.blur();
    };
    this.refreshPower();
    this.events.on('pause',()=>{document.getElementById('hud').hidden=true});
    this.events.on('resume',()=>{document.getElementById('hud').hidden=false});
    const door = project(entrance.x, entrance.y);
    this.doorLabel = this.add.text(door.x + 98, door.y + 16, '[E] Комплекс', {
      fontFamily: 'monospace', fontSize: '15px', color: '#ffc58f',
      backgroundColor: '#261b27', padding: { x: 6, y: 4 },
    }).setOrigin(0.5).setDepth(20001);
    this.player = this.add.graphics();
    this.drawPlayer();
    this.health = 100;
    this.enemies = [];
    this.wave = 0;
    this.phase = 'prepare';
    this.nextWaveAt = this.time.now + FIRST_WAVE_DELAY;

    this.effects = this.add.graphics().setDepth(20002);
    this.rounds = [];
    this.nextShot = 0;


    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,G,R,E,F,B,N,ESC,SPACE,I,X,Q,C,V,H,ONE,TWO,THREE,FOUR,FIVE,SIX,SEVEN,EIGHT');
    this.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
    this.keys.G.on('down', (_, event) => {
      if (!event.repeat) {
        this.gridPreference = !this.gridPreference;
        this.grid.setVisible(this.gridPreference || this.building);
      }
    });
    const camera = this.cameras.main;
    const corners = footprint(0, 0, WIDTH, HEIGHT);
    const xs = corners.map(point => point.x);
    const ys = corners.map(point => point.y);
    camera.setBounds(Math.min(...xs), Math.min(...ys) - 100, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys) + 100);
    camera.setBackgroundColor('#17111d');
    this.zoom = 1.5;
    camera.setZoom(this.zoom).centerOn(this.player.x, this.player.y);
    camera.startFollow(this.player, false);
    setupUI(this);
    const bind=(key,fn)=>this.keys[key].on('down',(_,event)=>{
      if(event.repeat || (this.inBag && !['I','ESC'].includes(key) && !(this.openUnit&&['E','Q','C'].includes(key))))return;
      fn();
    });
    bind('I',()=>this.toggleBag());
    bind('ESC',()=>this.inBag?this.toggleBag(false):this.select(false));
    bind('R',()=>this.repair());
    bind('E',()=>{
      if(this.openUnit){this.toggleBag(false);return}
      if(Phaser.Math.Distance.BetweenPoints(this.position,entrance)<70){
        this.select(false);
        this.scene.launch('Facility');
        this.scene.pause();
        return;
      }
      const hovered=this.pointerInGame?this.targetUnit():null;
      if(hovered&&machineKinds.includes(hovered.kind)){this.inspectMachine(hovered);return}
      const near=this.units.filter(p=>machineKinds.includes(p.kind)&&this.near(p,INTERACT_RANGE))
        .sort((a,b)=>Math.hypot(a.x+a.w/2-this.position.x,a.y+a.h/2-this.position.y)-
          Math.hypot(b.x+b.w/2-this.position.x,b.y+b.h/2-this.position.y))[0];
      if(near)this.inspectMachine(near);
      else this.message('Подойди к буру, печи или складу');
    });
    bind('SPACE',()=>{if(this.phase==='prepare' && this.hasCore())this.startWave()});
    bind('B',()=>this.select('turret'));
    bind('N',()=>this.select('drill'));
    ['ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT'].forEach((key,i)=>bind(key,()=>this.select(slots[i])));
    bind('F',()=>this.mine());
    bind('H',()=>{this.equipped=!this.equipped;this.message(this.equipped?'Карабин экипирован':'Оружие убрано')});
    for(const key of ['X','Q','C','V']) bind(key,()=>this.interact(key));
    this.input.on('pointerdown',pointer=>{
      if(this.inBag)return;
      if(pointer.rightButtonDown()){
        if(this.building){this.select(false);return}
        const p=this.targetUnit();
        if(p){
          if(machineKinds.includes(p.kind)&&!pointer.event?.shiftKey)this.inspectMachine(p);
          else{p.enabled=!p.enabled;this.refreshPower()}
        }
        return;
      }
      if(!pointer.leftButtonDown())return;
      if(!this.building){this.mining=null;this.firePlayer(pointer);return}
      const cell=this.getCell(pointer),reason=this.placementError(cell);
      if(reason){this.message(reason);return}
      const kind=this.building,p=unit(kind,cell.x,cell.y,this.dir,this.portLane);
      p.hp=this.savedHp?.[kind]?.pop()??100;
      this.stock[kind]--;
      this.units.push(p);
      this.props.push(p);invalidatePropIndex(this.props);
      this.drawProp(p);
      this.refreshPower();
      if(kind!=='belt'||!this.stock[kind])this.select(false);
      this.updateStatus();
    });
    this.input.on('wheel', (_pointer, _objects, _dx, dy) => {
      if (!this.inBag && dy) this.zoom = Phaser.Math.Clamp(this.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
    });
    this.updateStatus();
    this.events.once('shutdown', () => { status.textContent = ''; });
  }

  drawProp(p){
    createProp(this,p);
  }

  hasCore(){ return this.units.some(p=>p.kind==='relay') }

  inspectMachine(p){
    if(!this.units.includes(p)||!machineKinds.includes(p.kind))return;
    if(!this.near(p,INTERACT_RANGE)){this.message('Подойди ближе к постройке');return}
    this.openMachine(p);
  }

  interact(key){
    if(this.openUnit){
      if(key==='Q'&&outputs.includes(this.openUnit.kind))rotateOutput(this.openUnit);
      else if(key==='C')take(this.openUnit, gameState);
      this.refreshPower();this.updateStatus();return;
    }
    if(key==='Q' && this.building){
      if(outputs.includes(this.building)){
        rotateOutput(this.ghost);
        this.dir=this.ghost.dir;this.portLane=this.ghost.portLane;
        paintEquipment(this.ghost);
      }else if(this.building==='crate'){
        this.dir=(this.dir+1)%4;this.select(this.building,true);
      }
      return;
    }
    const p=this.targetUnit();
    if(!p){this.message('Наведи курсор на постройку');return}
    if(Math.hypot(p.x+p.w/2-this.position.x,p.y+p.h/2-this.position.y)>BUILD_RANGE){
      this.message('Подойди ближе');return;
    }
    if(key==='Q' && outputs.includes(p.kind))rotateOutput(p);
    if(key==='V'){
      if(p.kind!=='furnace'||!depositResource(p,gameState,'ore',1)){this.message('Нужна руда и свободная плавильня');return}
    }
    if(key==='C'||key==='X'){
      if(key==='X'&&p.kind==='relay'&&this.phase==='wave'){this.message('Перенос ядра доступен между волнами');return}
      take(p, gameState);
      if(key==='X'){
        (this.savedHp??={})[p.kind]??=[];
        this.savedHp[p.kind].push(p.hp);
        this.stock[p.kind]++;
        this.removeUnit(p);
        this.message(items[p.kind][0]+' в рюкзаке');
      }else this.message('Груз перенесён в рюкзак');
    }
    this.refreshPower();
    this.updateStatus();
  }

  removeUnit(p){
    if(this.openUnit===p)this.toggleBag(false);
    this.units.splice(this.units.indexOf(p),1);
    this.props.splice(this.props.indexOf(p),1);invalidatePropIndex(this.props);
    p.view.destroy();
    p.marker.destroy();
    p.portMarker?.destroy();
  }

  damageNatural(p,time){
    if(!this.props.includes(p))return;
    const destroyed = damageNaturalResource(p, gameState);
    p.flashUntil=time+120;
    const center=project(p.x+p.w/2,p.y+p.h/2);
    const color=p.kind==='tree'?0xa95d72:p.kind==='crystal'?0xc16e8a:0x9a8182;
    const count=destroyed?12:5;
    for(let i=0;i<count;i++){
      const a=Math.random()*Math.PI*2,speed=12+Math.random()*42;
      this.debris.push({x:center.x,y:center.y-4,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed*.55,z:5+Math.random()*15,color,start:time});
    }
    if(destroyed){
      p.view.destroy();
      this.props.splice(this.props.indexOf(p),1);invalidatePropIndex(this.props);
      this.updateStatus();
    }
  }

  updateOreViews(){
    for(const p of this.oreCells){
      const alpha=p.reserve<=0?0:Math.min(1,.38+p.reserve/48*.62);
      if(p.view.alpha!==alpha)p.view.setAlpha(alpha);
    }
  }

  mine(continuing=null){
    if(this.mining||this.building||this.inBag)return;
    const p = selectMiningTarget(this.position, this.props, this.oreCells, this.units, this.surfaceMiningTarget(), continuing);
    if (continuing && !p) return;
    if(!p){this.message('Подойди к руде, камню или растению');return}
    const dx=p.x+p.w/2-this.position.x,dy=p.y+p.h/2-this.position.y;
    const dir=project(dx,dy),len=Math.hypot(dir.x,dir.y);
    this.facing=len?{x:dir.x/len,y:dir.y/len}:{x:0,y:1};
    this.mining={elapsed:1,target:p};
  }

  drawPlayer() {
    const aiming = this.equipped && !this.mining && this.time.now - (this.playerShotAt ?? -Infinity) < this.weapon.cooldown;
    placeActor(this.player, project(this.position.x, this.position.y), aiming ? this.shotFacing : this.facing, false, {
      equipment:this.mining?'drill':this.equipped?'carbine':null, aiming, mining: this.mining?.elapsed/MINE_DURATION, moving: this.walking, moveFacing: this.facing, time: this.time.now,
    });
  }

  update(time, delta) {
    if(this.inBag&&!this.openUnit){this.nextWaveAt+=delta;return}
    if(this.openUnit&&!this.near(this.openUnit,INTERACT_RANGE))this.toggleBag(false);
    if(!this.hasCore())this.nextWaveAt+=delta;
    const keys = this.keys;
    const direction = new Phaser.Math.Vector2(
      Number(keys.D.isDown || keys.RIGHT.isDown) - Number(keys.A.isDown || keys.LEFT.isDown),
      Number(keys.S.isDown || keys.DOWN.isDown) - Number(keys.W.isDown || keys.UP.isDown),
    );
    const moving = !this.inBag && direction.lengthSq() > 0;
    const { x, y } = this.position;
    if (moving) {
      direction.normalize();
      this.facing = { x: direction.x, y: direction.y };
      const groundDirection = unproject(direction.x, direction.y);
      moveActor(this.position, groundDirection, Math.min(delta, 50), (x, y) => canStand(x, y, this.props));
    }
    const walked = this.position.x !== x || this.position.y !== y;
    this.walking = walked;
    if(walked)this.mining=null;
    else if(this.mining){
      this.mining.elapsed+=delta;
      if(this.mining.elapsed>=MINE_DURATION){
        const target=this.mining.target;
        if(target.kind==='deposit')mineOre(target, gameState);
        else if(naturalResources[target.kind])this.damageNatural(target,time);
        this.mining=null;
        if(keys.F.isDown)this.mine(target);
        this.updateStatus();
      }
    }
    tick(this.units,Math.min(delta,100),this.oreCells);
    this.updateOreViews();
    const frame=Math.floor(time/33);
    if(frame!==this.frame){
      this.frame=frame;
      for(const p of this.units){
        p.frame=Math.floor(time/90);
        p.animTime=time;
        if(p.pulse)p.pulse--;
        paintEquipment(p);
      }
    }
    this.drawPlayer();
    this.updateCombat(time, delta);
    if(this.openUnit&&Math.floor(time/150)!==this.lastMachineUI){
      this.lastMachineUI=Math.floor(time/150);this.refreshUI();
    }

    const view = this.cameras.main;
    view.setZoom(Phaser.Math.Linear(view.zoom, this.zoom, 1 - Math.exp(-delta / 105)));
    this.drawCellPreview();
    this.doorLabel.setVisible(Phaser.Math.Distance.BetweenPoints(this.position, entrance) < 150);
    const doorX = project(entrance.x, entrance.y).x;
    this.doorLabel.x = doorX + (this.player.x > doorX + 45 ? -98 : 98);
    for (const prop of this.props) {
      if(prop.kind==='deposit'||prop.kind==='belt')continue;
      const behind = Math.abs(this.player.x - prop.view.x) < prop.halfWidth &&
        this.player.y < prop.front && this.player.y > prop.top;
      prop.view.setAlpha(time < prop.flashUntil ? 0.45 : behind ? 0.4 : 1);
      prop.marker?.setAlpha(prop.view.alpha);
    }
  }

  updateStatus(){
    status.textContent=!this.hasCore()?'Поставь ядро · 7':this.phase==='prepare'?
      'Волна '+(this.wave+1)+' через '+Math.max(0,Math.ceil((this.nextWaveAt-this.time.now)/1000))+' с · Пробел — начать':
      'Волна '+this.wave+'/'+WAVE_COUNT+' · Врагов '+this.enemies.length;
    this.refreshUI();
  }

  repair() {
    const messages = {
      'no-target': 'Подойди к ядру, буру или турели для ремонта',
      full: 'Постройка уже полностью исправна',
      'no-ore': 'Для ремонта нужно 2 руды',
      repaired: 'Постройка отремонтирована на 35 HP',
    };
    this.message(messages[repairNearest(this.position, this.units, gameState)]);
    this.updateStatus();
  }

  startWave() {
    this.wave += 1;
    this.phase = 'wave';
    this.enemies = createWave(this.wave).map(enemy => ({ ...enemy, view: this.add.graphics() }));
    this.notice = 'Существа атакуют! Защити ядро';
    this.updateStatus();
  }

  finish(result) {
    if(this.inBag)this.toggleBag(false);
    this.phase = result;
    this.enemies.forEach(enemy => enemy.view.destroy());
    this.enemies = [];
    this.notice = result === 'won' ? 'Победа! Все три волны отражены.' : 'Ядро уничтожено. Попробуй ещё раз.';
    this.updateStatus();
    const panel = document.getElementById('game-result');
    document.getElementById('result-text').textContent = this.notice;
    panel.hidden = false;
    this.scene.pause();
  }

  firePlayer(pointer) {
    const now = this.time.now;
    if(!this.equipped){this.message('H — экипировать карабин');return}
    if (this.phase === 'won' || this.phase === 'lost' || now < this.nextShot) return;
    const weapon = this.weapon;
    this.nextShot = now + weapon.cooldown;
    const target = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const candidates = [...this.enemies, ...this.props.filter(prop => naturalResources[prop.kind])];
    const { facing, round } = fireCarbine(this.position, target, candidates, weapon, now);
    this.playerShotAt = now;
    this.shotFacing = facing;
    if (!this.walking) this.facing = facing;
    this.rounds.push(round);
  }

  damageEnemy(enemy, time) {
    if (damageCreature(enemy, time)) {
      enemy.view.destroy();
      this.enemies.splice(this.enemies.indexOf(enemy), 1);
    }
  }

  updateCombat(time, delta) {
    if (this.hasCore() && this.phase === 'prepare' && time >= this.nextWaveAt) this.startWave();
    this.effects.clear();
    advanceRounds(this.rounds, time, (enemy, hitTime) => {
      if (this.enemies.includes(enemy)) this.damageEnemy(enemy, hitTime);
      else if(naturalResources[enemy.kind])this.damageNatural(enemy,hitTime);
    });
    drawRounds(this.effects, this.rounds, time);
    this.debris=this.debris.filter(p=>time-p.start<440);
    const brush=new PixelBrush(this.effects);
    for(const p of this.debris){
      const t=(time-p.start)/1000;
      const z=Math.max(0,p.z+38*t-170*t*t);
      brush.fillStyle(p.color,1-t/.45).fillRect(p.x+p.vx*t,p.y+p.vy*t-z,3.2,3.2);
    }
    for (const prop of this.props) {
      if (!items[prop.kind]) continue;
      const hp = prop.kind === 'relay' ? gameState.coreHealth : prop.hp;
      const max = prop.kind === 'relay' ? CORE_HEALTH : prop.maxHp;
      if (hp >= max) continue;
      const center = project(prop.x + prop.w / 2, prop.y + prop.h / 2);
      const y = prop.top - 11;
      this.effects.fillStyle(0x171b1a, 0.9).fillRect(center.x - 22, y, 44, 5);
      this.effects.fillStyle(0x94d5aa).fillRect(center.x - 22, y, 44 * Math.max(0, hp) / max, 5);
    }
    for (const enemy of [...this.enemies]) {
      const { dx, dy, moving, attack } = stepEnemy(enemy, this.position, this.units, this.props, time, delta);
      if (attack?.player) {
        const { health, respawn } = damagePlayer(this.health);
        this.health = health;
        this.playerFlashUntil = time + 200;
        if (respawn) {
          this.position = respawn;
          this.notice = 'Ты вернулся на базу';
        }
      } else if (attack?.building) {
        const outcome = damageBuilding(attack.building, gameState, time);
        if (outcome === 'lost') { this.finish('lost'); return; }
        if (outcome === 'destroyed') {
          this.removeUnit(attack.building);
          this.refreshPower();
          this.notice = 'Постройка уничтожена';
        }
      }
      if (attack) this.updateStatus();
      const p = project(enemy.x, enemy.y);
      placeActor(enemy.view, p, null, time < enemy.flashUntil, { time, impact:creatureImpact(enemy.flashUntil,time), direction: project(dx, dy), moving, attack:Math.max(0,1-(time-(enemy.attackAt-ATTACK_COOLDOWN))/260) });
      if(enemy.health<3){
        const barY = p.y - 21;
        this.effects.fillStyle(0x321f20).fillRect(p.x - 10, barY, 20, 2);
        this.effects.fillStyle(0xe4ae78).fillRect(p.x - 10, barY, 20 * enemy.health / 3, 2);
      }
    }
    this.player.setAlpha(time < (this.playerFlashUntil || 0) ? 0.45 : 1);
    for (const prop of this.props.filter(p => p.powered && p.kind === 'turret')) {
      const enemy = turretTarget(prop, this.enemies);
      if (!enemy) continue;
      const { angle, round } = fireTurret(prop, enemy, time);
      paintEquipment(prop, angle);
      if (round) this.rounds.push(round);
    }
    if (this.phase === 'wave' && this.enemies.length === 0) {
      if (this.wave === WAVE_COUNT) { this.finish('won'); return; }
      this.phase = 'prepare';
      this.nextWaveAt = time + NEXT_WAVE_DELAY;
      this.notice = 'Волна отражена. Ремонтируй и строй до следующей атаки';
    }
    if (Math.floor(time / 500) !== this.lastStatusTick) {
      this.lastStatusTick = Math.floor(time / 500);
      this.updateStatus();
    }
  }

}

