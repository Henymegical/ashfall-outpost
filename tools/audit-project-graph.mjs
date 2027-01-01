import {parseAst} from 'rollup/parseAst';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,resolve,relative} from 'node:path';
const root=process.cwd(),tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean),files=new Set(tracked.filter(f=>existsSync(resolve(root,f))));
const graph=new Map(),unresolved=[],dynamic=[];
const normalize=(from,specifier)=>{
 if(!specifier?.startsWith('.')&&!specifier?.startsWith('/src/'))return null;
 const path=specifier.startsWith('/')?resolve(root,specifier.slice(1)):resolve(root,dirname(from),specifier),name=relative(root,path).replaceAll('\\','/');
 for(const candidate of [name,name+'.js',name+'.mjs',name+'/index.js'])if(existsSync(resolve(root,candidate))){files.add(candidate);return candidate;}
 unresolved.push({from,specifier});return null;
};
function traverse(x,visit){if(!x||typeof x!=='object')return;if(Array.isArray(x)){for(const a of x)traverse(a,visit);return;}if(x.type)visit(x);for(const [k,v] of Object.entries(x))if(k!=='loc'&&k!=='start'&&k!=='end')traverse(v,visit);}
function dependencies(path){
 if(graph.has(path))return graph.get(path);const deps=new Set(),add=s=>{const d=normalize(path,s);if(d)deps.add(d);};
 if(/\.m?js$/.test(path)){
  try{const ast=parseAst(readFileSync(resolve(root,path),'utf8'));traverse(ast,n=>{
   if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(n.type)&&n.source?.value)add(n.source.value);
   else if(n.type==='ImportExpression'){if(n.source?.type==='Literal')add(n.source.value);else dynamic.push({path,kind:'dynamic import'});}
   else if(n.type==='NewExpression'&&n.callee?.name==='URL'&&n.arguments?.[0]?.type==='Literal')add(n.arguments[0].value);
  });}catch(e){unresolved.push({from:path,parse:e.message});}
 }else if(/\.css$/.test(path)){for(const m of readFileSync(resolve(root,path),'utf8').matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g))add(m[1]);}
 else if(/\.html$/.test(path)){for(const m of readFileSync(resolve(root,path),'utf8').matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/g))add(m[1]);}
 const arr=[...deps].sort();graph.set(path,arr);return arr;
}
const roots=['index.html','server/index.js','server/hosted.js'];
const visit=(roots)=>{const seen=new Set(),stack=[...roots];while(stack.length){const p=stack.pop();if(seen.has(p))continue;seen.add(p);for(const d of dependencies(p))stack.push(d);}return seen;};
const runtime=visit(roots),testRoots=tracked.filter(f=>/\.test\.js$/.test(f)),toolRoots=tracked.filter(f=>/^tools\/.*\.m?js$/.test(f)),tests=visit(testRoots),tools=visit(toolRoots);
function category(f){if(runtime.has(f))return 'runtime';if(tests.has(f)&&tools.has(f))return 'test-tool';if(tests.has(f))return 'test-only';if(tools.has(f))return 'tool-only';return 'unreferenced';}
const code=[...files].filter(f=>/\.(?:m?js|css|html|ttf)$/.test(f)).sort();
const report={roots,runtime:[...runtime].sort(),testRoots,toolRoots,code:code.map(path=>({path,category:category(path),dependencies:dependencies(path)})),unresolved,dynamic};
process.stdout.write(JSON.stringify(report,null,2)+'\n');
