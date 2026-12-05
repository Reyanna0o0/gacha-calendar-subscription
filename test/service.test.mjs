import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createService } from '../src/service.mjs';
import { reconcile,renderCalendar,DAY } from '../src/calendar.mjs';
import { allowedSourceURL } from '../src/transport.mjs';

const NOW=Date.UTC(2026,11,2,4), KEY='local-test-create-key';
const registry=[{id:'one',name:'示例游戏',source:'官方',eventSource:'官方',altSources:[{label:'Wiki',value:'https://wiki.biligame.com/one'}],eventAltSources:[]},{id:'two',name:'游戏二',source:'官方',eventSource:'官方',altSources:[],eventAltSources:[]}];
const prefs={name:'我的二游日历',games:[{id:'one'}],mode:'range',kinds:['gacha','event']};
const eventRow={title:'中文活动,测试;换行\n换行',startTs:NOW-DAY,endTs:NOW+DAY,raw:'12-01 ~ 12-03'};
let current={name:'示例游戏',gacha:[],events:[eventRow],gachaFail:null,eventFail:null};
let calls=0;
function factory({storage}) {return {async listGames(){return registry;},async refresh(){calls++;const id=(await storage.get('shown'))[0];return {games:{[id]:current}};}};}

test('subscription lifecycle, persistence, authority and shared refresh',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-sub-test-'));
  const filename=path.join(dir,'state.json');
  let app=await createService({filename,publicURL:'http://127.0.0.1:8787',createKey:KEY,engineFactory:factory,now:()=>NOW,autoRefresh:false});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  let origin=`http://127.0.0.1:${app.server.address().port}`;
  const request=async(route,method='GET',body,headers={})=>fetch(origin+route,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});
  try {
    assert.equal((await request('/api/subscriptions','POST',prefs)).status,401);
    const response=await request('/api/subscriptions','POST',prefs,{'X-Create-Key':KEY});assert.equal(response.status,201);
    const created=await response.json(),route='/api/subscriptions/'+created.id, feedPath=new URL(created.feedURL).pathname,auth={Authorization:'Bearer '+created.editToken};
    assert.equal((await request(feedPath)).status,503,'first fetch must not publish a misleading empty calendar');
    assert.equal((await request(route)).status,401);
    assert.equal((await request(route,'GET',undefined,{Authorization:'Bearer '+new URL(created.feedURL).pathname.split('/')[3].replace('.ics','')})).status,401,'read token cannot edit');
    assert.equal((await request('/api/games','GET',undefined,{Origin:'https://untrusted.invalid'})).status,403);
    const bad=structuredClone(prefs);bad.games=[{id:'one',gachaSource:'http://127.0.0.1/private'}];
    assert.equal((await request(route,'PUT',{revision:1,preferences:bad},auth)).status,400);
    const second=await (await request('/api/subscriptions','POST',prefs,{'X-Create-Key':KEY})).json();
    calls=0;await app.refreshDue();assert.equal(calls,1,'two subscribers share one source refresh');
    const calendar=await request(feedPath),initial=await calendar.text();assert.match(initial,/BEGIN:VEVENT/);assert.match(initial,/中文活动\\,测试\\;换行\\n换行/);
    assert.equal((await request(route+'/items?game=one')).status,401);
    assert.equal((await request(route+'/items?game=two','GET',undefined,auth)).status,404,'cannot read an unsubscribed source');
    const inventory=await (await request(route+'/items?game=one','GET',undefined,auth)).json();assert.equal(inventory.items.length,1);assert.ok(inventory.items[0].uid);
    assert.equal((await request(feedPath,'GET',undefined,{'If-None-Match':calendar.headers.get('etag')})).status,304);
    const uid=initial.match(/UID:([^\r]+)/)[1];
    current={...current,events:[{...eventRow,endTs:NOW+2*DAY}]};await app.refreshDue(true);
    const delayed=await (await request(feedPath)).text();assert.equal(delayed.match(/UID:([^\r]+)/)[1],uid);assert.match(delayed,/SEQUENCE:1/);
    current={...current,eventFail:{kind:'down'}};await app.refreshDue(true);
    assert.match(await (await request(feedPath)).text(),/保留上次成功数据/);
    const updated=await (await request(route,'PUT',{revision:1,preferences:{...prefs,name:'新的日历',games:[{id:'one'},{id:'two'}]}},auth)).json();
    assert.equal(updated.feedURL,created.feedURL);assert.equal(updated.revision,2);
    assert.equal((await request(route,'PUT',{revision:1,preferences:prefs},auth)).status,409,'stale client cannot overwrite another edit');
    assert.equal(Object.keys(app.state.profiles).length,2);
    const disk=fs.readFileSync(filename,'utf8');assert.ok(!disk.includes(created.editToken),'management secret is hashed on disk');
    await app.close();
    app=await createService({filename,publicURL:'http://127.0.0.1:8787',createKey:KEY,engineFactory:factory,now:()=>NOW,autoRefresh:false});await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${app.server.address().port}`;
    assert.equal((await (await request(route,'GET',undefined,auth)).json()).feedURL,created.feedURL);
    assert.match(await (await request(feedPath)).text(),/X-WR-CALNAME:新的日历/);
    assert.equal((await request(route,'DELETE',undefined,auth)).status,200);
    assert.equal((await request(feedPath)).status,404);
    assert.equal(Object.keys(app.state.profiles).length,1,'unreferenced source settings removed');
    await request('/api/subscriptions/'+second.id,'DELETE',undefined,{Authorization:'Bearer '+second.editToken});
    assert.equal(Object.keys(app.state.profiles).length,0);
  } finally {await app.close();fs.rmSync(dir,{recursive:true,force:true});current={name:'示例游戏',gacha:[],events:[eventRow],gachaFail:null,eventFail:null};}
});

test('calendar identity, boundaries, folding and source safety',()=>{
  const game=registry[0];
  let items=reconcile([],current,game,NOW);
  items=reconcile(items,{...current,events:[{...eventRow,startTs:NOW-2*DAY,endTs:NOW+2*DAY}]},game,NOW+1);
  assert.equal(items.length,1);assert.equal(items[0].sequence,1);
  const identical=reconcile(items,{...current,events:[{...eventRow,startTs:NOW-2*DAY,endTs:NOW+2*DAY}]},game,NOW+2);assert.deepEqual(identical,items);
  const past=reconcile(items,{gacha:[],events:[]},game,NOW+40*DAY);assert.equal(past.length,0);
  const sub={preferences:{...prefs,mode:'milestones',games:[{id:'one',profileKey:'key'}]}};
  const ics=renderCalendar(sub,{key:{items:[{...items[0],title:'中文'.repeat(80),gameName:'游戏😀'.repeat(20)}]}},NOW);
  assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,2);
  for(const line of ics.split('\r\n'))assert.ok(Buffer.byteLength(line)<=75);
  assert.ok(!ics.replace(/\r\n/g,'').includes('\n'));
  assert.throws(()=>allowedSourceURL('https://localhost/'));
  assert.throws(()=>allowedSourceURL('https://hlr.163.com.evil.invalid/'));
  assert.throws(()=>allowedSourceURL('https://x:y@hlr.163.com/'));
  assert.equal(allowedSourceURL('https://hlr.163.com/news/').hostname,'hlr.163.com');
  assert.equal(allowedSourceURL('https://api.atlasacademy.io/export/JP/nice_gacha.json').hostname,'api.atlasacademy.io','direct core sources are also allowed by the server');
});

test('deployed Node service accepts its own settings page origin',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-origin-test-'));
  const app=await createService({filename:path.join(dir,'state.json'),publicURL:'https://calendar.example',createKey:KEY,engineFactory:factory,autoRefresh:false});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${app.server.address().port}`;
  try {
    const response=await fetch(origin+'/api/subscriptions',{method:'POST',headers:{Origin:'https://calendar.example','X-Create-Key':KEY,'Content-Type':'application/json'},body:JSON.stringify(prefs)});
    assert.equal(response.status,201);assert.equal(response.headers.get('access-control-allow-origin'),'https://calendar.example');
    assert.equal((await fetch(origin+'/settings/')).status,200);
    assert.equal((await fetch(origin+'/api/games',{headers:{Origin:'https://untrusted.example'}})).status,403);
  } finally {await app.close();fs.rmSync(dir,{recursive:true,force:true});}
});
