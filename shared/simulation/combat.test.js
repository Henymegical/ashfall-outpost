import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceRounds, carbine, createWave, damageCreature, fireCarbine, stepEnemy } from './combat.js';
import { project } from './projection.js';

test('a shot resolves damage when the projectile arrives without a rendering step', () => {
  const player = { x: 900, y: 900 };
  const enemy = { x: 960, y: 960, health: 3 };
  const target = project(enemy.x, enemy.y);
  target.y -= 9;
  const { round } = fireCarbine(player, target, [enemy], carbine, 100);
  const rounds = [round];
  advanceRounds(rounds, 100, damageCreature);
  assert.equal(enemy.health, 3);
  advanceRounds(rounds, 100 + round.duration, damageCreature);
  assert.equal(enemy.health, 2);
  assert.equal(rounds.length, 0);
});

test('enemy movement and attack cooldown run on plain world data', () => {
  const [enemy] = createWave(1);
  const farPlayer = { x: enemy.x + 100, y: enemy.y };
  assert.equal(stepEnemy(enemy, farPlayer, [], [], 100, 50).moving, true);
  const nearPlayer = { x: enemy.x + 10, y: enemy.y };
  assert.deepEqual(stepEnemy(enemy, nearPlayer, [], [], 150, 50).attack, { player: true });
  assert.equal(stepEnemy(enemy, nearPlayer, [], [], 200, 50).attack, null);
});
