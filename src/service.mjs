import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createEngine } from '../vendor/core.mjs';
import { openStore } from './store.mjs';
import { transport as liveTransport } from './transport.mjs';
import { reconcile, renderCalendar, calendarEvents } from './calendar.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(24).toString('base64url');
const equal = (a,b) => timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const fail = (message,status=400) => Object.assign(new Error(message),{status});
const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const readJSON = request => new Promise((resolve,reject) => {
  if (Number(request.headers['content-length']) > 32768) { request.resume(); reject(fail('请求过大',413)); return; }
  let length = 0, chunks = [];
  request.on('data', chunk => { length += chunk.length; if (length > 32768) { chunks=[]; reject(fail('请求过大',413)); } else chunks.push(chunk); });
  request.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(fail('请求不是有效 JSON')); } });
  request.on('error',reject);
});

export async function createService({ filename, publicURL, createKey, allowedOrigins=[], now=Date.now, engineFactory=createEngine, transport=liveTransport, refreshInterval=30*60*1000, demo=false, autoRefresh=true }) {
  if (!createKey || createKey.length < 12) throw new Error('CREATE_KEY 至少需要 12 个字符');
  const base = new URL(publicURL);
  const local = ['localhost','127.0.0.1','[::1]'].includes(base.hostname);
  if (base.username || base.password || base.search || base.hash || base.pathname !== '/' || (base.protocol!=='https:' && !(local && base.protocol==='http:'))) throw new Error('PUBLIC_URL 必须是 HTTPS 源地址，本机验证可使用 HTTP');
  const { state,save } = openStore(filename);
  const registry = await engineFactory({ storage:{ async get(){}, async set(){} }, transport }).listGames();
  const games = registry.filter(x=>!x.custom).map(x=>({ id:x.id,name:x.name,source:x.source || '',eventSource:x.eventSource || '',altSources:x.altSources || [],eventAltSources:x.eventAltSources || [] }));
  const byID = new Map(games.map(x=>[x.id,x]));
  const urlOf = subscription => `${base.origin}/cal/${subscription.id}/${subscription.readToken}.ics`;
  function normalize(input) {
    if (!input || typeof input!=='object') throw fail('订阅设置无效');
    const name = String(input.name || '').trim();
    if (!name || name.length>80) throw fail('日历名称需为 1–80 个字符');
    if (!['range','milestones'].includes(input.mode)) throw fail('日程显示方式无效');
    if (!Array.isArray(input.kinds) || !input.kinds.length || input.kinds.some(x=>!['gacha','event'].includes(x))) throw fail('至少选择一种日程内容');
    if (!Array.isArray(input.games) || !input.games.length || input.games.length>63) throw fail('请选择 1–63 个游戏或区服');
    const seen=new Set();
    const choices=input.games.map(choice=>{
      const game=byID.get(choice.id);
      if (!game || seen.has(game.id)) throw fail('游戏不存在或重复');
      seen.add(game.id);
      const gachaSource=choice.gachaSource || '', eventSource=choice.eventSource || '';
      if (typeof gachaSource!=='string' || (gachaSource && !game.altSources.some(x=>x.value===gachaSource))) throw fail(`${game.name}的卡池来源未登记`);
      if (typeof eventSource!=='string' || (eventSource && !game.eventAltSources.some(x=>x.value===eventSource))) throw fail(`${game.name}的活动来源未登记`);
      return { id:game.id,gachaSource,eventSource,profileKey:hash(JSON.stringify([game.id,gachaSource,eventSource])).slice(0,32) };
    });
    return {name,mode:input.mode,kinds:[...new Set(input.kinds)].sort(),games:choices};
  }
  function ensureProfiles(preferences) {
    for(const choice of preferences.games) if (!state.profiles[choice.profileKey]) state.profiles[choice.profileKey]={ choice, cache:{},items:[],checkedAt:0,completedAt:0,health:'等待更新' };
  }
  const activeKeys = () => new Set(Object.values(state.subscriptions).flatMap(x=>x.preferences.games.map(g=>g.profileKey)));
  function prune() { const active=activeKeys(); for(const key of Object.keys(state.profiles)) if(!active.has(key)) delete state.profiles[key]; }
  function view(subscription) {
    return { id:subscription.id, revision:subscription.revision, preferences:subscription.preferences, feedURL:urlOf(subscription), demo, localOnly:local,
      events:calendarEvents(subscription,state.profiles,now()).length,
      sources:subscription.preferences.games.map(x=>({id:x.id,name:byID.get(x.id)?.name,checkedAt:state.profiles[x.profileKey]?.checkedAt || 0,health:state.profiles[x.profileKey]?.health || '等待更新'})) };
  }
  let refreshing=null;
  async function refreshDue(force=false) {
    if (refreshing) return refreshing;
    refreshing=(async()=>{
      for(const key of activeKeys()) {
        const profile=state.profiles[key]; if(!profile || (!force && profile.checkedAt && now()-profile.checkedAt<refreshInterval)) continue;
        const choice=profile.choice, at=now();
        const settings={...profile.cache, hidden:games.filter(g=>g.id!==choice.id).map(g=>g.id),shown:[choice.id],removed:'[]',customEntries:'[]',customUrls:JSON.stringify({[choice.id]:choice.gachaSource}),customEventUrls:JSON.stringify({[choice.id]:choice.eventSource})};
        try {
          const engine=engineFactory({transport,now,storage:{async get(k){return settings[k];},async set(k,v){settings[k]=v;}}});
          const result=await engine.refresh(), record=result.games[choice.id];
          if (!record) throw new Error('核心未返回该游戏');
          profile.items=reconcile(profile.items,record,byID.get(choice.id),at);
          profile.cache={lastData:settings.lastData,lastRefresh:settings.lastRefresh,lastSource:settings.lastSource};
          const issues=[['卡池','gacha'],['活动','event']].map(([name,side])=>record[side+'Fail'] ? `${name}：${record[side+'Fail'].kind==='down' ? '抓取失败' : '未匹配'}` : '').filter(Boolean);
          const game=byID.get(choice.id);
          if(!game.source && !choice.gachaSource) issues.push('卡池未配置');
          if(!game.eventSource && !choice.eventSource) issues.push('活动未配置');
          profile.health=issues.join('；') || '已更新'; profile.completedAt=at;
        } catch(error) {
          profile.health='抓取失败：'+String(error.message).slice(0,160);
          profile.items=profile.items.map(item=>item.stale ? item : {...item,stale:true,sequence:item.sequence+1,modifiedAt:at});
        }
        profile.checkedAt=at;
        // A subscription may have been removed while this network request was pending.
        prune(); save();
      }
    })().finally(()=>{refreshing=null;});
    return refreshing;
  }
  const schedule=()=>{if(autoRefresh) void refreshDue().catch(()=>{});};
  const rates=new Map();
  const allowedOrigin=origin => !origin || origin===base.origin || allowedOrigins.includes(origin) || (local && (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || /^chrome-extension:\/\/[a-p]{32}$/.test(origin)));
  const server=http.createServer(async(request,response)=>{
    const send=(status,body,headers={})=>{ response.writeHead(status,{...jsonHeaders,...headers});response.end(body===undefined ? undefined : typeof body==='string' ? body : JSON.stringify(body));};
    try {
      const origin=request.headers.origin;
      if(!allowedOrigin(origin)) throw fail('此客户端来源未获服务允许',403);
      if(origin) {response.setHeader('Access-Control-Allow-Origin',origin);response.setHeader('Vary','Origin');}
      if(request.method==='OPTIONS') {send(204,undefined,{'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization, X-Create-Key','Access-Control-Max-Age':'600'});return;}
      const url=new URL(request.url,'http://internal.invalid');
      if(request.method==='GET' && url.pathname==='/health') {send(200,{ok:true,demo});return;}
      if(request.method==='GET' && url.pathname==='/api/games') {send(200,{games,demo,localOnly:local});return;}
      const feed=url.pathname.match(/^\/cal\/([\w-]+)\/([\w-]+)\.ics$/);
      if(feed && ['GET','HEAD'].includes(request.method)) {
        const subscription=state.subscriptions[feed[1]];
        if(!subscription || !equal(feed[2],subscription.readToken)) throw fail('订阅不存在',404);
        if(subscription.preferences.games.every(x=>!state.profiles[x.profileKey]?.completedAt)) throw fail('日历正在首次更新，请稍后重试',503);
        const ics=renderCalendar(subscription,state.profiles,now()), etag='"'+hash(ics)+'"';
        if(request.headers['if-none-match']===etag) {send(304);return;}
        send(200,request.method==='HEAD' ? undefined : ics,{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'private, max-age=60','ETag':etag});return;
      }
      // Serve explicit client assets only; database and vendor source remain private.
      if(request.method==='GET' && url.pathname==='/') {send(302,undefined,{Location:'/settings/'});return;}
      const assets={'/settings/':['../client/settings.html','text/html; charset=utf-8'],'/settings/subscription-ui.js':['../client/subscription-ui.js','text/javascript; charset=utf-8'],'/settings/qr.js':['../client/qr.js','text/javascript; charset=utf-8'],'/preview/':['../client/preview.html','text/html; charset=utf-8'],'/preview/subscription-ui.js':['../client/subscription-ui.js','text/javascript; charset=utf-8'],'/preview/qr.js':['../client/qr.js','text/javascript; charset=utf-8']};
      if(request.method==='GET' && assets[url.pathname]) {const [file,type]=assets[url.pathname];send(200,readFileSync(new URL(file,import.meta.url),'utf8'),{'Content-Type':type,'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:"});return;}
      if(!url.pathname.startsWith('/api/subscriptions')) throw fail('接口不存在',404);
      const ip=request.socket.remoteAddress, minute=Math.floor(now()/60000), rate=rates.get(ip);
      if(!rate || rate.minute!==minute) rates.set(ip,{minute,count:1}); else if(++rate.count>120) throw fail('操作过于频繁',429);
      if(rates.size>1000) for(const [key,value] of rates) if(value.minute!==minute) rates.delete(key);
      if(request.method==='POST' && url.pathname==='/api/subscriptions') {
        if(!equal(String(request.headers['x-create-key'] || ''),createKey)) throw fail('创建码无效',401);
        if(Object.keys(state.subscriptions).length>=100) throw fail('初版订阅数量已达上限',503);
        const preferences=normalize(await readJSON(request)), id=token(), editToken=token();
        const subscription={id,editHash:hash(editToken),readToken:token(),preferences,revision:1};
        state.subscriptions[id]=subscription;ensureProfiles(preferences);save();schedule();
        send(201,{...view(subscription),editToken});return;
      }
      const match=url.pathname.match(/^\/api\/subscriptions\/([\w-]+)$/);
      const subscription=match && state.subscriptions[match[1]];
      const editToken=String(request.headers.authorization || '').replace(/^Bearer /,'');
      if(!subscription || !equal(hash(editToken),subscription.editHash)) throw fail('管理码无效或订阅已删除',401);
      if(request.method==='GET') {send(200,view(subscription));return;}
      if(request.method==='PUT') {
        const body=await readJSON(request);
        if(body.revision!==subscription.revision) throw fail('另一端已修改设置，请重新读取后再保存',409);
        const preferences=normalize(body.preferences);
        subscription.preferences=preferences;subscription.revision++;ensureProfiles(preferences);prune();save();schedule();send(200,view(subscription));return;
      }
      if(request.method==='DELETE') {delete state.subscriptions[subscription.id];prune();save();send(200,{deleted:true});return;}
      throw fail('请求方法不受支持',405);
    } catch(error) {send(error.status || 500,{error:error.status ? error.message : '服务暂时无法完成操作'});}
  });
  const timer=autoRefresh ? setInterval(schedule,60000) : null;
  timer?.unref();schedule();
  return {server,state,games,refreshDue,view,close:async()=>{if(timer)clearInterval(timer);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));if(refreshing)await refreshing;}};
}
