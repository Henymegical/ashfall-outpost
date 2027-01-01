import test from 'node:test';import assert from 'node:assert/strict';import {createOrbitalSurvey,advanceOrbitalSurvey,orbitalSurveyCamera} from './volume-orbital-survey.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vlength,vsub,vdot} from '../shared/simulation/planet-volume.js';
test('the observation moves only the camera continuously from the same world into a whole-globe framing',()=>{
 const position=[0,0,3072],frame=planetTangentBasis(position),base=makePlanetCamera(position,frame,{distance:580,pitch:Math.PI/4,perspective:.16,zoom:1.2});const survey=createOrbitalSurvey();
 assert.equal(orbitalSurveyCamera(base,position,0),base);survey.active=true;let previous=base.eye;
 for(let i=0;i<52;i++){const t=advanceOrbitalSurvey(survey,50),cam=orbitalSurveyCamera(base,position,t);assert.ok(vlength(vsub(cam.eye,previous))<400);assert.ok(Math.abs(vdot(cam.view,cam.right))<.00001);assert.ok(Math.abs(vdot(cam.view,cam.up))<.00001);previous=cam.eye;}
 const orbit=orbitalSurveyCamera(base,position,1);assert.deepEqual(orbit.target,[0,0,0]);assert.ok(orbit.far>orbit.distance+3072);const center=projectPlanetPoint(orbit,[0,0,0]);assert.equal(center.x,640);assert.equal(center.y,400);
 for(const p of [[3072,0,0],[-3072,0,0],[0,3072,0],[0,-3072,0]]){const q=projectPlanetPoint(orbit,p);assert.ok(q.x>0&&q.x<1280&&q.y>0&&q.y<800);}
 assert.deepEqual(position,[0,0,3072]);survey.active=false;for(let i=0;i<34;i++)advanceOrbitalSurvey(survey,50);assert.equal(survey.amount,0);assert.equal(orbitalSurveyCamera(base,position,0),base);
});

test('observation timing uses elapsed render time even at irregular frame rates',()=>{const survey=createOrbitalSurvey();survey.active=true;for(let i=0;i<13;i++)advanceOrbitalSurvey(survey,200);assert.ok(survey.amount>.999999);survey.active=false;for(let i=0;i<9;i++)advanceOrbitalSurvey(survey,200);assert.equal(survey.amount,0);});
