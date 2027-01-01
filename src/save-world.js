import {localCampaignSelection} from './volume-campaign-storage.js';
import {volumeTestRequested} from './volume-test-access.js';

const last='ashfall.lastSeed';
export function selectWorld(){
  const url=new URL(location.href);
  let seed=8237,campaignSelection=null;
  try {
    seed=Number(url.searchParams.get('seed')??localStorage.getItem(last)??8237)>>>0;
    localStorage.setItem(last,String(seed));
    // Retired flat-world storage is intentionally never loaded. Existing
    // authoritative spherical v2 saves continue through volume-session.
  }catch{ /* Storage can be disabled. Play in memory in that case. */ }
  if(!url.searchParams.has('coop')){try{campaignSelection=localCampaignSelection(localStorage,seed,{isolated:volumeTestRequested(url.search)});seed=campaignSelection.seed;}catch{}}
  // Old shared spherical links still work, but the canonical address no
  // longer needs a world selector. Preserve seed, room, test and coop.
  if(url.searchParams.has('world')){url.searchParams.delete('world');try{history.replaceState(null,'',url);}catch{}}
  const button=document.getElementById('world');
  button.hidden=false;
  button.textContent=campaignSelection?.active==='rift'?'Разлом · '+campaignSelection.root:'Мир '+seed;
  button.onclick=()=>{
    const choice=window.prompt('Введите номер мира от 0 до 4294967295. Новый номер создаст мир, знакомый откроет сохранение.',String(crypto.getRandomValues(new Uint32Array(1))[0]));
    button.blur();
    if(choice===null||!/^\d{1,10}$/.test(choice)||Number(choice)>4294967295)return;
    url.searchParams.delete('spawn');
    url.searchParams.set('seed',choice);
    location.assign(url);
  };
  return {seed,campaignSelection};
}
