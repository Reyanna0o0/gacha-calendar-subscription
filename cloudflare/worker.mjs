import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { calendarEvents, renderCalendar } from '../src/calendar.mjs';
import games from './catalog.json' with { type: 'json' };

const hash=value=>createHash('sha256').update(value).digest('hex');
const equal=(a,b)=>timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const token=()=>randomBytes(24).toString('base64url');
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const byID=new Map(games.map(game=>[game.id,game]));
const activeSQL="SELECT DISTINCT json_extract(value,'$.profileKey') AS key, value AS choice FROM subscriptions, json_each(subscriptions.preferences,'$.games')";
function preferences(input) {
  if(!input || typeof input!=='object')throw fail('订阅设置无效');
  const name=String(input.name || '').trim();
  if(!name || name.length>80 || !['range','milestones'].includes(input.mode))throw fail('日历名称或显示方式无效');
  if(!Array.isArray(input.kinds) || !input.kinds.length || input.kinds.some(x=>!['gacha','event'].includes(x)))throw fail('至少选择一种日程内容');
  if(!Array.isArray(input.games) || !input.games.length || input.games.length>63)throw fail('请选择 1–63 个游戏或区服');
  const seen=new Set();
  const choices=input.games.map(choice=>{
    const game=byID.get(choice.id);if(!game || seen.has(game.id))throw fail('游戏不存在或重复');seen.add(game.id);
    const gachaSource=choice.gachaSource || '',eventSource=choice.eventSource || '';
    if(typeof gachaSource!=='string' || (gachaSource && !game.altSources.some(x=>x.value===gachaSource)))throw fail('卡池来源未登记');
    if(typeof eventSource!=='string' || (eventSource && !game.eventAltSources.some(x=>x.value===eventSource)))throw fail('活动来源未登记');
    return {id:game.id,gachaSource,eventSource,profileKey:hash(JSON.stringify([game.id,gachaSource,eventSource])).slice(0,32)};
  });
  return {name,mode:input.mode,kinds:[...new Set(input.kinds)].sort(),games:choices};
}
async function readJSON(request,limit=32768) {
  if(Number(request.headers.get('content-length'))>limit)throw fail('请求过大',413);
  const reader=request.body?.getReader();if(!reader)throw fail('请求正文为空');
  const chunks=[];let length=0;
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();throw fail('请求过大',413);}chunks.push(value);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('请求不是有效 JSON');}
}
async function profilesFor(db,prefs) {
  const keys=prefs.games.map(x=>x.profileKey),rows=await db.prepare(`SELECT key,payload FROM profiles WHERE key IN (${keys.map(()=>'?').join(',')})`).bind(...keys).all();
  return Object.fromEntries(rows.results.map(row=>[row.key,JSON.parse(row.payload)]));
}
async function view(db,sub,origin,now) {
  const prefs=JSON.parse(sub.preferences),profiles=await profilesFor(db,prefs);
  return {id:sub.id,revision:sub.revision,preferences:prefs,feedURL:`${origin}/cal/${sub.id}/${sub.read_token}.ics`,demo:false,localOnly:new URL(origin).hostname==='localhost' || new URL(origin).hostname==='127.0.0.1',events:calendarEvents({preferences:prefs},profiles,now).length,
    sources:prefs.games.map(choice=>{const profile=profiles[choice.profileKey];return {id:choice.id,name:byID.get(choice.id).name,checkedAt:profile?.checkedAt || 0,health:profile?(now-profile.checkedAt>3*3600000?'超过 3 小时未更新；':'')+profile.health:'等待定时抓取，首次请先运行刷新任务'};})};
}

export default {async fetch(request,env) {
  const url=new URL(request.url),origin=env.PUBLIC_URL || url.origin,now=Date.now();
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  const send=(status,body,extra={})=>new Response(body===undefined?null:typeof body==='string'?body:JSON.stringify(body),{status,headers:{...headers,...extra}});
  try {
    const caller=request.headers.get('Origin'),allowed=(env.ALLOWED_ORIGINS || '').split(',').map(x=>x.trim());
    if(caller && caller!==origin && !allowed.includes(caller))throw fail('此客户端来源未获服务允许',403);
    if(caller){headers['Access-Control-Allow-Origin']=caller;headers.Vary='Origin';}
    if(request.method==='OPTIONS')return send(204,undefined,{'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization, X-Create-Key','Access-Control-Max-Age':'600'});
    if(url.pathname==='/health' && request.method==='GET') {
      const status=await env.DB.prepare('SELECT completed_at,profile_count FROM sync_status WHERE id=1').first();
      return send(200,{ok:true,backend:'cloudflare-d1',lastRefresh:status?.completed_at || null});
    }
    if(url.pathname==='/' && request.method==='GET')return send(302,undefined,{Location:'/settings/'});
    if(url.pathname.startsWith('/settings/') && request.method==='GET') {
      const response=await env.ASSETS.fetch(request),out=new Response(response.body,response);
      out.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:");out.headers.set('Referrer-Policy','no-referrer');out.headers.set('Cache-Control','no-store');return out;
    }
    if(url.pathname==='/api/games' && request.method==='GET')return send(200,{games,localOnly:url.hostname==='127.0.0.1' || url.hostname==='localhost',demo:false});
    // The refresh credential only handles shared source facts, never subscription management tokens.
    if(url.pathname.startsWith('/internal/')) {
      if(!env.SYNC_KEY || env.SYNC_KEY.length<32 || !equal(request.headers.get('Authorization') || '',`Bearer ${env.SYNC_KEY}`))throw fail('刷新凭据无效',401);
      if(url.pathname==='/internal/jobs' && request.method==='GET') {
        const rows=await env.DB.prepare(activeSQL+' ORDER BY key').all();
        return send(200,{jobs:rows.results.map(row=>JSON.parse(row.choice))});
      }
      const match=url.pathname.match(/^\/internal\/profiles\/([a-f0-9]{32})$/);
      if(match) {
        const key=match[1];
        const active=await env.DB.prepare(`SELECT key FROM (${activeSQL}) WHERE key=? LIMIT 1`).bind(key).first();
        if(!active)throw fail('来源已不再被订阅',404);
        if(request.method==='GET') {
          const row=await env.DB.prepare('SELECT payload FROM profiles WHERE key=?').bind(key).first();
          return send(200,row?JSON.parse(row.payload):{items:[],checkedAt:0,health:'等待更新'});
        }
        if(request.method==='PUT') {
          const value=await readJSON(request,1500000);
          if(!Array.isArray(value.items) || value.items.length>500 || typeof value.health!=='string' || value.health.length>500 || !Number.isFinite(value.checkedAt) || value.checkedAt>now+60000)throw fail('来源数据无效');
          for(const item of value.items)if(typeof item.uid!=='string' || !Number.isFinite(item.startTs) || !Number.isFinite(item.endTs) || !Number.isInteger(item.sequence) || !Number.isFinite(item.modifiedAt) || !['gacha','event'].includes(item.side) || typeof item.title!=='string' || typeof item.gameName!=='string')throw fail('日程数据无效');
          const result=await env.DB.prepare('INSERT INTO profiles(key,payload,checked_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload, checked_at=excluded.checked_at WHERE excluded.checked_at>=profiles.checked_at').bind(key,JSON.stringify(value),value.checkedAt).run();
          return send(200,{saved:result.meta.changes>0});
        }
      }
      if(url.pathname==='/internal/complete' && request.method==='POST') {
        const count=await env.DB.prepare(`SELECT COUNT(*) AS count FROM (${activeSQL})`).first();
        await env.DB.batch([env.DB.prepare('INSERT INTO sync_status(id,completed_at,profile_count) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET completed_at=excluded.completed_at,profile_count=excluded.profile_count').bind(now,count.count),env.DB.prepare(`DELETE FROM profiles WHERE key NOT IN (SELECT key FROM (${activeSQL}))`)]);
        return send(200,{completed:true});
      }
      throw fail('接口不存在',404);
    }
    const feed=url.pathname.match(/^\/cal\/([\w-]{32})\/([\w-]{32})\.ics$/);
    if(feed && ['GET','HEAD'].includes(request.method)) {
      const sub=await env.DB.prepare('SELECT * FROM subscriptions WHERE id=?').bind(feed[1]).first();
      if(!sub || !equal(sub.read_token,feed[2]))throw fail('订阅不存在',404);
      const prefs=JSON.parse(sub.preferences),profiles=await profilesFor(env.DB,prefs);
      if(!Object.values(profiles).some(x=>x.checkedAt))return send(503,{error:'日历等待首次抓取，请稍后重试'},{'Retry-After':'300'});
      const ics=renderCalendar({preferences:prefs},profiles,now),etag='"'+hash(ics)+'"';
      if(request.headers.get('If-None-Match')===etag)return send(304,undefined,{ETag:etag});
      return send(200,request.method==='HEAD'?undefined:ics,{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'private, max-age=60',ETag:etag});
    }
    if(url.pathname==='/api/subscriptions' && request.method==='POST') {
      if(!env.CREATE_KEY || env.CREATE_KEY.length<32 || !equal(request.headers.get('X-Create-Key') || '',env.CREATE_KEY))throw fail('创建码无效',401);
      const prefs=preferences(await readJSON(request)),id=token(),editToken=token(),readToken=token();
      // A single conditional INSERT also enforces the cap under simultaneous creation.
      const result=await env.DB.prepare('INSERT INTO subscriptions(id,edit_hash,read_token,preferences,revision) SELECT ?,?,?,?,1 WHERE (SELECT COUNT(*) FROM subscriptions)<100').bind(id,hash(editToken),readToken,JSON.stringify(prefs)).run();
      if(!result.meta.changes)throw fail('初版订阅数量已达上限',503);
      const sub={id,edit_hash:hash(editToken),read_token:readToken,preferences:JSON.stringify(prefs),revision:1};
      return send(201,{...await view(env.DB,sub,origin,now),editToken});
    }
    const match=url.pathname.match(/^\/api\/subscriptions\/([\w-]{32})$/);
    if(!match)throw fail('接口不存在',404);
    const sub=await env.DB.prepare('SELECT * FROM subscriptions WHERE id=?').bind(match[1]).first();
    const credential=(request.headers.get('Authorization') || '').replace(/^Bearer /,'');
    if(!sub || !equal(hash(credential),sub.edit_hash))throw fail('管理码无效或订阅已删除',401);
    if(request.method==='GET')return send(200,await view(env.DB,sub,origin,now));
    if(request.method==='PUT') {
      const input=await readJSON(request),prefs=preferences(input.preferences);
      if(!Number.isInteger(input.revision) || input.revision<1)throw fail('修订号无效');
      const changed=await env.DB.prepare('UPDATE subscriptions SET preferences=?,revision=revision+1 WHERE id=? AND revision=? RETURNING *').bind(JSON.stringify(prefs),sub.id,input.revision).first();
      if(!changed)throw fail('另一端已修改设置，请重新读取后再保存',409);
      return send(200,await view(env.DB,changed,origin,now));
    }
    if(request.method==='DELETE'){await env.DB.batch([env.DB.prepare('DELETE FROM subscriptions WHERE id=?').bind(sub.id),env.DB.prepare(`DELETE FROM profiles WHERE key NOT IN (SELECT key FROM (${activeSQL}))`)]);return send(200,{deleted:true});}
    throw fail('请求方法不受支持',405);
  } catch(error){return send(error.status || 500,{error:error.status?error.message:'服务暂时无法完成操作'});}
}};
