import {defineConfig} from 'vite';
import {resolve} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

// The hosted build's checkout is identified by its deployment environment;
// the local Vite server uses its own exact Git checkout. An exported QA tree
// without .git must never advertise the parent workspace's commit.
const root=process.cwd(),version=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8')).version;
const exactHash=value=>typeof value==='string'&&/^[a-f0-9]{40}$/i.test(value)?value.toLowerCase():null;
let revision=exactHash(process.env.RENDER_GIT_COMMIT);
if(!revision&&existsSync(resolve(root,'.git')))try{revision=exactHash(execFileSync('git',['rev-parse','--verify','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim());}catch{}
export default defineConfig({define:{__ASHFALL_VERSION__:JSON.stringify(version),__ASHFALL_COMMIT__:JSON.stringify(revision?.slice(0,7)??'dev')},build:{rollupOptions:{input:{index:resolve(root,'index.html'),sphere:resolve(root,'sphere.html'),rendererBench:resolve(root,'renderer-bench.html')}}}});
