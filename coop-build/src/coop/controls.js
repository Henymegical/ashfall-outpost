import {chooseCavePassage} from '../../../shared/simulation/cave-sector.js';
import {sampleSite,SAMPLE_RANGE} from '../../../shared/simulation/expedition.js';
import {isPrimaryPress,isSecondaryPress} from '../../../src/fire-input.js';
import Phaser from 'phaser';
import { INTERACT_RANGE } from '../../../shared/simulation/actions.js';
import { canEnterSurfaceCave } from '../../../shared/simulation/cave.js';
import { outputs, rotateOutput, slots } from '../../../shared/simulation/factory.js';
import { machineKinds } from '../../../shared/simulation/inventory.js';
import { propId } from '../../../shared/simulation/world.js';

const shortcutKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT','NINE','ZERO'];

export function bindControls(scene) {
  const keys = scene.input.keyboard.addKeys([
    'W', 'A', 'S', 'D', 'UP', 'LEFT', 'DOWN', 'RIGHT', 'G', 'R', 'T', 'F', 'B', 'N',
    'ESC', 'SPACE', 'I', 'X', 'Z', 'C', 'V', 'H', 'J', ...shortcutKeys,
  ].join(','));
  scene.input.keyboard.addCapture(['UP', 'LEFT', 'DOWN', 'RIGHT']);
  scene.input.mouse.disableContextMenu();
  const surface = () => scene.zone === 'surface';
  const send = (type, fields) => scene.sendAction(type, fields);
  const target = () => scene.pointerInGame ? scene.targetUnit() : null;
  const inspect = building => {
    if (scene.near(building, INTERACT_RANGE)) scene.openMachine(building);
    else scene.message('Подойди ближе к постройке');
  };
  const bind = (key, action) => keys[key].on('down', (_, event) => {
    if (!scene.canPlay() || event.repeat) return;
    if (scene.inBag && !['I', 'ESC'].includes(key) && !(scene.openUnit && ['T', 'Z', 'C'].includes(key))) return;
    action();
  });
  const control = (key, action) => bind(key, () => { if (surface()) action(); });
  const collect = building => send('transfer', { unitId: building.id, direction: 'withdraw', resource: 'all', quantity: null });

  control('I', () => scene.toggleBag());
  bind('ESC', () => scene.inBag ? scene.toggleBag(false) : scene.select(false));
  bind('R', () => send(surface() ? 'repair' : 'facility-reset'));
  control('SPACE', () => send('start-wave'));
  control('J', () => send('scanner'));
  bind('H', () => send('equip'));
  bind('F', () => {
    if (scene.building) return;
    if(scene.zone==='cave')return send('mine',{targetId:null});
    if(!surface())return;
    const prop = scene.pointerInGame && scene.naturalTarget();
    send('mine', { targetId: prop ? propId(prop) : null });
  });
  keys.F.on('up', () => { if (scene.canPlay() && surface()) send('mine-stop'); });
  control('B', () => scene.select('turret'));
  control('N', () => scene.select('drill'));
  shortcutKeys.forEach((key, index) => control(key, () => scene.select(slots[index])));
  control('G', () => {
    scene.gridPreference = !scene.gridPreference;
    scene.grid.setVisible(scene.gridPreference || Boolean(scene.building));
  });
  bind('T', () => {
    if (scene.openUnit) return scene.toggleBag(false);
    if(scene.zone==='cave') {
      if(chooseCavePassage(scene.caveLayout,scene.position,scene.snapshot.cave.expedition))return send('cave-door');
      const site=sampleSite(scene.caveLayout);
      if(scene.snapshot.cave.expedition?.stage==='available'&&site&&Phaser.Math.Distance.BetweenPoints(scene.position,site)<SAMPLE_RANGE)return send('sample-claim');
      return;
    }
    if(surface() && canEnterSurfaceCave(scene.position,scene.caveMouth))return send('cave-door');
    if (!surface()) return;
    const hovered = target();
    if (hovered && machineKinds.includes(hovered.kind)) return inspect(hovered);
    const candidates = scene.units.filter(unit => machineKinds.includes(unit.kind) && scene.near(unit, INTERACT_RANGE));
    candidates.sort((a, b) => Phaser.Math.Distance.Between(scene.position.x, scene.position.y, a.x + a.w / 2, a.y + a.h / 2) -
      Phaser.Math.Distance.Between(scene.position.x, scene.position.y, b.x + b.w / 2, b.y + b.h / 2));
    if (candidates.length) inspect(candidates[0]);
    else scene.message('Подойди к буру, печи или складу');
  });
  control('Z', () => {
    if (scene.building) {
      if (outputs.includes(scene.building)) {
        rotateOutput(scene.ghost);
        scene.dir = scene.ghost.dir;
        scene.portLane = scene.ghost.portLane;
      } else if (scene.building === 'crate') {
        scene.dir = (scene.dir + 1) % 4;
        scene.select(scene.building, true);
      }
    } else {
      const building = scene.openUnit ?? target();
      if (building && outputs.includes(building.kind)) send('rotate', { unitId: building.id });
    }
  });
  control('C', () => {
    const building = scene.openUnit ?? target();
    if (building) collect(building);
  });
  control('X', () => {
    const building = target();
    if (building) send('demolish', { unitId: building.id });
  });
  control('V', () => {
    const building = target();
    if (building?.kind === 'furnace') {
      send('transfer', { unitId: building.id, direction: 'deposit', resource: 'ore', quantity: 1 });
    }
  });

  scene.input.on('pointermove', () => { scene.pointerInGame = true; });
  scene.input.on('gameout', () => { scene.pointerInGame = false; });
  scene.input.on('wheel', (_pointer, _objects, _dx, dy) => {
    if (!scene.inBag) scene.zoom = Phaser.Math.Clamp(scene.zoom - Math.sign(dy) * 0.12, 0.75, 1.65);
  });
  scene.input.on('pointerdown', pointer => {
    if ((!surface() && scene.zone!=='cave') || !scene.canPlay() || scene.inBag) return;
    if(scene.zone==='cave'){
      if(isPrimaryPress(pointer)){
        const point=scene.cameras.main.getWorldPoint(pointer.x,pointer.y);
        send('fire',{x:point.x,y:point.y});
      }
      return;
    }
    if (isSecondaryPress(pointer)) {
      if (scene.building) return scene.select(false);
      const building = scene.targetUnit();
      if (!building) return;
      if (machineKinds.includes(building.kind) && !pointer.event?.shiftKey) inspect(building);
      else send('power', { unitId: building.id });
    } else if (isPrimaryPress(pointer)) {
      if (scene.building) {
        const cell = scene.getCell(pointer);
        const reason = scene.placementError(cell);
        if (reason) return scene.message(reason);
        send('build', { ...cell, kind: scene.building, dir: scene.dir, portLane: scene.portLane });
      } else {
        const point = scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
        send('fire', { x: point.x, y: point.y });
      }
    }
  });
  return keys;
}
