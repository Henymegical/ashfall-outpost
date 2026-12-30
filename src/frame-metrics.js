export function summarizeFrames(samples){
 const a=samples.filter(v=>Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
 if(!a.length)return null;
 const n=a.length,total=a.reduce((s,v)=>s+v,0),quantile=q=>a[Math.min(n-1,Math.ceil(q*n)-1)];
 return {frames:n,ms:total,fps:1000*n/total,median:quantile(.5),p95:quantile(.95),p99:quantile(.99),slow:a.filter(v=>v>25).length};
}
