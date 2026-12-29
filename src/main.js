import Phaser from 'phaser';
import { WIDTH, HEIGHT, CELL, SPAWN, RADIUS, createProps, canStand, gameState } from './world.js';
import { project, unproject, footprint } from './projection.js';
import { Facility } from './facility.js';
import { ground, createProp, paintEquipment, placeActor } from './primitives.js';
import { carbine, drawRounds, launchRound } from './projectiles.js';
import './style.css';

const entrance = { x: 1728, y: 744 };
const surfaceReturn = { x: 1728, y: 785 };
const COST = 5;
const DRILL_COST = 4;
const BUILD_RANGE = 190;
const MINE_RANGE = 88;
const status = document.getElementById('game-status');

class Planet extends Phaser.Scene {
  constructor() {
    super('Planet');
  }

  create({ returning, position, gridVisible } = {}) {
    this.props = createProps();
    this.position = { ...(position || (returning ? surfaceReturn : SPAWN)) };
    this.facing = { x: 0, y: 1 };
    this.weapon = carbine;
    this.playerShotAt = undefined;
    this.building = false;
    this.notice = 'Подойди к бирюзовой залежи и нажми F';
    ground(this, WIDTH, HEIGHT);
    this.grid = this.add.graphics().setDepth(-1).setVisible(false);
    this.grid.setVisible(Boolean(gridVisible));
    this.gridPreference = Boolean(gridVisible);
    this.grid.lineStyle(1, 0xc997ae, 0.22);
    for (let x = 0; x <= WIDTH; x += CELL) {
      const start = project(x, 0);
      const end = project(x, HEIGHT);
      this.grid.lineBetween(start.x, start.y, end.x, end.y);
    }
    for (let y = 0; y <= HEIGHT; y += CELL) {
      const start = project(0, y);
      const end = project(WIDTH, y);
      this.grid.lineBetween(start.x, start.y, end.x, end.y);
    }
    this.cellPreview = this.add.graphics().setDepth(20000);
    this.pointerInGame = false;
    this.input.on('pointermove', () => { this.pointerInGame = true; });
    this.input.on('gameout', () => { this.pointerInGame = false; });
    this.powered = false;
    this.props.forEach(prop => this.drawProp(prop));
    const power = document.getElementById('power');
    this.input.mouse.disableContextMenu();
    this.refreshPower = () => {
      const equipment = this.props.filter(prop => prop.powered !== undefined);
      const count = equipment.filter(prop => prop.powered).length;
      this.powered = count === equipment.length;
      power.textContent = this.powered ? 'Выключить все постройки' : 'Включить все постройки';
      power.setAttribute('aria-pressed', this.powered ? 'true' : count ? 'mixed' : 'false');
      power.title = `Работают ${count} из ${equipment.length}. ПКМ по постройке переключает её отдельно`;
    };
    power.onclick = () => {
      const enabled = !this.powered;
      for (const prop of this.props) this.setPower(prop, enabled);
      this.refreshPower();
      this.notice = enabled ? 'Все постройки включены' : 'Питание отключено. Буры и турели остановлены';
      this.updateStatus();
      power.blur();
    };
    this.refreshPower();
    this.events.on('pause', () => { power.hidden = true; });
    this.events.on('resume', () => { power.hidden = false; });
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
    this.nextWaveAt = this.time.now + 60000;
    this.waveText = '';
    this.effects = this.add.graphics().setDepth(20002);
    this.rounds = [];
    this.nextShot = 0;
    this.nextTurretShot = 0;

    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,G,R,E,F,B,N,ESC,SPACE');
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
    this.zoom = 1.12;
    camera.setZoom(this.zoom).centerOn(this.player.x, this.player.y);
    camera.startFollow(this.player, false);
    this.keys.R.on('down', () => {
      this.repair();
    });
    this.keys.E.on('down', (_, event) => {
      if (!event.repeat && Phaser.Math.Distance.BetweenPoints(this.position, entrance) < 70) {
        this.notice = 'Вернись на поверхность, чтобы продолжить оборону';
        this.scene.launch('Facility');
        this.scene.pause();
      }
    });
    this.keys.F.on('down', (_, event) => {
      if (event.repeat) return;
      const ore = this.props.find(prop => prop.kind === 'deposit');
      const distance = Phaser.Math.Distance.Between(this.position.x, this.position.y, Phaser.Math.Clamp(this.position.x, ore.x, ore.x + ore.w),
        Phaser.Math.Clamp(this.position.y, ore.y, ore.y + ore.h));
      if (distance > MINE_RANGE) {
        this.notice = 'Подойди ближе к месторождению';
      } else {
        gameState.ore += 1;
        this.notice = gameState.ore >= COST ? 'Руды достаточно. Нажми B и выбери клетку' : 'Добыто +1 руды. Нажимай F рядом с месторождением';
      }
      this.updateStatus();
    });
    this.keys.B.on('down', (_, event) => {
      if (event.repeat) return;
      this.building = this.building === 'turret' ? false : 'turret';
      this.grid.setVisible(this.gridPreference || this.building);
      this.notice = this.building ? 'Турель: свободная клетка рядом · ЛКМ поставить' : 'Строительство отменено';
      this.updateStatus();
    });
    this.keys.N.on('down', (_, event) => {
      if (event.repeat) return;
      this.building = this.building === 'drill' ? false : 'drill';
      this.grid.setVisible(this.gridPreference || this.building);
      this.notice = this.building ? 'Бур: выбери клетку с рудой · ЛКМ поставить' : 'Строительство отменено';
      this.updateStatus();
    });
    this.keys.SPACE.on('down', (_, event) => {
      if (!event.repeat && this.phase === 'prepare') this.startWave();
    });
    this.keys.ESC.on('down', () => {
      this.building = false;
      this.grid.setVisible(this.gridPreference);
      this.notice = 'Строительство отменено';
      this.updateStatus();
    });
    this.input.on('pointerdown', pointer => {
      if (!pointer.leftButtonDown()) return;
      if (!this.building) {
        this.firePlayer(pointer);
        return;
      }
      const cell = this.getCell(pointer);
      const reason = this.placementError(cell);
      if (reason) {
        this.notice = reason;
      } else {
        const kind = this.building;
        const prop = { ...cell, w: CELL, h: CELL, kind, hp: 100, maxHp: 100 };
        gameState.ore -= kind === 'drill' ? DRILL_COST : COST;
        (kind === 'drill' ? gameState.drills : gameState.turrets).push(prop);
        this.props.push(prop);
        this.drawProp(prop);
        this.refreshPower();
        this.building = false;
        this.grid.setVisible(this.gridPreference);
        this.notice = !this.powered ? 'Постройка готова. Включи питание справа вверху' : kind === 'drill' ? 'Бур добывает 1 руду каждые 4 секунды' : 'Турель построена и готова к обороне';
      }
      this.updateStatus();
    });
    this.input.on('wheel', (_pointer, _objects, _dx, dy) => {
      if (dy) this.zoom = Phaser.Math.Clamp(this.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
    });
    this.updateStatus();
    this.events.once('shutdown', () => { status.textContent = ''; });
  }

  setPower(prop, enabled) {
    if (!prop.view.input) return;
    if (prop.kind === 'drill' && enabled && !prop.powered) prop.nextOreAt = this.time.now + 4000;
    prop.powered = enabled;
    paintEquipment(prop);
  }

  drawProp(prop) {
    const view = createProp(this, prop);
    if (prop.kind === 'deposit') {
      prop.label = this.add.text(view.x, prop.front + 12, '[F] Руда', {
        fontFamily: 'monospace', fontSize: '13px', color: '#b7eee0', backgroundColor: '#222134',
        padding: { x: 4, y: 2 },
      }).setOrigin(0.5).setDepth(20001);
      return;
    }
    if (view.input) {
      this.setPower(prop, this.powered);
      view.on('pointerdown', pointer => {
        if (!pointer.rightButtonDown()) return;
        this.setPower(prop, !prop.powered);
        this.refreshPower();
        this.notice = prop.powered ? 'Постройка включена' : 'Постройка выключена';
        this.updateStatus();
      });
    }
  }

  drawPlayer() {
    const aiming = this.time.now - (this.playerShotAt ?? -Infinity) < this.weapon.cooldown;
    placeActor(this.player, project(this.position.x, this.position.y), aiming ? this.shotFacing : this.facing);
  }

  update(time, delta) {
    const keys = this.keys;
    const direction = new Phaser.Math.Vector2(
      Number(keys.D.isDown || keys.RIGHT.isDown) - Number(keys.A.isDown || keys.LEFT.isDown),
      Number(keys.S.isDown || keys.DOWN.isDown) - Number(keys.W.isDown || keys.UP.isDown),
    );
    const moving = direction.lengthSq() > 0;
    const { x, y } = this.position;
    if (moving) {
      direction.normalize();
      this.facing = { x: direction.x, y: direction.y };
      const groundDirection = unproject(direction.x, direction.y);
      const step = 245 * Math.min(delta, 50) / 1000;
      const nextX = x + groundDirection.x * step;
      const nextY = y + groundDirection.y * step;
      if (canStand(nextX, y, this.props)) this.position.x = nextX;
      if (canStand(this.position.x, nextY, this.props)) this.position.y = nextY;
    }
    const walked = this.position.x !== x || this.position.y !== y;
    this.walking = walked;
    this.drawPlayer();
    this.updateCombat(time, delta);

    const view = this.cameras.main;
    view.setZoom(Phaser.Math.Linear(view.zoom, this.zoom, 1 - Math.exp(-delta / 105)));
    this.drawCellPreview();
    this.doorLabel.setVisible(Phaser.Math.Distance.BetweenPoints(this.position, entrance) < 150);
    const doorX = project(entrance.x, entrance.y).x;
    this.doorLabel.x = doorX + (this.player.x > doorX + 45 ? -98 : 98);
    for (const prop of this.props) {
      if (prop.kind === 'deposit') {
        prop.label.setVisible(!this.building && (Math.abs(this.player.x - prop.label.x) > 50 || Math.abs(this.player.y - prop.label.y - 20) > 34));
        continue;
      }
      const behind = Math.abs(this.player.x - prop.view.x) < prop.halfWidth &&
        this.player.y < prop.front && this.player.y > prop.top;
      prop.view.setAlpha(time < prop.flashUntil ? 0.45 : behind ? 0.4 : 1);
      prop.marker?.setAlpha(prop.view.alpha);
    }
  }

  drawCellPreview() {
    this.cellPreview.clear();
    if ((!this.grid.visible && !this.building) || !this.pointerInGame) return;
    const cell = this.getCell(this.input.activePointer);
    if (!cell) return;
    const { x, y } = cell;
    const color = this.placementError(cell) ? 0xf2a979 : 0xb9e8d2;
    const points = footprint(x, y, CELL, CELL);
    this.cellPreview.fillStyle(color, 0.2).fillPoints(points, true);
    this.cellPreview.lineStyle(2, color, 0.9).strokePoints(points, true);
  }

  getCell(pointer) {
    const camera = this.cameras.main;
    const screen = camera.getWorldPoint(pointer.x, pointer.y);
    const world = unproject(screen.x, screen.y);
    const x = Math.floor(world.x / CELL) * CELL;
    const y = Math.floor(world.y / CELL) * CELL;
    if (x < 0 || y < 0 || x + CELL > WIDTH || y + CELL > HEIGHT) return null;
    return { x, y };
  }

  placementError(cell) {
    if (!cell) return 'Выбери клетку внутри карты';
    const { x, y } = cell;
    const drill = this.building === 'drill';
    if (gameState.ore < (drill ? DRILL_COST : COST)) return drill ? 'Нужно 4 руды для бура' : 'Нужно 5 руды для турели';
    if (Phaser.Math.Distance.Between(this.position.x, this.position.y, x + CELL / 2, y + CELL / 2) > BUILD_RANGE) return 'Слишком далеко — подойди ближе';
    const deposit = this.props.find(p => p.kind === 'deposit');
    const overDeposit = x >= deposit.x && x + CELL <= deposit.x + deposit.w &&
                        y >= deposit.y && y + CELL <= deposit.y + deposit.h;
    if (drill && !overDeposit) return 'Бур нужно поставить на месторождение';
    const occupied = this.props.some(p => !(drill && p.kind === 'deposit') && p.x < x + CELL && p.x + p.w > x &&
                                         p.y < y + CELL && p.y + p.h > y);
    if (occupied) return 'Клетка занята';
    const nearestX = Phaser.Math.Clamp(this.position.x, x, x + CELL);
    const nearestY = Phaser.Math.Clamp(this.position.y, y, y + CELL);
    if ((this.position.x - nearestX) ** 2 + (this.position.y - nearestY) ** 2 < RADIUS ** 2) return 'Персонаж занимает эту клетку';
    return '';
  }

  updateStatus() {
    const wave = this.phase === 'prepare' ? `Подготовка: ${Math.max(0, Math.ceil((this.nextWaveAt - this.time.now) / 1000))} сек · Пробел — начать` : `Волна ${this.wave}/3 · Врагов: ${this.enemies.length}`;
    status.textContent = `Здоровье: ${this.health} · Ядро: ${gameState.coreHealth}/150 · Руда: ${gameState.ore}\n${wave}\n${this.notice}`;
  }

  repair() {
    const candidates = this.props.filter(p => p.kind === 'turret' || p.kind === 'drill' || p.kind === 'relay');
    const target = candidates.filter(p => Phaser.Math.Distance.Between(this.position.x, this.position.y, p.x + p.w / 2, p.y + p.h / 2) < 120)
      .sort((a, b) => Phaser.Math.Distance.Between(this.position.x, this.position.y, a.x + a.w / 2, a.y + a.h / 2) - Phaser.Math.Distance.Between(this.position.x, this.position.y, b.x + b.w / 2, b.y + b.h / 2))[0];
    if (!target) this.notice = 'Подойди к ядру, буру или турели для ремонта';
    else if ((target.kind === 'relay' ? gameState.coreHealth : target.hp) >= (target.kind === 'relay' ? 150 : target.maxHp)) this.notice = 'Постройка уже полностью исправна';
    else if (gameState.ore < 2) this.notice = 'Для ремонта нужно 2 руды';
    else {
      gameState.ore -= 2;
      if (target.kind === 'relay') gameState.coreHealth = Math.min(150, gameState.coreHealth + 35);
      else target.hp = Math.min(target.maxHp, target.hp + 35);
      this.notice = 'Постройка отремонтирована на 35 HP';
    }
    this.updateStatus();
  }

  startWave() {
    this.wave += 1;
    this.phase = 'wave';
    const spawnPositions = [{ x: 1430, y: 1210 }, { x: 1500, y: 1100 }, { x: 1500, y: 1300 }, { x: 1390, y: 1310 }];
    this.enemies = spawnPositions.slice(0, this.wave + 1).map(p => ({
      ...p, health: 3, attackAt: 0, flashUntil: 0, view: this.add.graphics(),
    }));
    this.notice = 'Существа атакуют! Защити ядро';
    this.updateStatus();
  }

  finish(result) {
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
    if (this.phase === 'won' || this.phase === 'lost' || now < this.nextShot) return;
    const weapon = this.weapon;
    this.nextShot = now + weapon.cooldown;
    const foot = project(this.position.x, this.position.y);
    const origin = { x: foot.x, y: foot.y - 13 };
    const target = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const angle = Math.atan2(target.y - origin.y, target.x - origin.x);
    this.playerShotAt = now;
    this.shotFacing = { x: Math.cos(angle), y: Math.sin(angle) };
    if (!this.walking) this.facing = this.shotFacing;
    const end = { x: origin.x + Math.cos(angle) * weapon.range, y: origin.y + Math.sin(angle) * weapon.range };
    let hit = null;
    let nearest = Infinity;
    for (const enemy of this.enemies) {
      const p = project(enemy.x, enemy.y);
      p.y -= 13;
      const vx = end.x - origin.x, vy = end.y - origin.y;
      const t = Phaser.Math.Clamp(((p.x - origin.x) * vx + (p.y - origin.y) * vy) / (vx * vx + vy * vy), 0, 1);
      if (Phaser.Math.Distance.Between(p.x, p.y, origin.x + vx * t, origin.y + vy * t) < 22 && t < nearest) {
        nearest = t;
        hit = enemy;
      }
    }
    if (hit) {
      const p = project(hit.x, hit.y);
      end.x = p.x;
      end.y = p.y - 13;
    }
    const muzzle = { x: origin.x + 22 * this.shotFacing.x, y: origin.y + 22 * this.shotFacing.y };
    this.rounds.push(launchRound(muzzle, end, now, 'player', hit));
  }

  damageEnemy(enemy, time) {
    enemy.health -= 1;
    enemy.flashUntil = time + 160;
    if (enemy.health <= 0) {
      enemy.view.destroy();
      this.enemies.splice(this.enemies.indexOf(enemy), 1);
    }
  }

  updateCombat(time, delta) {
    if (this.phase === 'prepare' && time >= this.nextWaveAt) this.startWave();
    for (const drill of gameState.drills) {
      if (!drill.powered || time < drill.nextOreAt) continue;
      gameState.ore++;
      drill.nextOreAt = time + 4000;
      this.updateStatus();
    }
    this.effects.clear();
    drawRounds(this.effects, this.rounds, time, (enemy, hitTime) => {
      if (this.enemies.includes(enemy)) this.damageEnemy(enemy, hitTime);
    });
    for (const prop of this.props) {
      if (!['relay', 'turret', 'drill'].includes(prop.kind)) continue;
      const hp = prop.kind === 'relay' ? gameState.coreHealth : prop.hp;
      const max = prop.kind === 'relay' ? 150 : prop.maxHp;
      const center = project(prop.x + prop.w / 2, prop.y + prop.h / 2);
      const y = prop.top - 11;
      this.effects.fillStyle(0x171b1a, 0.9).fillRect(center.x - 22, y, 44, 5);
      this.effects.fillStyle(0x94d5aa).fillRect(center.x - 22, y, 44 * Math.max(0, hp) / max, 5);
    }
    const step = 75 * Math.min(delta, 50) / 1000;
    for (const enemy of [...this.enemies]) {
      const playerDistance = Phaser.Math.Distance.Between(enemy.x, enemy.y, this.position.x, this.position.y);
      const buildings = this.props.filter(p => ['relay', 'turret', 'drill'].includes(p.kind));
      const building = buildings.reduce((best, p) => {
        const distance = Phaser.Math.Distance.Between(enemy.x, enemy.y, p.x + p.w / 2, p.y + p.h / 2);
        return !best || distance < best.distance ? { prop: p, distance } : best;
      }, null);
      const target = playerDistance < 100 ? this.position : { x: building.prop.x + building.prop.w / 2, y: building.prop.y + building.prop.h / 2 };
      const dx = target.x - enemy.x, dy = target.y - enemy.y;
      const distance = Math.hypot(dx, dy);
      const attackDistance = target === this.position ? 36 : Math.max(building.prop.w, building.prop.h) / 2 + 23;
      if (distance > attackDistance) {
        const amount = Math.min(step, distance - attackDistance);
        const collisionProps = this.props.filter(p => p !== building.prop && !(building.prop.kind === 'drill' && p.kind === 'deposit'));
        const directions = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];
        for (const angle of directions) {
          const vx = (dx * Math.cos(angle) - dy * Math.sin(angle)) / distance * amount;
          const vy = (dx * Math.sin(angle) + dy * Math.cos(angle)) / distance * amount;
          if (canStand(enemy.x + vx, enemy.y + vy, collisionProps)) {
            enemy.x += vx;
            enemy.y += vy;
            break;
          }
        }
      } else if (time >= enemy.attackAt) {
        enemy.attackAt = time + 1200;
        if (target === this.position) {
          this.health = Math.max(0, this.health - 10);
          this.playerFlashUntil = time + 200;
          if (!this.health) { this.health = 100; this.position = { ...SPAWN }; this.notice = 'Ты вернулся на базу'; }
        } else if (building.prop.kind === 'relay') {
          gameState.coreHealth = Math.max(0, gameState.coreHealth - 10);
          if (!gameState.coreHealth) { this.finish('lost'); return; }
        } else {
          building.prop.hp -= 10;
          building.prop.flashUntil = time + 200;
          if (building.prop.hp <= 0) {
            const collection = building.prop.kind === 'drill' ? gameState.drills : gameState.turrets;
            collection.splice(collection.indexOf(building.prop), 1);
            this.props.splice(this.props.indexOf(building.prop), 1);
            building.prop.marker.destroy();
            building.prop.view.destroy();
            this.refreshPower();
            this.notice = 'Постройка уничтожена';
          }
        }
        this.updateStatus();
      }
      const p = project(enemy.x, enemy.y);
      placeActor(enemy.view, p, null, time < enemy.flashUntil);
      const barY = p.y - 41;
      this.effects.fillStyle(0x321f20).fillRect(p.x - 18, barY, 36, 4);
      this.effects.fillStyle(0xe4ae78).fillRect(p.x - 18, barY, 36 * enemy.health / 3, 4);
    }
    this.player.setAlpha(time < (this.playerFlashUntil || 0) ? 0.45 : 1);
    for (const prop of this.props.filter(p => p.powered && p.kind === 'turret')) {
      const enemy = this.enemies.find(e => Phaser.Math.Distance.Between(prop.x + CELL / 2, prop.y + CELL / 2, e.x, e.y) < 300);
      if (!enemy) continue;
      const end = project(enemy.x, enemy.y);
      end.y -= 13;
      const angle = Math.atan2(end.y - prop.marker.y, end.x - prop.marker.x);
      paintEquipment(prop, angle);
      if (time >= (prop.nextShot || 0)) {
        prop.nextShot = time + 850;
        const origin = { x: prop.marker.x + 27 * Math.cos(angle), y: prop.marker.y + 27 * Math.sin(angle) };
        this.rounds.push(launchRound(origin, end, time, 'turret', enemy));
      }
    }
    if (this.phase === 'wave' && this.enemies.length === 0) {
      if (this.wave === 3) { this.finish('won'); return; }
      this.phase = 'prepare';
      this.nextWaveAt = time + 30000;
      this.notice = 'Волна отражена. Ремонтируй и строй до следующей атаки';
    }
    if (Math.floor(time / 500) !== this.lastStatusTick) {
      this.lastStatusTick = Math.floor(time / 500);
      this.updateStatus();
    }
  }

}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  antialias: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [Planet, Facility],
});

document.getElementById('restart').addEventListener('click', () => location.reload());
