import test from 'node:test';
import assert from 'node:assert/strict';
import {createStock,restoreStock,slots,STARTER_STOCK_VERSION} from './factory.js';
import {createMatch,addPlayer} from './match.js';
test('every buildable type starts with five copies, except the unique existing core',()=>{
 const stock=createStock();for(const kind of slots)assert.equal(stock[kind],kind==='relay'||kind==='missionyard'?0:5);
 const match=createMatch(0,10000),first=addPlayer(match,'first'),second=addPlayer(match,'second');
 assert.deepEqual(first.stock,stock);assert.deepEqual(second.stock,stock);
 first.stock.drill--;assert.equal(second.stock.drill,5);
});
test('existing worlds top up only once without losing extra items or a carried core',()=>{
 const old={drill:1,belt:20,relay:1,workbench:0};
 const migrated=restoreStock(old);assert.equal(migrated.belt,20);assert.equal(migrated.drill,5);assert.equal(migrated.workbench,5);assert.equal(migrated.relay,1);
 migrated.drill=0;assert.deepEqual(restoreStock(migrated,STARTER_STOCK_VERSION),migrated);
});
