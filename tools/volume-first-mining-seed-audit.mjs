// Fresh ordinary saves only. All travel/mining goes through authoritative
// game commands in volume-campaign-driver; never edits a user's save.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {serializeVolumeMatch} from '../shared/simulation/volume-match.js';
const output=resolve(process.argv[2]??'.dot-reports/first-mining-audit'),args=process.argv.slice(3),smelt=args.includes('--iron'),seeds=args.filter(a=>a!=='--iron').map(Number);
if(!seeds.length)seeds.push(512,117167442,1313,2027);
assert.ok(seeds.every(s=>Number.isSafeInteger(s)&&s>=0&&s<=0xffffffff));await mkdir(output,{recursive:true});
for(const seed of seeds){
 const m=createMatch(0,seed,{volume:true});addPlayer(m,'local');const input=join(output,seed+'-fresh.json'),dest=join(output,seed+(smelt?'-iron.json':'-returned.json'));
 await writeFile(input,JSON.stringify(serializeVolumeMatch(m)),{flag:'wx'});
 const run=spawnSync(process.execPath,[fileURLToPath(new URL('./volume-campaign-driver.mjs',import.meta.url)),input,dest,smelt?'fresh-first-mine':'fresh-first-mine-survey'],{encoding:'utf8'});await writeFile(join(output,seed+'.log'),(run.stdout??'')+(run.stderr??''));assert.equal(run.status,0,'ordinary seed '+seed);
 const s=JSON.parse(await readFile(dest,'utf8')),bag=s.players.local.bag;if(smelt){assert.ok(s.research.volume.ironDelivered>=1);assert.ok(s.units.some(u=>u.kind==='crate'&&u.iron>=1));}else assert.ok(bag.hematite>=2&&bag.resonite>=1);assert.ok(s.research.volume.deepHematiteReturned>=2&&s.research.volume.deepGraphiteReturned>=1);assert.equal(s.coreHealth,150);assert.equal(s.players.local.actor.health,100);console.log('FIRST_MINING_SEED_PASS',JSON.stringify({seed,ironDelivered:s.research.volume.ironDelivered,hematite:bag.hematite,graphite:bag.resonite,core:s.coreHealth,health:s.players.local.actor.health}));
}
