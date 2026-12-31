import {legacyPassageEnabled} from '../../../src/navigation-mode.js';
import {nearbyRecoverableCargo} from '../../../shared/simulation/surface-transport.js';
import {prepareCaveExcavation} from '../../../src/cave-excavation-worker-client.js';
import {caveMiningAim,caveMineTarget} from '../../../shared/simulation/cave-excavation.js';
import {roomEvents,nearbyRoomEvent,roomEventFeedback} from '../../../shared/simulation/cave-events.js';
import {nearbyFieldFind} from '../../../shared/simulation/frontier-find.js';
import {chooseCavePassage} from '../../../shared/simulation/cave-sector.js';
import {sampleSite,SAMPLE_RANGE} from '../../../shared/simulation/expedition.js';
import {isPrimaryPress,isSecondaryPress} from '../../../src/fire-input.js';
import Phaser from 'phaser';
import { INTERACT_RANGE } from '../../../shared/simulation/actions.js';
import { canEnterSurfaceCave } from '../../../shared/simulation/cave.js';
import { outputs, rotateOutput, slots } from '../../../shared/simulation/factory.js';
import { machineResources } from '../../../shared/simulation/inventory.js';
import { inspectionTarget, isInspectableBuilding } from '../../../src/ui-model.js';
import { propId } from '../../../shared/simulation/world.js';

const shortcutKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT','NINE','ZERO'];

export function bindControls(scene) {
  const keys = scene.input.keyboard.addKeys([
    'W', 'A', 'S', 'D', 'UP', 'LEFT', 'DOWN', 'RIGHT', 'G', 'R', 'T', 'F', 'B', 'N',
    'ESC', 'SPACE', 'I', 'X', 'Z', 'C', 'V', 'H', 'J','K', ...shortcutKeys,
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
    if (!scene.canPlay() || event.repeat || event.target?.closest?.('input,textarea,[contenteditable=true]')) return;
    if (scene.inBag && !['I', 'ESC'].includes(key) && !(scene.openUnit && ['T', 'Z', 'C'].includes(key)) && !(scene.openUnit?.kind==='relay'&&key==='J')) return;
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
  bind('K',()=>send('medgel-use'));
  bind('F', () => {
    if (scene.building) return;
    if(scene.zone==='cave'){const pointer=scene.input.activePointer,screen=scene.cameras.main.getWorldPoint(pointer.x,pointer.y);const at=scene.motion.position??scene.position,targetId=caveMiningAim(scene.layout,scene.snapshot.cave.veins,at,screen),target=caveMineTarget(scene.layout,scene.snapshot.cave.veins,at,targetId);if(target?.excavation)prepareCaveExcavation(scene,target.id);return send('mine',{targetId});}
    if(!surface())return;
    const prop = scene.pointerInGame && scene.surfaceMiningTarget();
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
    const visiblePosition=scene.motion.position??scene.position;
    if(scene.zone==='cave') {
      if(chooseCavePassage(scene.caveLayout,visiblePosition,scene.snapshot.cave.expedition))return legacyPassageEnabled()?send('cave-door'):scene.message('Иди по открытому склону');
      const site=sampleSite(scene.caveLayout);
      if(scene.snapshot.cave.expedition?.stage==='available'&&site&&Phaser.Math.Distance.BetweenPoints(visiblePosition,site)<SAMPLE_RANGE)return send('sample-claim');
      const event=nearbyRoomEvent(roomEvents(scene.caveLayout,new Set(scene.snapshot.cave.roomEventClaims??[]),scene.snapshot.cave.veins),visiblePosition);
      if(event)return scene.sendAction('room-event',{targetId:event.id},result=>roomEventFeedback(event,result));
      return;
    }
    if(surface() && canEnterSurfaceCave(visiblePosition,scene.caveMouth))return legacyPassageEnabled()?send('cave-door'):scene.message('Подойди к склону и иди вниз');
    if (!surface()) return;
    const cargo=nearbyRecoverableCargo(scene.snapshot.surfaceTransport,visiblePosition);if(cargo)return send('dock-recover',{targetId:cargo.id});
    const find=nearbyFieldFind(scene.snapshot.cave.surfaceFinds,scene.motion?.position??scene.position);
    if(find)return scene.sendAction('field-collect',{targetId:find.id},moved=>find.name+' · +'+moved);
    const building=inspectionTarget(scene.position,scene.units,target(),INTERACT_RANGE);
    if(building)inspect(building);
    else scene.message('Подойди к постройке · T — открыть');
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
    if (building&&machineResources(building).length) collect(building);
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
      if (isInspectableBuilding(building) && !pointer.event?.shiftKey) inspect(building);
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
