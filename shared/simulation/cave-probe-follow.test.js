import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave} from './cave-layout.js';
import {earlyGeologyLeads,caveOreAt} from './ore-geology.js';
import {planProbeFollow,moveProbeFollow,rememberProbeCut,FOLLOW_SPEED,PROBE_BUFFER} from './cave-probe-follow.js';
import {wallMineCandidate} from './cave-excavation.js';
test('mineral following chooses a real exposed contiguous face and physically moves through the exact opened rock',()=>{
 const layout=surveyCave(1,10000),[id,lead]=[...earlyGeologyLeads(layout)].find(([,v])=>v.key==='hematite'&&v.approach),cols=layout.grid[0].length,x=(id%cols+.5)*64,y=(Math.floor(id/cols)+.5)*64,dx=Math.sign(x-lead.approach.x),dy=Math.sign(y-lead.approach.y);
 const probe={x:x-dx*50,y:y-dy*50,targetId:id,completed:true,cargo:{},followKey:'hematite',cuts:[id]};
 layout.dug.add(id);
 const out=planProbeFollow(layout,[],probe,[probe],()=>true);assert.ok(out.target,JSON.stringify(out));
 const target=out.target;assert.equal(caveOreAt(layout,target.targetId).key,'hematite');assert.ok(wallMineCandidate(layout,target,target.targetId));assert.ok(!layout.dug.has(target.targetId));
 assert.equal(planProbeFollow(layout,[],probe,[probe],()=>false).status,'waiting-link');
 probe.cargo={stone:PROBE_BUFFER};assert.equal(planProbeFollow(layout,[],probe,[probe],()=>true).status,'waiting-buffer');probe.cargo={};
 probe.relocation=target;
 const start={x:probe.x,y:probe.y};assert.equal(moveProbeFollow(layout,[],probe,[probe],()=>false,100),'waiting-link');assert.deepEqual({x:probe.x,y:probe.y},start);
 let distance=0;for(let i=0;i<100&&probe.relocation;i++){const prev={x:probe.x,y:probe.y};moveProbeFollow(layout,[],probe,[probe],()=>true,100);const d=Math.hypot(probe.x-prev.x,probe.y-prev.y);assert.ok(d<=FOLLOW_SPEED*.1+1e-8);distance+=d;}
 assert.ok(distance>20);assert.equal(probe.relocation,null);assert.equal(probe.targetId,target.targetId);assert.equal(probe.completed,false);assert.equal(probe.elapsed,0);assert.ok(!layout.dug.has(target.targetId));
 layout.dug.add(target.targetId);rememberProbeCut(probe,target.targetId);assert.deepEqual(probe.cuts,[id,target.targetId]);
});
