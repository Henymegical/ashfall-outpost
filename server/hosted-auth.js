import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

// All access credentials are server environment values, not build-time
// frontend variables. Short-lived signed cookies protect both HTTP and WS.
const COOKIE='ashfall_preview';
const safeEqual=(a,b)=>a.length===b.length&&timingSafeEqual(a,b);
export function createPreviewAuth({accessKey,secret,secure=true,clock=()=>Date.now(),ttlMs=24*60*60*1000}={}){
 if(typeof accessKey!=='string'||accessKey.length<16||typeof secret!=='string'||secret.length<32)throw Error('Hosted preview requires OUTPOST_ACCESS_KEY (16+ chars) and OUTPOST_COOKIE_SECRET (32+ chars)');
 const sign=value=>createHmac('sha256',secret).update(value).digest('base64url');
 const verifyKey=value=>typeof value==='string'&&value.length<=512&&safeEqual(Buffer.from(sign(value)),Buffer.from(sign(accessKey)));
 const mint=()=>{const value=Math.floor(clock()+ttlMs)+'.'+randomBytes(18).toString('base64url');return value+'.'+sign(value);};
 const verify=token=>{
  if(typeof token!=='string'||token.length>180)return false;const pieces=token.split('.');if(pieces.length!==3)return false;
  const [expires,nonce,mac]=pieces,expiry=Number(expires);
  return Number.isSafeInteger(expiry)&&expiry>clock()&&expiry<=clock()+ttlMs+1000&&/^[A-Za-z0-9_-]{20,30}$/.test(nonce)&&safeEqual(Buffer.from(mac),Buffer.from(sign(expires+'.'+nonce)));
 };
 const readCookie=header=>typeof header==='string'?header.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1):null;
 const authenticated=header=>verify(readCookie(header));
 const cookie=()=>COOKIE+'='+mint()+'; Path=/; Max-Age='+Math.floor(ttlMs/1000)+'; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
 const sameOrigin=(origin,host)=>{if(!origin||!host)return false;try{const u=new URL(origin);return u.host===host&&(secure?u.protocol==='https:':['http:','https:'].includes(u.protocol));}catch{return false;}};
 return {verifyKey,authenticated,cookie,sameOrigin,verify,secure};
}
export function localReturnPath(value){
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||value.includes('\\')||value.length>500)return '/';
 try{const u=new URL(value,'https://local.invalid');return u.origin==='https://local.invalid'&&u.pathname!=='/login'?u.pathname+u.search:'/';}catch{return '/';}
}
const h=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function loginPage(next='/',error=''){
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Exostratum · Закрытый тест</title><style>body{background:#161c25;color:#d8b595;font-family:monospace;display:grid;min-height:100vh;place-items:center;margin:0}form{width:min(360px,85vw);padding:24px;border:2px solid #8a7263;background:#252e36;box-shadow:5px 5px #0e141b}h1{font-size:23px;margin:0 0 16px}label,input,button{display:block;width:100%;box-sizing:border-box;font:inherit}input,button{padding:12px;margin:8px 0;border:1px solid #947961;background:#141a20;color:#fff4dc}button{background:#8c6747;cursor:pointer}p{line-height:1.55}.error{color:#f3a5a2}</style><form method="post" action="/login"><h1>EXOSTRATUM</h1><p>Закрытая версия экспедиции. Введи ключ, который дал владелец.</p><p class="error">'+h(error)+'</p><input type="hidden" name="next" value="'+h(localReturnPath(next))+'"><label for="key">Ключ доступа</label><input id="key" name="key" type="password" maxlength="512" required autocomplete="current-password"><button>Войти</button></form></html>';
}

// An authenticated return page for a separate login tab. No seat token,
// room information or credentials are displayed or stored by the page.
export function previewReconnectPage(){
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Exostratum · Доступ восстановлен</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#161c25;color:#d8b595;font:16px monospace}main{max-width:420px;padding:24px;border:1px solid #6b9499;background:#252e36}p{line-height:1.55}</style><main><h1>Доступ восстановлен</h1><p>Вернитесь в открытую вкладку с игрой. Если место в комнате ещё не истекло, подключение восстановится автоматически.</p><p>Эту вкладку можно закрыть.</p></main></html>';
}
