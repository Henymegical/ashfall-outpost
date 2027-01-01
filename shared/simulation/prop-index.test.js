import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerPropIndex,invalidatePropIndex,filterPropsNear,somePropNear} from './prop-index.js';
test('index preserves identity and order, rebuilds on add/remove and explicit same-length mutation',()=>{
 const a={x:180,y:180,w:40,h:40,kind:'rock'},b={x:120,y:200,w:500,h:16,kind:'relay'},c={x:1000,y:1000,w:32,h:32,kind:'tree'};
 const props=[a,b,a,c];registerPropIndex(props);
 const pred=p=>p.x+p.w>=185&&p.x<=210&&p.y+p.h>=185&&p.y<=210;
 const check=()=>assert.deepEqual(filterPropsNear(props,185,185,210,210,pred),props.filter(pred));
 check();assert.ok(somePropNear(props,185,185,210,210,pred));props.splice(0,3);check();props.push(b);check();b.x=4000;b.y=4000;invalidatePropIndex(props);check();
});
