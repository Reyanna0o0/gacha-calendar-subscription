import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {refreshCloudflare} from './refresh-cloudflare.mjs';
import catalog from '../cloudflare/catalog.json' with {type:'json'};

const root=process.cwd(),temp=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-edge-test-')),persist=path.join(temp,'state');
const cli=path.join(root,'node_modules/wrangler/bin/wrangler.js'),config=path.join(root,'cloudflare/wrangler.jsonc');
const CREATE='test-creation-key-not-for-production-0001',SYNC='test-refresh-key-not-for-production-00002';
const origin='http://127.0.0.1:8791',publicURL='https://calendar.example';
const env={...process.env,WRANGLER_SEND_METRICS:'false',CI:'1'};
let worker,logs='',future=Date.now(),sourceFailed=false;
const checks=[],checked=name=>{checks.push({name,passed:true});console.log('PASS '+name);};
const api=(route,method='GET',body,headers={})=>fetch(origin+route,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});
async function start(){
  worker=spawn(process.execPath,[cli,'dev','--config',config,'--local','--ip','127.0.0.1','--port','8791','--inspector-port','0','--persist-to',persist,'--var',`CREATE_KEY:${CREATE}`,'--var',`SYNC_KEY:${SYNC}`,'--var',`PUBLIC_URL:${publicURL}`,'--log-level','error'],{cwd:root,env,stdio:['ignore','pipe','pipe']});
  worker.stdout.on('data',chunk=>logs+=chunk);worker.stderr.on('data',chunk=>logs+=chunk);
  for(let n=0;n<120;n++){if(worker.exitCode!==null)throw new Error(logs);try{if((await api('/health')).ok)return;}catch{}await wait(250);}
  throw new Error('Worker emulator failed to start: '+logs.slice(-3000));
}
async function stop(){if(!worker || worker.exitCode!==null)return;const child=worker;await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});worker=null;}
const factory=()=>({async listGames(){return catalog;},async refresh(){return {games:{fgo:{gacha:[],events:[{title:'部署验证活动',startTs:future-3600000,endTs:future+86400000,raw:'测试数据'},{title:'更新后活动',startTs:null,endTs:future+2*86400000,raw:'版本更新后',phase:{kind:'claim',startTs:null,endTs:future+3*86400000,show:'更新后活动 兑换截止',raw:'独立兑换时间'}}],eventFail:sourceFailed?{kind:'down'}:null,gachaFail:null}}};}});
try {
  const migrated=spawnSync(process.execPath,[cli,'d1','execute','DB','--config',config,'--local','--persist-to',persist,'--file',path.join(root,'cloudflare/migrations/0001_subscriptions.sql'),'--yes'],{cwd:root,env,encoding:'utf8'});
  assert.equal(migrated.status,0,migrated.stderr || migrated.stdout);await start();checked('真实 Worker 本地运行时与 D1 迁移成功');
  assert.equal((await api('/settings/')).status,200);
  assert.match(await (await api('/settings/')).text(),/我的二游日历/);
  assert.equal((await api('/.data/subscriptions.json')).status,404);checked('设置页面可访问，数据库路径不公开');
  const prefs={name:'部署验证日历',mode:'range',kinds:['event'],games:[{id:'fgo'}]};
  assert.equal((await api('/api/subscriptions','POST',prefs)).status,401);
  assert.equal((await api('/api/games','GET',undefined,{Origin:'https://untrusted.example'})).status,403);
  const response=await api('/api/subscriptions','POST',prefs,{'X-Create-Key':CREATE,Origin:publicURL});assert.equal(response.status,201,await response.clone().text());
  const created=await response.json(),route='/api/subscriptions/'+created.id,feed=new URL(created.feedURL).pathname,auth={Authorization:'Bearer '+created.editToken,Origin:publicURL};
  assert.ok(created.feedURL.startsWith(publicURL+'/cal/'));checked('同源创建成功，返回 HTTPS 固定链接');
  assert.equal((await api(route,'GET',undefined,{Authorization:'Bearer '+new URL(created.feedURL).pathname.split('/')[3].replace('.ics','')})).status,401);
  assert.equal((await api('/internal/jobs')).status,401);
  assert.equal((await api('/internal/jobs','GET',undefined,auth)).status,401);checked('只读、管理和刷新凭据相互隔离');
  assert.equal((await api(feed)).status,503);checked('首次抓取前不返回误导的空日历');
  const second=await (await api('/api/subscriptions','POST',prefs,{'X-Create-Key':CREATE})).json();
  await api('/api/subscriptions/'+second.id,'PUT',{revision:1,preferences:{...prefs,games:[{id:'fgo',mode:'end',selection:'selected',includedItems:[]}]}},{Authorization:'Bearer '+second.editToken});
  const jobs=await (await api('/internal/jobs','GET',undefined,{Authorization:'Bearer '+SYNC})).json();assert.equal(jobs.jobs.length,1);assert.ok(!('includedItems' in jobs.jobs[0]));checked('不同订阅的活动选择仍共享同一次来源抓取');
  const firstSync=await refreshCloudflare({origin,key:SYNC,engineFactory:factory,now:()=>future});assert.equal(firstSync.profiles,1);assert.equal(firstSync.completed,1);checked('两份订阅共享一次抓取，Node 任务上传 D1 成功');
  const firstResponse=await api(feed),ics=await firstResponse.text();assert.equal(firstResponse.status,200);assert.match(ics,/SUMMARY:Fate\/Grand Order · 部署验证活动/);
  const uid=ics.match(/UID:([^\r]+)/)[1];assert.equal((await api(feed,'GET',undefined,{'If-None-Match':firstResponse.headers.get('etag')})).status,304);checked('ICS 内容、UID 和 ETag 可读取');
  assert.match(ics.replace(/\r\n /g,''),/更新后活动 兑换截止/);assert.doesNotMatch(ics,/19700101/);checked('未知开始时间和独立兑换阶段通过真实 D1 上传与 ICS 输出');
  future+=1000;await refreshCloudflare({origin,key:SYNC,engineFactory:factory,now:()=>future});const changed=await (await api(feed)).text();assert.equal(changed.match(/UID:([^\r]+)/)[1],uid);assert.match(changed,/SEQUENCE:1/);checked('来源改期保留同一 UID 并增加修订号');
  sourceFailed=true;future+=1000;await refreshCloudflare({origin,key:SYNC,engineFactory:factory,now:()=>future});assert.match(await (await api(feed)).text(),/保留上次成功数据/);checked('来源失败后继续提供旧日程并标记');
  const update=await api(route,'PUT',{revision:1,preferences:{...prefs,name:'更新后的日历'}},auth);assert.equal(update.status,200);assert.equal((await update.json()).feedURL,created.feedURL);
  assert.equal((await api(route,'PUT',{revision:1,preferences:prefs},auth)).status,409);checked('修改设置链接不变，并拒绝旧客户端覆盖');
  await stop();await start();assert.match(await (await api(feed)).text(),/X-WR-CALNAME:更新后的日历/);assert.equal((await (await api(route,'GET',undefined,auth)).json()).revision,2);checked('Worker 重启后 D1 保留订阅、数据和管理权限');
  const current=await(await api(route,'GET',undefined,auth)).json(),split=current.gameFeeds[0],splitPath=new URL(split.feedURL).pathname;
  const splitResponse=await api(splitPath),splitICS=(await splitResponse.text()).replace(/\r\n /g,'');assert.equal(splitResponse.status,200);
  assert.match(splitICS,/X-WR-CALNAME:Fate\/Grand Order/);assert.match(splitICS,/SUMMARY:部署验证活动\r/);assert.doesNotMatch(splitICS,/SUMMARY:Fate/);
  assert.equal(splitICS.match(/UID:([^\r]+)/)[1],uid);
  assert.equal((await api(splitPath,'HEAD')).status,200);assert.equal((await api(splitPath,'GET',undefined,{'If-None-Match':splitResponse.headers.get('etag')})).status,304);
  assert.equal((await api(splitPath.replace('/fgo.ics','/hsr.ics'))).status,404);assert.equal((await api(splitPath.replace('/fgo.ics','.ics'))).status,404);
  checked('Worker 分游戏日历省略游戏前缀，保持原 UID 与独立链接权限');
  const compact=await api(route,'PUT',{revision:2,preferences:{...prefs,subscriptionMode:'per-game',titleStyle:'activity'}},auth);assert.equal(compact.status,200);
  const compactView=await compact.json();assert.equal(compactView.gameFeeds[0].feedURL,split.feedURL);assert.equal(compactView.feedURL,created.feedURL);
  const compactICS=(await(await api(feed)).text()).replace(/\r\n /g,'');assert.match(compactICS,/SUMMARY:部署验证活动\r/);assert.doesNotMatch(compactICS,/SUMMARY:Fate/);
  const oldClient=await(await api(route,'PUT',{revision:3,preferences:prefs},auth)).json();assert.equal(oldClient.preferences.titleStyle,'activity');assert.equal(oldClient.preferences.subscriptionMode,'per-game');
  checked('Worker 保存简洁标题和拆分方式，旧客户端保存继续保留新选项');
  let groupRevision=oldClient.revision;
  const saveGroup=async preferences=>{const response=await api(route,'PUT',{revision:groupRevision,preferences},auth);assert.equal(response.status,200);const view=await response.json();groupRevision=view.revision;return view;};
  const groupID='group-worker-0001',group={id:groupID,name:'常玩游戏',gameIds:['fgo']};
  const grouped=await saveGroup({...prefs,subscriptionMode:'custom',groups:[group]}),groupPath=new URL(grouped.groupFeeds[0].feedURL).pathname;
  const groupResponse=await api(groupPath),groupICS=(await groupResponse.text()).replace(/\r\n /g,'');assert.equal(groupResponse.status,200);assert.match(groupICS,/X-WR-CALNAME:常玩游戏/);assert.match(groupICS,/SUMMARY:部署验证活动\r/);
  assert.equal(groupICS.match(/UID:([^\r]+)/)[1],uid);
  assert.equal((await api(groupPath,'HEAD')).status,200);assert.equal((await api(groupPath,'GET',undefined,{'If-None-Match':groupResponse.headers.get('etag')})).status,304);
  assert.equal((await api(groupPath.replace(groupID,'group-worker-0002'))).status,404);assert.equal((await api(groupPath.replace('/groups/'+groupID+'.ics','.ics'))).status,404);
  await stop();await start();assert.equal((await(await api(route,'GET',undefined,auth)).json()).groupFeeds[0].feedURL,grouped.groupFeeds[0].feedURL);
  const renamed=await saveGroup({...prefs,groups:[{...group,name:'重新命名'}]});assert.equal(renamed.groupFeeds[0].feedURL,grouped.groupFeeds[0].feedURL);assert.match(await(await api(groupPath)).text(),/X-WR-CALNAME:重新命名/);
  const legacyGroup=await saveGroup(prefs);assert.deepEqual(legacyGroup.preferences.groups,renamed.preferences.groups);
  const cleared=await saveGroup({...prefs,groups:[{...group,name:'重新命名',gameIds:[]}]});assert.equal(cleared.groupFeeds[0].ready,true);assert.equal(cleared.groupFeeds[0].feedURL,grouped.groupFeeds[0].feedURL);assert.doesNotMatch(await(await api(groupPath)).text(),/BEGIN:VEVENT/);
  await saveGroup({...prefs,groups:[group]});assert.match(await(await api(groupPath)).text(),/BEGIN:VEVENT/);
  await saveGroup({...prefs,groups:[]});assert.equal((await api(groupPath)).status,200);assert.doesNotMatch(await(await api(groupPath)).text(),/BEGIN:VEVENT/);
  checked('Worker 分组链接在改名、清空、重新加入和重启后保持固定，旧客户端保留分组');
  await api(route,'DELETE',undefined,auth);assert.equal((await api(feed)).status,404);
  assert.equal((await api(groupPath)).status,404);
  assert.equal((await api(splitPath)).status,404);
  await api('/api/subscriptions/'+second.id,'DELETE',undefined,{Authorization:'Bearer '+second.editToken});
  assert.deepEqual((await (await api('/internal/jobs','GET',undefined,{Authorization:'Bearer '+SYNC})).json()).jobs,[]);checked('删除订阅使原链接失效，停止无引用来源抓取');
} finally {
  await stop();fs.mkdirSync('Evidence',{recursive:true});fs.writeFileSync('Evidence/cloudflare-local-checks.json',JSON.stringify({checkedAt:new Date().toISOString(),checks,boundary:'真实本地 Workers 运行时与 D1 持久存储，抓取数据为测试夹具；未部署云端或验证 iPhone'},null,2)+'\n');fs.rmSync(temp,{recursive:true,force:true});
}
