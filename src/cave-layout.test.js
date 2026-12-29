import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surveyCave, centerOf, TILE } from './cave-layout.js';

test('all three survey sites can be reached from the exit in each sampled sector', () => {
  for (let sector = 1; sector <= 64; sector++) {
    const { grid, exit, open } = surveyCave(sector);
    const pending = [[Math.floor(exit.x / TILE), Math.floor(exit.y / TILE)]];
    const seen = new Set();
    let signals = 0;
    for (let index = 0; index < pending.length; index++) {
      const [x, y] = pending[index];
      const cell = y * grid[0].length + x;
      if (seen.has(cell)) continue;
      seen.add(cell);
      if (grid[y][x] === 's') signals++;
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const next = centerOf(x + dx, y + dy);
        if (open(next.x, next.y)) pending.push([x + dx, y + dy]);
      }
    }
    assert.equal(signals, 3, `sector ${sector}`);
    assert.equal(seen.size, grid.flat().filter(cell => cell !== '#').length);
  }
});

test('the return passage lies in a south boundary wall with a safe interior spawn',()=>{
  for(let sector=1;sector<=64;sector++){
    const {grid,exit,open}=surveyCave(sector),x=Math.floor(exit.x/TILE),y=Math.floor(exit.y/TILE);
    assert.equal(grid[y][x],'e');
    assert.equal(grid[y+1][x],'#');
    assert.ok(open(exit.x,exit.y-TILE));
    assert.ok(open(exit.x,exit.y));
  }
});