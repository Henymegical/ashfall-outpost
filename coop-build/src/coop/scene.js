import Phaser from 'phaser';
import { MOVE } from '../../../shared/protocol/index.js';
import { INTERACT_RANGE, MINE_DURATION } from '../../../shared/simulation/actions.js';
import { ATTACK_COOLDOWN } from '../../../shared/simulation/combat.js';
import { FACILITY } from '../../../shared/simulation/facility.js';
import { drillOre } from '../../../shared/simulation/factory.js';
import { STEP_MS } from '../../../shared/simulation/match.js';
import { footprint, project } from '../../../shared/simulation/projection.js';
import { CORE_HEALTH, createBag, createProps, HEIGHT, propId, WIDTH } from '../../../shared/simulation/world.js';
import { drawFacility, drawFacilityCreature } from '../facility.js';
import { drawBuildGrid, SurfaceView } from '../surface-view.js';
import { createProp, ground, paintEquipment, placeActor } from '../primitives.js';
import { drawRounds } from '../projectiles.js';
import { setupUI } from '../ui.js';
import { bindControls } from './controls.js';
import { Cave, caveMouth, caveEntry, drawCaveMouth } from '../../../src/cave.js';
import { surveyCave } from '../../../shared/simulation/cave-layout.js';
import { surveyCamp, trailBeacon, driftingDust } from '../../../src/atmosphere.js';

const el = id => document.getElementById(id);
const statusText = {
  connected: 'Комната подключена',
  reconnecting: 'Восстанавливаем соединение…',
  closed: 'Соединение закрыто',
};
const errors = {
  'out-of-range': 'Подойди ближе',
  'unknown-storage': 'Постройка больше недоступна',
  unavailable: 'Нет ресурса или свободного места',
  materials: 'Недостаточно материалов',
  'no-stock': 'Нет постройки в рюкзаке',
  'outside-grid': 'Выбери клетку внутри карты',
  'outside-map': 'За границей карты',
  'too-far': 'Слишком далеко',
  'no-ore': 'Нужна руда',
  occupied: 'Клетка занята',
  'player-blocking': 'На клетке стоит игрок',
  'no-target': 'Подойди к постройке',
  'no-output': 'У постройки нет настраиваемого выхода',
  'active-wave': 'Ядро можно переносить между волнами',
  'wave-unavailable': 'Волна ещё не доступна',
  'no-resource': 'Подойди к руде, камню или растению',
  'weapon-stowed': 'H — экипировать карабин',
  'wrong-zone': 'Действие недоступно в комплексе',
  full: 'Постройка уже исправна',
};
const actionMessages = {
  build: 'Постройка установлена',
  repair: 'Постройка отремонтирована',
  demolish: 'Постройка в рюкзаке',
  'start-wave': 'Существа атакуют! Защити ядро',
  scanner: 'Сканер улучшен',
};

function destroyProp(prop) {
  prop.view.destroy();
  prop.marker?.destroy();
  prop.portMarker?.destroy();
}

export class Coop extends SurfaceView {
  constructor() {
    super('Coop');
  }

  create() {
    document.body.classList.add('coop-mode');
    el('coop-panel').hidden = false;
    el('hud').hidden = true;
    this.connectionStatus = 'connecting';
    this.lastInput = '';
    this.commandId = 0;
    this.pending = new Map();
    this.dir = 2;
    this.portLane = 0;
    this.gridPreference = false;
    this.zoom = 1.5;
    this.notice = '';
    this.bag = { ...createBag(), coreHealth: CORE_HEALTH };
    this.keys = bindControls(this);
    setupUI(this, { bag: this.bag, dispatch: (...args) => this.sendAction(...args) });
    el('power').onclick = () => { this.sendAction('power-all'); el('power').blur(); };
    el('restart').onclick = () => this.sendAction('restart');
    this.blur = () => {
      this.lastInput = '';
      for (const key of Object.values(this.keys)) key.reset();
      this.session?.send({ type: MOVE, x: 0, y: 0 });
      if (this.canPlay() && this.zone === 'surface') this.sendAction('mine-stop');
    };
    window.addEventListener('blur', this.blur);
    this.events.once('shutdown', () => {
      this.ended = true;
      window.removeEventListener('blur', this.blur);
      this.session?.close();
      document.body.classList.remove('coop-mode');
      el('coop-panel').hidden = true;
    });
    this.connect();
  }

  async connect() {
    const params = new URLSearchParams(location.search);
    const local = params.get('coop') === 'local';
    const handlers = {
      onSnapshot: snapshot => {
        if (this.ended) return;
        this.snapshot = snapshot;
        this.snapshotAt = this.time.now;
        if (this.session) this.applySnapshot();
      },
      onStatus: status => {
        if (this.ended) return;
        this.connectionStatus = status;
        if (status !== 'connected') this.pending.clear();
        this.lastInput = '';
        el('coop-status').textContent = statusText[status];
        this.updateStatus();
      },
      onResult: result => {
        const action = this.pending.get(result.id);
        this.pending.delete(result.id);
        if (!action || this.ended || result.error === 'cooldown') return;
        if (!result.error && action.type === 'build' && action.fields.kind !== 'belt' && this.building === action.fields.kind) {
          this.select(false);
        }
        let message = errors[result.error] ?? (result.error ? 'Действие недоступно' : '');
        if (!result.error) {
          if (action.label) message = action.label(result.moved);
          else if (result.moved) message = `Перемещено: ${result.moved}`;
          else message = actionMessages[action.type] ?? '';
        }
        if (message) {
          if (this.inBag) el('modal-feedback').textContent = message;
          else this.message(message);
        }
      },
    };
    try {
      const session = local
        ? (await import('./local-session.js')).connectLocal(handlers)
        : await (await import('./colyseus-session.js')).connectColyseus({
            endpoint: import.meta.env.VITE_OUTPOST_SERVER || `${location.protocol}//${location.hostname}:2567`,
            roomId: params.get('room'),
            ...handlers,
          });
      if (this.ended) {
        await session.close();
        return;
      }
      this.session = session;
      handlers.onStatus('connected');
      if (this.snapshot) this.applySnapshot();
      if (local) el('coop-status').textContent = 'Локальная сессия';
      if (session.roomId) {
        const invite = new URL(location.href);
        invite.searchParams.set('room', session.roomId);
        el('coop-invite').value = invite.href;
        el('coop-invite-row').hidden = false;
        el('coop-invite').onclick = () => el('coop-invite').select();
      }
    } catch (error) {
      if (!this.ended) el('coop-status').textContent = `Не удалось подключиться. ${error.message}`;
    }
  }

  select(kind, force = false) {
    if (!this.grid || (kind && (!this.canPlay() || this.zone !== 'surface'))) return;
    if ((kind || this.inBag) && this.mining) this.sendAction('mine-cancel');
    super.select(kind, force);
  }

  canPlay() {
    return this.connectionStatus === 'connected' && this.position && !this.finished;
  }

  sendAction(type, fields = {}, label) {
    if (type !== 'restart' && !this.canPlay()) return;
    if (this.connectionStatus !== 'connected') return;
    if (this.pending.size >= 60) return;
    const id = ++this.commandId;
    this.pending.set(id, { type, fields, label });
    this.session.send({ type, id, ...fields });
  }

  switchZone(zone, epoch) {
    if (this.inBag) this.toggleBag(false);
    this.ghost = null;
    this.building = false;
    this.cameras.main.stopFollow();
    this.children.removeAll(true);
    this.epoch = epoch;
    this.zone = zone;
    this.lastInput = '';
    this.avatars = new Map();
    this.unitViews = new Map();
    this.enemyViews = new Map();
    this.staticProps = new Map();
    this.units = [];
    this.props = [];
    this.oreCells = [];
    this.cellPreview = this.add.graphics().setDepth(20000);
    this.effects = this.add.graphics().setDepth(20002);
    const surface = zone === 'surface';
    el('vitals').hidden = zone === 'cave';
    el('coop-panel').hidden = zone === 'cave';
    el('dock').hidden = !surface;
    el('right').hidden = !surface;
    if (surface) {
      ground(this, WIDTH, HEIGHT);
      surveyCamp(this);
      for(const [x,y] of [[1060,995],[982,943],[905,892],[830,840]])trailBeacon(this,x,y);
      this.caveMouth = { ...caveMouth };
      drawCaveMouth(this,this.caveMouth);
      const marker=project(caveEntry.x,caveEntry.y);
      this.caveLabel=this.add.text(marker.x,marker.y-64,'[E] Пещера',{
        fontFamily:'monospace',fontSize:'14px',color:'#b7ebd8',backgroundColor:'#1b2029',
      }).setDepth(20001).setOrigin(.5);
      this.grid = drawBuildGrid(this, this.gridPreference);
      for (const prop of createProps()) {
        createProp(this, prop);
        this.staticProps.set(propId(prop), prop);
        if (prop.kind === 'deposit') this.oreCells.push(prop);
      }
      const door = project(FACILITY.entrance.x, FACILITY.entrance.y);
      this.doorLabel = this.add.text(door.x, door.y - 28, '[E] Комплекс', {
        fontFamily: 'monospace', fontSize: '14px', color: '#ffc58f', backgroundColor: '#261b27',
      }).setDepth(20001).setOrigin(0.5);
    } else if(zone==='facility') {
      this.grid = this.add.graphics().setVisible(false);
      this.cover = drawFacility(this);
      this.creature = this.add.graphics();
    } else {
      this.grid = this.add.graphics().setVisible(false);
      this.caveSector=this.snapshot.cave.sector;
      this.caveLayout=surveyCave(this.snapshot.cave.sector);
      this.layout=this.caveLayout;
      if(this.mapSector!==this.caveSector){this.mapSector=this.caveSector;this.visitedCave=new Set();}
      this.expedition={kills:new Set([2,3,4,5,6]),visited:this.visitedCave,scanner:0};
      const active=new Set(this.snapshot.cave.veins.map(v=>v.id));
      this.depleted=new Set();
      for(const [row,line] of this.layout.grid.entries())for(const [col,cell] of line.entries())
        if(cell==='c' && !active.has(row*line.length+col))this.depleted.add(row*line.length+col);
      this.veins=[]; this.beacons=[]; this.vents=[]; this.enemies=[];
      Cave.prototype.drawTerrain.call(this);
      this.caveCreatures=new Map();
      this.caveText=this.add.text(16,16,'',{
        fontFamily:'monospace',fontSize:'15px',color:'#d9efed',
        backgroundColor:'#171824',padding:{x:9,y:7},
      }).setScrollFactor(0).setDepth(20001);
      this.radar=this.add.graphics().setScrollFactor(0).setDepth(20000);
      this.lastMapKey='';
    }
    this.dust=driftingDust(this,!surface);
    const corners = footprint(0, 0, surface ? WIDTH : zone==='cave' ? 36*64 : FACILITY.width, surface ? HEIGHT : zone==='cave' ? 28*64 : FACILITY.length);
    const xs = corners.map(point => point.x), ys = corners.map(point => point.y);
    this.cameras.main.setBackgroundColor(surface ? '#17111d' : '#18121f')
      .setBounds(Math.min(...xs), Math.min(...ys) - 145, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys) + 145);
  }

  applySnapshot() {
    const { snapshot } = this;
    const player = snapshot.players[this.session.playerId];
    if (!player) return;
    el('hud').hidden = false;
    this.position = player;
    if (player.zone !== this.zone || snapshot.epoch !== this.epoch) this.switchZone(player.zone, snapshot.epoch);
    if(player.zone==='cave' && snapshot.cave.sector!==this.caveSector){
      this.switchZone(player.zone,snapshot.epoch);
    }
    Object.assign(this.bag, snapshot.bag, { coreHealth: snapshot.coreHealth });
    Object.assign(this.stock, snapshot.stock);
    this.health = player.health;
    this.mining = player.miningKind ? { elapsed: player.miningElapsed, target: { kind: player.miningKind } } : null;
    if (this.zone === 'surface') this.applySurfaceSnapshot();
    if (this.building && !this.stock[this.building]) this.select(false);
    const finished = snapshot.phase === 'won' || snapshot.phase === 'lost';
    if (finished && !this.finished && this.inBag) this.toggleBag(false);
    this.finished = finished;
    el('game-result').hidden = !finished;
    if (finished) el('result-text').textContent = snapshot.phase === 'won'
      ? 'Победа! Все три волны отражены.' : 'Ядро уничтожено.';
    this.updateStatus();
  }

  applySurfaceSnapshot() {
    const { snapshot } = this;
    for (const [id, prop] of this.staticProps) {
      const state = snapshot.natural[id];
      if (state) Object.assign(prop, state);
      prop.view.setVisible(!state || state.hp > 0);
      if (prop.kind === 'deposit') {
        prop.reserve = snapshot.reserves[id];
        prop.view.setAlpha(prop.reserve ? 0.38 + prop.reserve / 48 * 0.62 : 0);
      }
    }
    for (const [id, building] of this.unitViews) {
      if (snapshot.units[id]) continue;
      if (building === this.openUnit) this.toggleBag(false);
      destroyProp(building);
      this.unitViews.delete(id);
    }
    for (const [id, state] of Object.entries(snapshot.units)) {
      let building = this.unitViews.get(id);
      if (!building) {
        building = { id, ...state };
        createProp(this, building);
        this.unitViews.set(id, building);
      }
      Object.assign(building, state);
      if (building.kind === 'drill') building.deposit = drillOre(building, this.oreCells);
    }
    this.units = [...this.unitViews.values()];
    this.props = [...this.staticProps.values()].filter(prop => prop.view.visible).concat(this.units);
    if (this.openUnit && !this.near(this.openUnit, INTERACT_RANGE)) this.toggleBag(false);
  }

  updateStatus() {
    if (!this.snapshot || !this.position) return;
    const { snapshot } = this;
    el('game-status').textContent = !snapshot.hasCore ? 'Поставь ядро · 7' : snapshot.phase === 'prepare'
      ? `Сектор ${snapshot.cave.sector} · Сигналы ${snapshot.cave.signals.length}/3 · Разведай пещеру`
      : `Волна ${snapshot.wave} · Врагов ${Object.keys(snapshot.enemies).length}`;
    el('coop-players').textContent = `Игроков: ${Object.values(snapshot.players).filter(player => player.connected).length}`;
    el('power').textContent = `${snapshot.online ? '● Сеть' : '○ Нет питания'} ${this.units.filter(unit => unit.powered).length}/${this.units.length}`;
    el('power').setAttribute('aria-pressed', String(snapshot.online));
    el('restart').disabled = this.connectionStatus !== 'connected';
    this.refreshUI();
  }

  drawAvatars(time, delta) {
    const players = Object.entries(this.snapshot.players).filter(([, player]) => player.zone === this.zone);
    const present = new Set(players.map(([id]) => id));
    for (const [id, view] of this.avatars) {
      if (!present.has(id)) { view.destroy(); this.avatars.delete(id); }
    }
    for (const [id, player] of players) {
      const foot = project(player.x, player.y);
      let view = this.avatars.get(id);
      if (!view) {
        view = this.add.graphics().setPosition(foot.x, foot.y);
        this.avatars.set(id, view);
        if (id === this.session.playerId) {
          this.cameras.main.centerOn(foot.x, foot.y).startFollow(view, false, 0.18, 0.18);
        }
      }
      const interpolation = 1 - Math.exp(-delta / 45);
      const aiming = !player.miningKind && player.aimUntil > this.snapshot.time;
      const facing = { x: player.facingX, y: player.facingY };
      placeActor(view, {
        x: Phaser.Math.Linear(view.x, foot.x, interpolation),
        y: Phaser.Math.Linear(view.y, foot.y, interpolation),
      }, aiming ? { x: player.aimX, y: player.aimY } : facing, false, {
        moving: player.moving, moveFacing: facing, time, aiming,
        mining: player.miningElapsed / MINE_DURATION,
        equipment: this.zone === 'facility' ? null : player.miningKind ? 'drill' : player.equipped ? 'carbine' : null,
      });
      view.setAlpha(!player.connected || player.flashUntil > this.snapshot.time ? 0.45 : 1);
    }
  }

  drawSurface(time, delta) {
    const { snapshot } = this;
    const playerView = this.avatars.get(this.session.playerId);
    this.effects.clear();
    for (const prop of this.props) {
      if (prop.kind === 'deposit' || prop.kind === 'belt') continue;
      const behind = Math.abs(playerView.x - prop.view.x) < prop.halfWidth &&
        playerView.y < prop.front && playerView.y > prop.top;
      prop.view.setAlpha(prop.flashUntil > snapshot.time ? 0.45 : behind ? 0.4 : 1);
    }
    for (const unit of this.units) {
      unit.animTime = time;
      unit.frame = Math.floor(time / 90);
      paintEquipment(unit, unit.aimAngle);
      unit.marker?.setAlpha(unit.view.alpha);
      const hp = unit.kind === 'relay' ? snapshot.coreHealth : unit.hp;
      const max = unit.kind === 'relay' ? CORE_HEALTH : unit.maxHp;
      if (hp < max) {
        this.effects.fillStyle(0x171b1a).fillRect(unit.view.x - 22, unit.top - 11, 44, 5);
        this.effects.fillStyle(0x94d5aa).fillRect(unit.view.x - 22, unit.top - 11, 44 * Math.max(0, hp) / max, 5);
      }
    }
    for (const [id, view] of this.enemyViews) {
      if (!snapshot.enemies[id]) { view.destroy(); this.enemyViews.delete(id); }
    }
    for (const [id, enemy] of Object.entries(snapshot.enemies)) {
      const target = project(enemy.x, enemy.y);
      if (!this.enemyViews.has(id)) this.enemyViews.set(id, this.add.graphics().setPosition(target.x, target.y));
      const view = this.enemyViews.get(id);
      const alpha = 1 - Math.exp(-delta / 45);
      const point = { x: Phaser.Math.Linear(view.x, target.x, alpha), y: Phaser.Math.Linear(view.y, target.y, alpha) };
      placeActor(view, point, null, enemy.flashUntil > snapshot.time, {
        time, moving: enemy.moving, direction: project(enemy.dx, enemy.dy),
        attack: Math.max(0, 1 - (snapshot.time - (enemy.attackAt - ATTACK_COOLDOWN)) / 260),
      });
      if (enemy.health < 3) {
        this.effects.fillStyle(0x321f20).fillRect(point.x - 10, point.y - 21, 20, 2);
        this.effects.fillStyle(0xe4ae78).fillRect(point.x - 10, point.y - 21, 20 * enemy.health / 3, 2);
      }
    }
    const rounds = Object.values(snapshot.rounds).map(round => ({
      ...round, origin: { x: round.x, y: round.y }, end: { x: round.endX, y: round.endY },
    }));
    const renderTime = snapshot.time + Phaser.Math.Clamp(time - this.snapshotAt, 0, STEP_MS);
    drawRounds(this.effects, rounds, renderTime);
    this.doorLabel.setVisible(Phaser.Math.Distance.BetweenPoints(this.position, FACILITY.entrance) < 150);
    this.caveLabel.setVisible(Phaser.Math.Distance.BetweenPoints(this.position, caveEntry) < 275);
    this.drawCellPreview();
  }

  update(time, delta) {
    if (!this.position || !this.session) return;
    const k = this.keys;
    const x = this.inBag ? 0 : Number(k.D.isDown || k.RIGHT.isDown) - Number(k.A.isDown || k.LEFT.isDown);
    const y = this.inBag ? 0 : Number(k.S.isDown || k.DOWN.isDown) - Number(k.W.isDown || k.UP.isDown);
    const input = `${x},${y}`;
    if (this.canPlay() && input !== this.lastInput) {
      this.session.send({ type: MOVE, x, y });
      this.lastInput = input;
    }
    this.drawAvatars(time, delta);
    if (this.zone === 'surface') this.drawSurface(time, delta);
    else if(this.zone==='facility') {
      drawFacilityCreature(this.creature, this.snapshot.time);
      const view = this.avatars.get(this.session.playerId);
      this.cover.setAlpha(view.y < this.cover.y && Math.abs(view.x - this.cover.x) < 110 ? 0.4 : 1);
    } else {
      this.drawCave(time);
    }
    const camera = this.cameras.main;
    camera.setZoom(Phaser.Math.Linear(camera.zoom, this.zoom, 1 - Math.exp(-delta / 105)));
    this.dust?.(time);
  }

  drawCave(time) {
    const cave=this.snapshot.cave;
    this.effects.clear();
    const living=new Set(cave.enemies.map(enemy=>enemy.id));
    for(const [id,view] of this.caveCreatures)if(!living.has(id)){view.destroy();this.caveCreatures.delete(id);}
    for(const enemy of cave.enemies){
      if(!this.caveCreatures.has(enemy.id))this.caveCreatures.set(enemy.id,this.add.graphics());
      const p=project(enemy.x,enemy.y);
      placeActor(this.caveCreatures.get(enemy.id),p,null,enemy.flash>this.snapshot.time,{
        time,moving:true,direction:project(enemy.headingX,enemy.headingY),attack:enemy.charge||enemy.windup?1:0,
      });
      if(enemy.charge && this.snapshot.time<enemy.charge){
        const end=project(enemy.x+enemy.headingX*90,enemy.y+enemy.headingY*90);
        this.effects.lineStyle(2,0xed9b75,.8).lineBetween(p.x,p.y,end.x,end.y);
      }
      if(enemy.windup){
        const end=project(enemy.x+enemy.aimX*80,enemy.y+enemy.aimY*80);
        this.effects.lineStyle(2,0xa6c88c,.7).lineBetween(p.x,p.y-9,end.x,end.y-9);
      }
    }
    const active=new Set(cave.veins.map(vein=>vein.id));
    for(const vein of this.veins){vein.view.setVisible(active.has(vein.id));vein.glow.setVisible(active.has(vein.id));}
    for(const vent of cave.vents){
      const p=project(vent.x,vent.y),phase=((this.snapshot.time+vent.offset)%4500)/4500,hot=phase>.72;
      this.effects.lineStyle(2,hot?0xe99c80:0xa2929d,.35+phase*.5).strokeEllipse(p.x,p.y,85,58);
      for(let i=0;i<8;i++){
        const t=(phase*3+i/8)%1;
        this.effects.fillStyle(hot?0xe99c80:0x83a1a0,(1-t)*(hot?.6:.18))
          .fillEllipse(p.x+Math.sin(i*9+t)*27,p.y-t*(hot?42:16),8+t*12,4+t*8);
      }
    }
    for(const spore of cave.spores){
      const p=project(spore.x,spore.y);
      this.effects.fillStyle(0xa6de95,.25).fillCircle(p.x,p.y-9,8);
      this.effects.fillStyle(0xc8ffc1).fillCircle(p.x,p.y-9,3);
    }
    for(const shot of cave.shots){
      this.effects.lineStyle(2,0xffd692,.8).lineBetween(shot.x,shot.y,shot.endX,shot.endY);
    }
    const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const samples=cave.samples[this.session.playerId]??[];
    let hint='Найди маяки · F — добыть · ЛКМ — стрелять';
    if(cave.veins.some(v=>near(v,this.position)<56))hint='F — добыть кристаллы';
    if(cave.beacons.some(v=>near(v,this.position)<57))hint='E — считать сигнал';
    if(near(this.layout.exit,this.position)<55)hint='E — вернуться на поверхность';
    if(this.mining)hint=`Добыча · ${Math.min(100,Math.floor(this.mining.elapsed/11))}%`;
    this.caveText.setText(`СЕКТОР ${cave.sector} · Здоровье ${this.health}\nСигналы ${samples.length}/3 · Кристаллы ${this.bag.crystal}\n${hint}`);
    const camera=this.cameras.main, z=1/camera.zoom;
    this.caveText.setScale(z).setPosition(camera.width/2+(16-camera.width/2)*z,camera.height/2+(16-camera.height/2)*z);
    this.samples=new Set([...cave.signals,...samples]);
    this.expedition.scanner=cave.scanner;
    Cave.prototype.drawMap.call(this);
    this.radar.setScale(z).setPosition(camera.width/2*(1-z),camera.height/2*(1-z));
  }
}
