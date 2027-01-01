import test from 'node:test';import assert from 'node:assert/strict';
import {caveDecorApertureFactor} from './volume-cave-decor.js';
test('sealed cutaway pockets cannot display floating rooted flora or scree at full aperture',()=>{
 for(const cut of [0,.2,.4])assert.equal(caveDecorApertureFactor(cut,false,false),1,'ordinary physical depth remains independent');
 assert.ok(caveDecorApertureFactor(.60,true,false)>0&&caveDecorApertureFactor(.60,true,false)<1);
 assert.equal(caveDecorApertureFactor(.9,true,false),0);
 assert.equal(caveDecorApertureFactor(1,false,true),0);
 assert.equal(caveDecorApertureFactor(1,true,true),1,'real connected and open roots stay visible');
});
