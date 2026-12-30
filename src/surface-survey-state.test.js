import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyGrid,revealSurvey} from './surface-survey-state.js';
test('survey reveals only nearby tiles, never out of bounds, and does not duplicate discovery',()=>{
 const {cols,rows}=surveyGrid(3520,3200),seen=new Set();assert.deepEqual({cols,rows},{cols:55,rows:50});
 const count=revealSurvey(seen,{x:10,y:12},cols,rows);assert.ok(count>0&&count<35);assert.equal(seen.size,count);
 assert.equal(revealSurvey(seen,{x:10,y:12},cols,rows),0);
 const far=revealSurvey(seen,{x:3515,y:3195},cols,rows);assert.ok(far>0);assert.ok([...seen].every(i=>i>=0&&i<cols*rows));
 assert.ok(seen.size<cols*rows/10);
});
