import {caveStratum} from '../shared/simulation/cave-sector.js';
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>x*x*(3-2*x);
const channel=(color,shift)=>(parseInt(color.slice(1),16)>>shift)&255;
const colorMix=(a,b,t)=>'#'+[16,8,0].map(shift=>Math.round(channel(a,shift)*(1-t)+channel(b,shift)*t).toString(16).padStart(2,'0')).join('');
const surfaceColor='#17111d',surfaceFog=[255,255,255];
const stratumFog=n=>{if(n===0)return surfaceFog;const t=caveStratum(n).tint;return [176+Math.round(t[0]*.7),241+Math.round(t[1]*.6),255+Math.round(t[2]*.3)].map(v=>Math.max(0,Math.min(255,v)));};
export function transitionAtmosphere(layout,position){
 if(!layout)return {background:surfaceColor,fog:0xffffff,cover:0,depth:0};
 const n=layout.sector??1;
 if(!layout.passage){const f=stratumFog(n);return {background:caveStratum(n).background,fog:(f[0]<<16)|(f[1]<<8)|f[2],cover:1,depth:n};}
 const upper=layout.upper.y-12,lower=layout.lower.y+12,t=smooth(clamp((upper-(position?.y??upper))/(upper-lower))),start=n===1?surfaceColor:caveStratum(n-1).background,end=caveStratum(n).background,a=stratumFog(n-1),b=stratumFog(n),f=a.map((v,i)=>Math.round(v+(b[i]-v)*t));
 return {background:colorMix(start,end,t),fog:(f[0]<<16)|(f[1]<<8)|f[2],cover:n===1?t:1,depth:n-1+t};
}
export function updateTransitionAtmosphere(scene,position){
 const state=transitionAtmosphere(scene.layout,position);
 if(scene.transitionBackground!==state.background){scene.transitionBackground=state.background;scene.cameras.main.setBackgroundColor(state.background);}
 return state;
}
