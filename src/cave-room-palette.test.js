import {test} from 'node:test';import assert from 'node:assert/strict';
import {surveyCave} from '../shared/simulation/cave-layout.js';import {caveRoomPalette,caveRoomTint} from './cave-room-palette.js';
test('deep habitat tints are restrained, distinct and fade into corridors; first level remains unchanged',()=>{
 const first=surveyCave(1,54);assert.deepEqual(caveRoomTint(caveRoomPalette(first),800,800),[0,0,0]);
 const layout=surveyCave(2,54),palette=caveRoomPalette(layout),forms=layout.rooms.filter(p=>p.kind);const colors=forms.map(p=>caveRoomTint(palette,(p.x+.5)*64,(p.y+.5)*64));assert.ok(new Set(colors.map(c=>c.map(Math.round).join(','))).size>=3);assert.ok(colors.flat().every(c=>Math.abs(c)<=12));
 for(let j=1;j<palette.rows;j++)for(let i=1;i<palette.cols;i++){const k=(j*palette.cols+i)*3;for(let q=0;q<3;q++){assert.ok(Math.abs(palette.field[k+q]-palette.field[k+q-3])<3);assert.ok(Math.abs(palette.field[k+q]-palette.field[k+q-3*palette.cols])<3);}}
});
