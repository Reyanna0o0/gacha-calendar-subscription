import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createService} from '../src/service.mjs';
import {calendarFeedPath,gameReadToken,parseCalendarPath} from '../src/feeds.mjs';

test('per-game read credentials and paths are stable, scoped and distinct from the combined credential',()=>{
  const id='A'.repeat(32),token='B'.repeat(32),first=gameReadToken(token,'one');
  assert.equal(first.length,32);assert.equal(first,gameReadToken(token,'one'));
  assert.notEqual(first,token);assert.notEqual(first,gameReadToken(token,'two'));
  assert.notEqual(first,gameReadToken('C'.repeat(32),'one'));
  assert.deepEqual(parseCalendarPath(calendarFeedPath(id,token)),{id,token,gameId:null});
  assert.deepEqual(parseCalendarPath(calendarFeedPath(id,token,'one')),{id,token:first,gameId:'one'});
  assert.equal(parseCalendarPath('/cal/'+id+'/'+token+'/../one.ics'),null);
});

test('game feeds persist through title/layout changes, removal and re-addition without granting wider access',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-split-test-')),at=Date.now();
  const games=['one','two'].map(id=>({id,name:'游戏'+id,source:'官方',eventSource:'官方',altSources:[],eventAltSources:[]}));
  let pendingTwo=true;
  const factory=({storage})=>({async listGames(){return games;},async refresh(){const id=(await storage.get('shown'))[0];if(id==='two'&&pendingTwo)throw Error('fixture pending');return {games:{[id]:{events:[{title:'共同活动',startTs:at-1000,endTs:at+86400000}],gacha:[]}}};}});
  const app=await createService({filename:path.join(temp,'state.json'),publicURL:'https://example.test',createKey:'isolated-split-test',engineFactory:factory,now:()=>at,autoRefresh:false});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+app.server.address().port;
  const request=(route,init={})=>fetch(origin+new URL(route,origin).pathname,{...init,headers:{'Content-Type':'application/json',...init.headers}});
  try{
    const prefs={name:'合并日历',mode:'range',kinds:['event'],games:games.map(({id})=>({id})),subscriptionMode:'per-game'};
    const created=await(await request('/api/subscriptions',{method:'POST',headers:{'X-Create-Key':'isolated-split-test'},body:JSON.stringify(prefs)})).json();
    assert.equal(created.gameFeeds.length,2);const [one,two]=created.gameFeeds;
    assert.equal((await request(one.feedURL)).status,503);
    await app.refreshDue(true);
    const first=await request(one.feedURL),oneICS=(await first.text()).replace(/\r\n /g,'');assert.equal(first.status,200);
    assert.match(oneICS,/X-WR-CALNAME:游戏one/);assert.match(oneICS,/SUMMARY:共同活动\r/);assert.doesNotMatch(oneICS,/游戏two/);
    assert.equal((await request(two.feedURL)).status,503,'another game being ready cannot publish an empty first feed');
    pendingTwo=false;await app.refreshDue(true);assert.equal((await request(two.feedURL)).status,200);
    assert.equal((await request(one.feedURL,{method:'HEAD'})).status,200);
    assert.equal((await request(one.feedURL,{headers:{'If-None-Match':first.headers.get('etag')}})).status,304);
    assert.equal((await request(one.feedURL.replace('/one.ics','/two.ics'))).status,404);
    assert.equal((await request(one.feedURL.replace('/one.ics','.ics'))).status,404);
    assert.equal((await request(created.feedURL.replace('.ics','/one.ics'))).status,404);
    const route='/api/subscriptions/'+created.id,auth={Authorization:'Bearer '+created.editToken};
    const token= parseCalendarPath(new URL(one.feedURL).pathname).token;
    assert.equal((await request(route,{headers:{Authorization:'Bearer '+token}})).status,401);
    let revision=created.revision;
    const save=async preferences=>{const result=await request(route,{method:'PUT',headers:auth,body:JSON.stringify({revision,preferences})});assert.equal(result.status,200);const view=await result.json();revision=view.revision;assert.equal(view.feedURL,created.feedURL);return view;};
    const changed=await save({...prefs,subscriptionMode:'combined',titleStyle:'activity'});
    assert.equal(changed.gameFeeds[0].feedURL,one.feedURL);assert.equal(changed.gameFeeds[1].feedURL,two.feedURL);
    const combined=(await(await request(created.feedURL)).text()).replace(/\r\n /g,'');
    assert.equal((combined.match(/SUMMARY:共同活动\r/g)||[]).length,2);
    assert.match(combined,/UID:/);assert.match(combined,/SEQUENCE:1/);
    const next=await request(one.feedURL,{headers:{'If-None-Match':first.headers.get('etag')}});assert.equal(next.status,200);
    assert.equal((await next.text()).match(/UID:([^\r]+)/)[1],oneICS.match(/UID:([^\r]+)/)[1]);
    const removed=await save({...prefs,games:[{id:'two'}]});assert.equal(removed.gameFeeds.length,1);
    const empty=await request(one.feedURL);assert.equal(empty.status,200);const emptyICS=await empty.text();assert.match(emptyICS,/X-WR-CALNAME:游戏one/);assert.doesNotMatch(emptyICS,/BEGIN:VEVENT/);
    const restored=await save(prefs);assert.equal(restored.gameFeeds[0].feedURL,one.feedURL);await app.refreshDue(true);assert.match(await(await request(one.feedURL)).text(),/BEGIN:VEVENT/);
    await request(route,{method:'DELETE',headers:auth});assert.equal((await request(one.feedURL)).status,404);assert.equal((await request(created.feedURL)).status,404);
  }finally{await app.close();fs.rmSync(temp,{recursive:true,force:true});}
});
