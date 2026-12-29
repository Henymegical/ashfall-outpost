import Phaser from 'phaser';
import { Coop } from './coop/scene.js';
import { Facility } from './facility.js';
import { Planet } from './planet.js';
import './style.css';

const coop = new URLSearchParams(location.search).has('coop');
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  pixelArt: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: coop ? [Coop] : [Planet, Facility],
});

if (!coop) document.getElementById('restart').onclick = () => location.reload();
