import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';

const root=process.cwd(),temp=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-pages-test-'));
const cli=path.join(root,'node_modules/wrangler/bin/wrangler.js'),persist=path.join(temp,'state'),origin='http://127.0.0.1:8793';
const config=JSON.parse(fs.readFileSync('cloudflare/pages/wrangler.jsonc','utf8'));
config.pages_build_output_dir=path.join(root,'cloudflare/pages-dist');config.vars.PUBLIC_URL=origin;config.vars.CREATE_KEY='pages-test-create-key-never-for-production';config.d1_databases[0].database_id=randomUUID();
fs.writeFileSync(path.join(temp,'wrangler.jsonc'),JSON.stringify(config));
const id='A'.repeat(32),read='B'.repeat(32),edit='C'.repeat(32),hash=x=>createHash('sha256').update(x).digest('hex'),key=hash(JSON.stringify(['fgo','',''])).slice(0,32);
const prefs={name:'Pages 测试日历',mode:'range',kinds:['event'],games:[{id:'fgo',gachaSource:'',eventSource:'',profileKey:key}]},now=Date.now();
const profile={checkedAt:now,health:'测试夹具',items:[{uid:'pages-runtime-fixture',side:'event',title:'运行时验证',gameId:'fgo',gameName:'Fate/Grand Order',startTs:null,endTs:now+86400000,sequence:0,modifiedAt:now,raw:'测试数据',stale:false}]};
const sql=x=>"'"+String(x).replace(/'/g,"''")+"'";
fs.writeFileSync(path.join(temp,'seed.sql'),fs.readFileSync('cloudflare/migrations/0001_subscriptions.sql','utf8')+`\nINSERT INTO subscriptions VALUES(${[id,hash(edit),read,JSON.stringify(prefs)].map(sql).join(',')},1);\nINSERT INTO profiles VALUES(${[key,JSON.stringify(profile)].map(sql).join(',')},${now});`);
const env={...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_PATH:path.join(temp,'wrangler.log'),CI:'1'};
let child,logs='';const checks=[];
const checked=name=>{checks.push({name,passed:true});console.log('PASS '+name);};
const api=(route,init={})=>fetch(origin+route,{...init,signal:AbortSignal.timeout(10000)});
try {
  const seeded=spawnSync(process.execPath,[cli,'d1','execute','DB','--local','--persist-to',persist,'--file',path.join(temp,'seed.sql'),'--yes'],{cwd:temp,env,encoding:'utf8'});
  assert.equal(seeded.status,0,seeded.stderr||seeded.stdout);
  child=spawn(process.execPath,[cli,'pages','dev','--ip','127.0.0.1','--port','8793','--inspector-port','0','--persist-to',persist,'--log-level','error'],{cwd:temp,env,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',v=>logs+=v);child.stderr.on('data',v=>logs+=v);
  let ready=false;for(let n=0;n<120;n++){if(child.exitCode!==null)throw Error(logs);try{if((await api('/health')).ok){ready=true;break;}}catch{}await wait(250);}assert(ready,logs);
  checked('真实 Pages 运行时能够读取隔离 D1');
  const page=await api('/settings/');assert.equal(page.status,200);assert.match(await page.text(),/我的二游日历/);assert.match(page.headers.get('content-security-policy'),/connect-src 'self'/);checked('Pages 静态资源与页面安全响应头正常');
  const route='/api/subscriptions/'+id,auth={Authorization:'Bearer '+edit,Origin:origin};
  assert.equal((await api(route)).status,401);assert.equal((await api('/internal/jobs', {headers:auth})).status,404);assert.equal((await api('/api/games',{headers:{Origin:'https://untrusted.example'}})).status,403);checked('管理凭据及来源校验生效，Pages 不暴露抓取入口');
  // pages dev normalizes the request host. Preview-host rejection is checked
  // against the real deployment URL after publishing, not simulated via Host.
  const view=await (await api(route,{headers:auth})).json();assert.equal(view.events,1);assert.equal(view.feedURL,origin+'/cal/'+id+'/'+read+'.ics');checked('已有 D1 订阅生成当前入口链接');
  const feed=new URL(view.feedURL).pathname,r=await api(feed),ics=await r.text();assert.equal(r.status,200);assert.match(ics,/SUMMARY:Fate\/Grand Order · 运行时验证/);assert.equal((await api(feed,{headers:{'If-None-Match':r.headers.get('etag')}})).status,304);checked('ICS 与条件请求在 Pages 正常工作');assert.doesNotMatch(ics,/19700101|DTEND:/);checked('Pages 对未知开始时刻只输出已知结束提醒');
  const updated=await api(route,{method:'PUT',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({revision:1,preferences:{...prefs,name:'已保存的测试日历'}})});assert.equal(updated.status,200);assert.equal((await updated.json()).feedURL,view.feedURL);
  const fresh=await api(feed,{headers:{'If-None-Match':r.headers.get('etag')}});assert.equal(fresh.status,200);assert.match(await fresh.text(),/X-WR-CALNAME:已保存的测试日历/);checked('保存设置保留同一链接，旧缓存得到新内容');
  assert.equal((await api(feed,{method:'HEAD'})).status,200);checked('日历 HEAD 请求可用');
  assert.equal((await api(route+'/items?game=fgo')).status,401);
  assert.equal((await api(route+'/items?game=hsr',{headers:auth})).status,404);
  const inventory=await (await api(route+'/items?game=fgo',{headers:auth})).json();assert.equal(inventory.items.length,1);checked('活动列表受管理权限保护，仅返回已订阅游戏');
  const save=async(revision,preferences)=>{const r=await api(route,{method:'PUT',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({revision,preferences})});assert.equal(r.status,200);return r.json();};
  const ended=await save(2,{...prefs,mode:'end'});assert.equal(ended.feedURL,view.feedURL);
  const endICS=await (await api(feed)).text();assert.match(endICS,/· 结束/);assert.doesNotMatch(endICS,/DTEND:/);checked('仅结束时间通过真实 Pages 与 D1 输出');
  const selected=await save(3,{...prefs,games:[{id:'fgo',excludedItems:[inventory.items[0].uid]}]});assert.equal(selected.events,0);
  const excluded=await api(feed,{headers:{'If-None-Match':r.headers.get('etag')}});assert.equal(excluded.status,200);assert.doesNotMatch(await excluded.text(),/BEGIN:VEVENT/);
  const legacy=await save(4,{...prefs,name:'旧客户端保存'});assert.equal(legacy.events,0,'旧客户端不能清空详细勾选');
  const restored=await save(5,{...prefs,games:[{id:'fgo',excludedItems:[]}]});assert.equal(restored.events,1);assert.equal(restored.feedURL,view.feedURL);checked('逐项取消和恢复更新同一订阅，兼容旧客户端保存');
  const split=restored.gameFeeds[0],splitPath=new URL(split.feedURL).pathname,splitResponse=await api(splitPath),splitICS=await splitResponse.text();
  assert.equal(splitResponse.status,200);assert.match(splitICS,/X-WR-CALNAME:Fate\/Grand Order/);assert.match(splitICS,/SUMMARY:运行时验证 · 结束/);assert.doesNotMatch(splitICS,/SUMMARY:Fate/);
  assert.equal(splitICS.match(/UID:([^\r]+)/)[1],endICS.match(/UID:([^\r]+)/)[1]);
  assert.equal((await api(splitPath,{method:'HEAD'})).status,200);assert.equal((await api(splitPath,{headers:{'If-None-Match':splitResponse.headers.get('etag')}})).status,304);
  assert.equal((await api(splitPath.replace('/fgo.ics','/hsr.ics'))).status,404);assert.equal((await api(splitPath.replace('/fgo.ics','.ics'))).status,404);
  checked('Pages 支持固定分游戏链接、简洁标题、同一 UID 与条件读取');
  const compact=await save(6,{...prefs,titleStyle:'activity',subscriptionMode:'per-game'});assert.equal(compact.feedURL,view.feedURL);assert.equal(compact.gameFeeds[0].feedURL,split.feedURL);
  const compactICS=await(await api(feed)).text();assert.match(compactICS,/SUMMARY:运行时验证 · 结束/);assert.doesNotMatch(compactICS,/SUMMARY:Fate/);
  const removed=await save(7,{...prefs,games:[{id:'hsr'}]});assert.equal(removed.preferences.titleStyle,'activity');assert.equal(removed.preferences.subscriptionMode,'per-game');
  const empty=await api(splitPath);assert.equal(empty.status,200);assert.doesNotMatch(await empty.text(),/BEGIN:VEVENT/);
  assert.equal((await api(new URL(removed.gameFeeds[0].feedURL).pathname)).status,503);
  const readded=await save(8,prefs);assert.equal(readded.gameFeeds[0].feedURL,split.feedURL);assert.equal((await api(splitPath)).status,200);
  checked('Pages 移除游戏清空原日历，重新关注沿用原链接，新游戏单独等待首次更新');

} finally {
  if(child&&child.exitCode===null)await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});
  fs.mkdirSync('Evidence',{recursive:true});fs.writeFileSync('Evidence/pages-local-checks.json',JSON.stringify({checkedAt:new Date().toISOString(),checks,boundary:'真实本地 Pages 运行时，隔离 D1 与明确测试数据；不修改生产订阅'},null,2)+'\n');
  fs.rmSync(temp,{recursive:true,force:true});
}
