const KEY='ashfall-render-fog';
export function createFogPreference(storage,override){
 let value=true;try{value=storage?.getItem(KEY)!=='off';}catch{}
 if(override==='off')value=false;else if(override==='on')value=true;
 const listeners=new Set();
 return {
   get enabled(){return value;},
   set(enabled){enabled=Boolean(enabled);if(enabled===value)return;value=enabled;try{storage?.setItem(KEY,value?'on':'off');}catch{}
     for(const listener of listeners)listener(value);
   },
   subscribe(listener){listeners.add(listener);listener(value);return ()=>listeners.delete(listener);}
 };
}
let storage;try{if(typeof window!=='undefined')storage=window.localStorage;}catch{}
const override=typeof location!=='undefined'?new URLSearchParams(location.search).get('fog'):null;
export const fogPreference=createFogPreference(storage,override);
export function setupFogToggle(){
 let button=document.getElementById('fog-toggle');
 if(!button){button=document.createElement('button');button.id='fog-toggle';button.type='button';document.body.append(button);}
 const label=enabled=>{button.textContent=enabled?'\u0422\u0443\u043c\u0430\u043d: \u0432\u043a\u043b':'\u0422\u0443\u043c\u0430\u043d: \u0432\u044b\u043a\u043b';button.setAttribute('aria-pressed',String(enabled));button.title=enabled?'\u041e\u0442\u043a\u043b\u044e\u0447\u0438\u0442\u044c \u0442\u0443\u043c\u0430\u043d':'\u0412\u043a\u043b\u044e\u0447\u0438\u0442\u044c \u0442\u0443\u043c\u0430\u043d';};
 fogPreference.subscribe(label);button.addEventListener('click',()=>{fogPreference.set(!fogPreference.enabled);button.blur();});
}
