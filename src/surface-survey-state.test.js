import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyGrid,revealSurvey,fullSurfaceSurvey} from './surface-survey-state.js';
test('survey reveals only nearby tiles, never out of bounds, and does not duplicate discovery',()=>{
 const {cols,rows}=surveyGrid(3520,3200),seen=new Set();assert.deepEqual({cols,rows},{cols:55,rows:50});
 const count=revealSurvey(seen,{x:10,y:12},cols,rows);assert.ok(count>0&&count<35);assert.equal(seen.size,count);
 assert.equal(revealSurvey(seen,{x:10,y:12},cols,rows),0);
 const far=revealSurvey(seen,{x:3515,y:3195},cols,rows);assert.ok(far>0);assert.ok([...seen].every(i=>i>=0&&i<cols*rows));
 assert.ok(seen.size<cols*rows/10);
});

import {surfaceSurveyRange} from './surface-survey-state.js';
test('installed deep analyzer expands surface reconnaissance without revealing the entire map',()=>{
 const {cols,rows}=surveyGrid(3520,3200),p={x:1700,y:1600},seen=new Set();
 const before=revealSurvey(seen,p,cols,rows,surfaceSurveyRange(0,'available'));
 assert.equal(revealSurvey(seen,p,cols,rows,surfaceSurveyRange(0,'available')),0);
 const extra=revealSurvey(seen,p,cols,rows,surfaceSurveyRange(1,'installed'));assert.ok(extra>before/2);
 assert.ok(seen.size<cols*rows/10);assert.ok(surfaceSurveyRange(3,'installed')>surfaceSurveyRange(1,'installed'));
});

test('the default surface survey opens every cell even on the expanded world',()=>{
 const {cols,rows}=surveyGrid(5120,4480),seen=fullSurfaceSurvey(cols,rows);
 assert.equal(seen.size,5600);assert.ok(seen.has(0)&&seen.has(5599));
 assert.equal(revealSurvey(seen,{x:10,y:12},cols,rows),0);
});
test('the 65k overview remains exactly 256 by 256 samples instead of allocating a million survey cells',()=>{
 const {cell,cols,rows}=surveyGrid(65536,65536),seen=fullSurfaceSurvey(cols,rows);
 assert.equal(cell,256);assert.equal(cols,256);assert.equal(rows,256);assert.equal(seen.size,65536);
 assert.equal(revealSurvey(seen,{x:65500,y:65500},cols,rows,3.3,cell),0);
});
