import test from 'node:test';import assert from 'node:assert/strict';
import {volumeExpeditionGuidance} from './expedition-guidance.js';
import {volumeProgrammeStages} from '../shared/simulation/volume-programme.js';
test('every authentic requirement has an actionable local instruction and bounded progress',()=>{
 const actual=volumeProgrammeStages({},[]);for(let i=0;i<actual.length;i++)for(let j=0;j<actual[i].requirements.length;j++){
  const stages=actual.map((s,k)=>({...s,done:k!==i,requirements:s.requirements.map((r,l)=>({...r,done:k!==i||l!==j}))}));
  const g=volumeExpeditionGuidance(stages,{});assert.equal(g.index,i);assert.equal(g.requirement,actual[i].requirements[j].label);assert.ok(g.action.length>20);assert.notEqual(g.action,'Проверь требования испытания в журнале.');
 }
});
test('lead buttons respect actual unlock evidence and partial parallel work is only a recommendation',()=>{
 const actual=volumeProgrammeStages({},[]),stages=actual.map((s,i)=>({...s,done:i<8,requirements:s.requirements.map(r=>({...r,done:i<8}))}));
 assert.equal(volumeExpeditionGuidance(stages,{}).lead,null);assert.equal(volumeExpeditionGuidance(stages,{ironDelivered:1}).lead,'water');
 stages[9].requirements[0].done=true;assert.equal(volumeExpeditionGuidance(stages,{ironDelivered:1}).parallel.title,'Замкнутый теплоотвод');
 assert.equal(volumeExpeditionGuidance(stages,{firstDeparture:1}),null);
});
test('starter approach is optional and available once hand mining is complete; return instructions state the real survey conditions',()=>{
 const p={handMined:8};let g=volumeExpeditionGuidance(volumeProgrammeStages(p,[]),p);assert.equal(g.lead,'entrance');assert.match(g.action,/120 м/);
 p.depth=120;g=volumeExpeditionGuidance(volumeProgrammeStages(p,[]),p);assert.equal(g.lead,'entrance');assert.match(g.action,/4 единиц/);assert.match(g.action,/90 м/);assert.match(g.action,/вернись живым/);
});
