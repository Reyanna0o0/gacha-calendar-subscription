import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createService} from '../src/service.mjs';
import {groupReadToken,groupFeedPath,gameReadToken,parseCalendarPath} from '../src/feeds.mjs';

test('group credentials are stable and separated from individual-game and combined credentials',()=>{
  const id='A'.repeat(32),read='B'.repeat(32),group='group-primary-0001',token=groupReadToken(read,group);
  assert.equal(token.length,32);assert.equal(token,groupReadToken(read,group));
  assert.notEqual(token,read);assert.notEqual(token,gameReadToken(read,group));
  assert.notEqual(token,groupReadToken(read,'group-secondary-02'));
  assert.deepEqual(parseCalendarPath(groupFeedPath(id,read,group)),{id,token,gameId:null,groupId:group});
});

test('custom group links survive renaming, member changes, restart and clearing while retaining selections',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-groups-')),filename=path.join(temp,'state.json'),at=Date.now();
  const games=['one','two','three'].map(id=>({id,name:'游戏'+id,source:'官方',eventSource:'官方',altSources:[],eventAltSources:[]}));
  const factory=({storage})=>({async listGames(){return games;},async refresh(){const id=(await storage.get('shown'))[0];return {games:{[id]:{events:[{title:'共同活动',startTs:at-1000,endTs:at+86400000},{title:'限时签到',startTs:at-1000,endTs:at+172800000}],gacha:[]}}};}});
  const config={filename,publicURL:'https://example.test',createKey:'isolated-group-test',engineFactory:factory,now:()=>at,autoRefresh:false};
  let app=await createService(config),origin;
  const start=async()=>{await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+app.server.address().port;};await start();
  const request=(route,init={})=>{const url=new URL(route,origin);return fetch(origin+url.pathname+url.search,{...init,headers:{'Content-Type':'application/json',...init.headers}});};
  const events=ics=>ics.replace(/\r\n /g,'').split('BEGIN:VEVENT\r\n').slice(1).map(text=>({uid:text.match(/^UID:(.+)$/m)[1].trim(),summary:text.match(/^SUMMARY:(.+)$/m)[1].trim()}));
  const groupId='group-primary-0001',otherId='group-secondary-02';
  const base={name:'全部游戏',mode:'range',kinds:['event'],games:games.map(({id})=>({id})),subscriptionMode:'custom',groups:[{id:groupId,name:'一起玩',gameIds:['one','two']}]};
  try{
    const response=await request('/api/subscriptions',{method:'POST',headers:{'X-Create-Key':'isolated-group-test'},body:JSON.stringify(base)});assert.equal(response.status,201);
    const created=await response.json(),route='/api/subscriptions/'+created.id,auth={Authorization:'Bearer '+created.editToken},link=created.groupFeeds[0].feedURL;
    assert.equal((await request(link)).status,503);await app.refreshDue(true);
    const initialResponse=await request(link),initial=await initialResponse.text(),rows=events(initial),combined=events(await(await request(created.feedURL)).text());
    assert.equal(initialResponse.status,200);assert.match(initial,/X-WR-CALNAME:一起玩/);assert.equal(rows.length,4);assert.ok(rows.every(row=>!row.summary.startsWith('游戏three')));
    assert.ok(rows.every(row=>combined.some(item=>item.uid===row.uid&&item.summary===row.summary)));
    assert.equal((await request(link,{method:'HEAD'})).status,200);assert.equal((await request(link,{headers:{'If-None-Match':initialResponse.headers.get('etag')}})).status,304);
    assert.equal((await request(link.replace(groupId,otherId))).status,404);assert.equal((await request(link.replace('/groups/'+groupId+'.ics','.ics'))).status,404);
    assert.equal((await request(created.gameFeeds[0].feedURL.replace('/one.ics','/groups/'+groupId+'.ics'))).status,404);
    const token=parseCalendarPath(new URL(link).pathname).token;assert.equal((await request(route,{headers:{Authorization:'Bearer '+token}})).status,401);
    let revision=1;
    const save=async preferences=>{const response=await request(route,{method:'PUT',headers:auth,body:JSON.stringify({revision,preferences})});assert.equal(response.status,200,await response.clone().text());const view=await response.json();revision=view.revision;assert.equal(view.feedURL,created.feedURL);assert.deepEqual(view.gameFeeds.map(feed=>feed.feedURL),created.gameFeeds.map(feed=>feed.feedURL));return view;};
    const inventory=await(await request(route+'/items?game=two',{headers:auth})).json();
    const selection=base.games.map(choice=>choice.id==='two'?{...choice,excludedItems:[inventory.items[0].uid]}:choice);
    const renamed=await save({...base,games:selection,titleStyle:'activity',groups:[{id:groupId,name:'常玩组合',gameIds:['two','three']},{id:otherId,name:'单人组',gameIds:['one']}]});
    assert.equal(renamed.groupFeeds[0].feedURL,link);assert.deepEqual(renamed.groupFeeds.map(feed=>feed.events),[3,2]);
    const changedResponse=await request(link,{headers:{'If-None-Match':initialResponse.headers.get('etag')}});assert.equal(changedResponse.status,200);const changed=await changedResponse.text(),changedRows=events(changed);
    assert.match(changed,/X-WR-CALNAME:常玩组合/);assert.equal(changedRows.length,3);assert.ok(changedRows.every(event=>!event.summary.startsWith('游戏')));
    assert.ok(!changed.includes(inventory.items[0].uid));assert.ok(changedRows.every(event=>combined.some(old=>old.uid===event.uid)));
    const beforeRestart=changed;await app.close();app=await createService(config);await start();assert.equal(await(await request(link)).text(),beforeRestart);
    const legacy={name:base.name,mode:base.mode,kinds:base.kinds,games:base.games};
    const preserved=await save(legacy);assert.deepEqual(preserved.preferences.groups,renamed.preferences.groups);assert.equal(preserved.preferences.titleStyle,'activity');
    assert.equal(preserved.preferences.games[1].excludedItems[0],inventory.items[0].uid);
    const empty=await save({...legacy,groups:[{id:groupId,name:'常玩组合',gameIds:[]}]});assert.equal(empty.groupFeeds[0].feedURL,link);assert.equal(empty.groupFeeds[0].ready,true);
    const emptyResponse=await request(link);assert.equal(emptyResponse.status,200);assert.match(await emptyResponse.text(),/X-WR-CALNAME:常玩组合/);assert.equal(empty.groupFeeds[0].events,0);
    await save({...legacy,groups:[{id:groupId,name:'常玩组合',gameIds:['three']}]});assert.equal(events(await(await request(link)).text()).length,2);
    await save({...legacy,groups:[]});const deleted=await request(link);assert.equal(deleted.status,200);assert.doesNotMatch(await deleted.text(),/BEGIN:VEVENT/);
    const another=await save({...legacy,groups:[{id:'brand-new-group-01',name:'常玩组合',gameIds:['three']}]});assert.notEqual(another.groupFeeds[0].feedURL,link);assert.equal(events(await(await request(link)).text()).length,0);
    await request(route,{method:'DELETE',headers:auth});assert.equal((await request(link)).status,404);
  }finally{await app.close();fs.rmSync(temp,{recursive:true,force:true});}
});
