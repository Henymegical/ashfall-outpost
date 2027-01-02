import Phaser from 'phaser';
import {attachVolumePlanet} from './volume-planet-adapter.js';
import {setupUI} from './ui.js';
import {setupFogToggle} from './fog-settings.js';
import {selectWorld} from './save-world.js';
import {registerPropIndex} from '../shared/simulation/prop-index.js';
import {VOLUME_GRID_SPAWN} from '../shared/simulation/volume-grid.js';
import {createVolumeProgramme} from '../shared/simulation/volume-programme.js';
import {createGear} from '../shared/simulation/expedition-gear.js';
import {gameState} from './world.js';
import {slots,unit} from './factory.js';
import {createProp,paintEquipment} from './primitives.js';
import {isInspectableBuilding} from './ui-model.js';
import {isPrimaryPress,isSecondaryPress} from './fire-input.js';
import {createDiscreteKeyGate} from './discrete-key-input.js';
import {cameraSettings} from './projection.js';
import {summarizeFrames} from './frame-metrics.js';
import './style.css';
import './exostratum-terminal.css';

const gameVersionLabel=document.getElementById('game-version');
const hostedBuildCommit=document.querySelector('meta[name=exostratum-build-commit]')?.content;
const gameCommit=/^[a-f0-9]{40}$/.test(hostedBuildCommit??'')?hostedBuildCommit.slice(0,7):__EXOSTRATUM_COMMIT__;
if(gameVersionLabel)gameVersionLabel.textContent=__EXOSTRATUM_VERSION__+' · '+gameCommit;
const BUILD_RANGE=280,INTERACT_RANGE=112;
const status=document.getElementById('game-status');

// One playable scene. Planet coordinates, physical world, inventory, mining,
// machines, enemies and persistence are owned by the shared volume session;
// the scene supplies the input and authored visual elements only.
class Planet extends Phaser.Scene {
 constructor(){super('Planet');}
 create(){
  const {seed,campaignSelection}=selectWorld();
  this.seed=seed;this.campaignSelection=campaignSelection;this.volumeMode=true;this.surfaceRelief=true;this.viewAngle=cameraSettings.yaw;
  this.props=[];this.units=[];this.oreCells=[];registerPropIndex(this.props);
  this.gear=createGear();this.research={volume:createVolumeProgramme()};
  this.position={...VOLUME_GRID_SPAWN};this.facing={x:1,y:0};this.health=100;this.equipped=true;this.building=false;this.notice='';this.dir=2;this.portLane=0;this.powerOverride=false;this.online=false;this.phase='prepare';this.wave=0;this.threatLevel=0;
  this.grid=this.add.graphics().setDepth(-1).setVisible(false);this.gridPreference=false;this.cellPreview=this.add.graphics().setDepth(20000);this.player=this.add.graphics();
  this.effects=this.add.graphics().setDepth(20002);
  this.pointerInGame=false;this.input.mouse.disableContextMenu();
  this.input.on('pointermove',()=>{this.pointerInGame=true;});this.input.on('gameout',()=>{this.pointerInGame=false;});
  this.keys=this.input.keyboard.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT,G,R,L,Y,T,F,B,N,P,O,ESC,SPACE,SHIFT,I,X,Z,C,V,H,K,ONE,TWO,THREE,FOUR,FIVE,SIX,SEVEN,EIGHT,NINE,ZERO');
  this.input.keyboard.addCapture(['UP','LEFT','DOWN','RIGHT']);
  this.refreshPower=()=>{};this.saveProgress=()=>{};
  setupUI(this,{bag:gameState,dispatch:(type,fields,label)=>this.volumePlanet?.dispatch?.(type,fields,label)});
  this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
  this.keyActionGate=createDiscreteKeyGate();
  const bind=(key,fn)=>this.keys[key].on('down',(_,event)=>{
   if(!this.keyActionGate(event)||(this.volumePlanet?.menuOpen&&key!=='ESC')||(event.target?.closest?.('input,textarea,[contenteditable=true]'))||(this.inBag&&!['I','ESC'].includes(key)&&!(this.openUnit&&['T','R','Z','C'].includes(key))))return;fn();
  });
  bind('I',()=>this.toggleBag());
  bind('ESC',()=>{if(this.volumePlanet?.menuOpen){this.volumePlanet.closePauseMenu?.();return;}if(this.inBag){this.toggleBag(false);return;}if(this.building||this.volumePlanet?.levelMode||this.volumePlanet?.headPlacement){this.select(false);return;}this.volumePlanet?.togglePauseMenu?.();});
  bind('R',()=>this.interact?.('R'));bind('L',()=>this.repair?.());bind('Y',()=>this.volumePlanet?.toggleLevel?.());
  bind('T',()=>{if(this.openUnit){this.toggleBag(false);return;}const hovered=this.pointerInGame?this.targetUnit?.():null,near=this.volumeInspectionTarget?.(hovered,INTERACT_RANGE);if(near)this.inspectMachine(near);else this.message('Подойди к постройке · T — открыть');});
  bind('SPACE',()=>{if(this.volumePlanet)this.volumePlanet.jumpPending=true;});
  bind('B',()=>this.select('turret'));bind('N',()=>this.select('drill'));bind('P',()=>this.select('battery'));bind('O',()=>this.select('cooler'));
  ['ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','ZERO'].forEach((key,i)=>bind(key,()=>this.select(i===8?'feeder':i===9?'freight':slots[i])));
  bind('F',()=>this.mine?.());bind('K',()=>this.useFieldMedgel?.());bind('H',()=>this.volumePlanet?.dispatch?.('equip'));
  for(const key of ['X','Z','C','V'])bind(key,()=>this.interact?.(key));
  this.input.on('pointerdown',pointer=>{
   if(this.inBag||this.volumePlanet?.menuOpen)return;
   if(this.volumePlanet?.headPlacement){if(isSecondaryPress(pointer))this.volumePlanet.headPlacement=false;else if(isPrimaryPress(pointer))this.volumePlanet.placeHead();return;}
   if(this.volumePlanet?.levelMode){if(isSecondaryPress(pointer))this.volumePlanet.toggleLevel(false);else if(isPrimaryPress(pointer))this.volumePlanet.applyLevel(pointer);return;}
   if(isSecondaryPress(pointer)){if(this.building){this.select(false);return;}const p=this.targetUnit?.();if(p){if(isInspectableBuilding(p)&&!pointer.event?.shiftKey)this.inspectMachine(p);else if(this.near?.(p,BUILD_RANGE))this.volumePlanet?.dispatch?.('power',{unitId:p.id});else this.message('Подойди ближе к постройке');}return;}
   if(!isPrimaryPress(pointer))return;
   if(!this.building){this.mining=null;this.firePlayer?.(pointer);return;}
   const cell=this.getCell?.(pointer),reason=this.placementError?.(cell);if(reason){this.message(reason);return;}if(!cell)return;
   this.volumePlanet?.dispatch?.('build',{kind:this.building,x:cell.x,y:cell.y,dir:this.dir,portLane:this.portLane});
  });
  this.events.once('shutdown',()=>{status.textContent='';});
  this.updateStatus();attachVolumePlanet(this);
 }
 drawProp(p){createProp(this,p,false);}
 hasCore(){return this.units.some(p=>p.kind==='relay');}
 inspectMachine(p){if(!this.units.includes(p)||!isInspectableBuilding(p))return;if(!this.near?.(p,INTERACT_RANGE)){this.message('Подойди ближе к постройке');return;}this.openMachine(p);}
 message(text){this.notice=text;this.until=this.time.now+2000;}
 select(kind,force=false){
  this.ghost?.view.destroy();this.ghost?.marker?.destroy();this.ghost?.portMarker?.destroy();this.ghost=null;this.mining=null;this.until=0;
  this.building=!force&&this.building===kind?false:kind;
  if(this.building&&!this.stock[kind]){this.building=false;this.message(kind==='relay'?'Сначала сними ядро клавишей X':'Нет в рюкзаке · I — собрать');}
  if(this.building){const p=this.ghost=unit(kind,0,0,this.dir,this.portLane);p.volumeGrid=true;this.portLane=p.portLane;createProp(this,p,false).disableInteractive().setDepth(19998).setVisible(false);p.powered=true;paintEquipment(p);p.marker.setVisible(false);p.portMarker?.setVisible(false);}
  this.grid.setVisible(Boolean(this.building||this.gridPreference));this.updateStatus();
 }
 updateStatus(){this.refreshUI?.();}
 update(time,delta){this.volumePlanet?.update(time,delta);}
}

setupFogToggle();
const game=new Phaser.Game({
 type:Phaser.AUTO,parent:'game',transparent:true,pixelArt:true,
 scale:{mode:Phaser.Scale.RESIZE,width:'100%',height:'100%'},scene:[Planet],
});

if(new URLSearchParams(location.search).get('perf')!=='off'){
  const meter=document.createElement('output');
  meter.id='fps-meter';meter.textContent='FPS: ...';
  meter.style.cssText='position:fixed;bottom:8px;right:10px;background:#171421df;color:#abe0d5;font:12px monospace;padding:6px;pointer-events:none;z-index:50';
  document.body.append(meter);
  const frames=[];
  let previous=null;
  game.events.on('postrender',()=>{
    const now=performance.now();
    if(document.hidden){previous=null;frames.length=0;return;}
    if(previous!==null)frames.push(now-previous);
    previous=now;
    if(frames.length===60){
      const f=summarizeFrames(frames);
      meter.textContent=Math.round(f.fps)+' FPS · median '+f.median.toFixed(1)+' ms · p95 '+f.p95.toFixed(1)+' ms';
      meter.title='p99 '+f.p99.toFixed(1)+' ms · '+f.slow+' / '+f.frames+' frames >25 ms';
      frames.length=0;
    }
  });
}
