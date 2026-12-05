import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createImageTextReader} from '../src/image-text.mjs';
import {reconcile,calendarEvents,renderCalendar,itemView} from '../src/calendar.mjs';
import {groupCalendarItems} from '../client/subscription-ui.js';
import {validateImageText} from '../src/image-consensus.mjs';

const now=Date.parse('2026-12-05T00:00:00Z'),game={id:'hlr',name:'时空中的绘旅人'};
const row={title:'公主节',startTs:null,endTs:Date.parse('2026-12-10T05:00:00+08:00'),raw:'12月3日更新后-12月10日05:00',url:'https://www.taptap.cn/moment/877243136353504416',phase:{kind:'claim',startTs:null,endTs:Date.parse('2026-12-12T05:00:00+08:00'),show:'公主节 兑换截止',raw:'12月3日更新后-12月12日05:00'}};
test('unknown starts produce only real deadlines, including a separate claim deadline in all display modes',()=>{
  const items=reconcile([],{events:[row]},game,now);
  assert.equal(items.length,2);assert.ok(items.every(x=>x.startTs===null));
  for(const mode of ['end','range','milestones']) {
    const sub={preferences:{name:'验证',mode,kinds:['event'],games:[{id:'hlr',profileKey:'key'}]}};
    const events=calendarEvents(sub,{key:{items}},now);
    assert.equal(events.length,2);assert.ok(events.every(x=>x.suffix==='end'));
    assert.deepEqual(events.map(x=>x.startTs),[row.endTs,row.phase.endTs]);
    const ics=renderCalendar(sub,{key:{items}},now).replace(/\r\n /g,'');
    assert.ok(!ics.includes('1970'));assert.match(ics,/公主节 兑换截止/);assert.ok(ics.includes(row.url));assert.ok(ics.includes(row.phase.raw));
  }
  const changed=reconcile(items,{events:[{...row,startTs:now-10000}]},game,now+1);
  assert.equal(changed.length,2);assert.equal(changed[0].uid,items[0].uid,'an explicit start later retains the existing calendar identity');
  assert.equal(reconcile(changed,{events:[{...row,startTs:undefined}]},game,now+2).length,2,'undefined start is invalid rather than silently zero');
});

test('verified image text requires both URL and byte hash; raw OCR is cached for review and cannot enter the calendar',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'gacha-image-text-test-'));
  const url='https://img2-tc.tapimg.com/moment/etag/fixture.jpg',bytes=Buffer.from('fixture image bytes');
  const sha256=createHash('sha256').update(bytes).digest('hex');let calls=0;
  const fetchImage=async()=>new Response(bytes,{headers:{'content-type':'image/jpeg'}});
  try {
    const verified=createImageTextReader({fetchImage,cacheDirectory:directory,reviewed:[{url,sha256,text:row.raw}],runOCR(){throw new Error('reviewed image must not rerun OCR');}});
    assert.deepEqual(await verified(url),{verified:true,text:row.raw});
    const unreviewed=createImageTextReader({fetchImage,cacheDirectory:directory,reviewed:[{url,sha256:'0'.repeat(64),text:row.raw}],runOCR:async()=>{calls++;return '12月10日 459';}});
    assert.equal((await unreviewed(url)).verified,false);assert.equal(calls,1);
    assert.equal((await createImageTextReader({fetchImage,cacheDirectory:directory,reviewed:[],runOCR(){throw new Error('must reuse cached OCR');}})(url)).verified,false);
    await assert.rejects(verified('https://tapimg.com.evil.invalid/image.jpg'));
    await assert.rejects(verified(url,{signal:AbortSignal.abort()}));
  } finally {await fs.rm(directory,{recursive:true,force:true});}
});

test('version groups preserve child selection and UID, inherit on claim deadlines, and remove legacy gift packs',()=>{
  const group={key:'version:4.2',title:'4.2「荒野或仙境」',kind:'version',url:row.url};
  const old=reconcile([],{events:[row]},game,now);
  const legacyGift={...old[0],uid:'gift-uid',title:'版本限时礼包上新'};
  const items=reconcile([...old,legacyGift],{events:[{...row,group},{...row,title:'契约礼包',group},{...row,title:'签到领好礼',phase:undefined,group}]},game,now+1);
  assert.equal(items.length,3);assert.equal(items[0].uid,old[0].uid);assert.equal(items[1].uid,old[1].uid);
  assert.ok(items.every(x=>x.groupTitle===group.title));
  const repeated=reconcile(items,{events:[{...row,group}]},game,now+2);
  assert.equal(repeated[0].sequence,items[0].sequence,'unchanged group metadata does not update SEQUENCE every hour');
  const choice={id:game.id,profileKey:'p',selection:'all',excludedItems:[old[0].uid]};
  const sub={preferences:{name:'验证',mode:'end',kinds:['event'],games:[choice]}};
  assert.equal(calendarEvents(sub,{p:{items}},now).length,2);
  const groups=groupCalendarItems(itemView(choice,{p:{items}},now).items);
  assert.equal(groups.length,1);assert.equal(groups[0].items.length,3);
  const ics=renderCalendar(sub,{p:{items}},now).replace(/\r\n /g,'');
  assert.match(ics,/所属版本：4.2/);assert.match(ics,/CATEGORIES:/);assert.doesNotMatch(ics,/礼包/);
  assert.equal(calendarEvents(sub,{p:{items:[legacyGift]}},now).length,0,'old gifts disappear even before source refresh');
});

function observations(texts){return {passes:['rapidocr','apple-vision'].map(engine=>({engine,lines:texts.map((text,i)=>({text,confidence:0.99,box:[[10,10+i*50],[800,10+i*50],[800,40+i*50],[10,40+i*50]]}))}))};}
test('automatic image agreement admits precise dates, isolates conflicting sections and rejects invalid or partial dates',()=>{
  const context={publishTime:now,title:'12月3日更新公告'};
  const data=observations(['「冬杉叮当」限时活动','活动时间：12月17日5:00至1月4日4:59','「第二活动」限时活动','活动时间：12月18日5:00至1月5日4:59']);
  const approved=validateImageText(data,context);assert.equal(approved.accepted,2);assert.equal(approved.partial,false);
  data.passes[1].lines[3].text='活动时间：12月18日5:00至1月6日4:59';
  const partial=validateImageText(data,context);assert.equal(partial.accepted,1);assert.equal(partial.partial,true);assert.doesNotMatch(partial.text,/第二活动/);
  data.passes[1].lines[0].text='「不同标题」限时活动';
  assert.equal(validateImageText(data,context).accepted,0,'a title disagreement blocks its dates rather than attaching them elsewhere');
  for(const date of ['12月3日5:00至2月30日4:59','12月3日5:00至1月4日25:00','12月3日5:00至1月4日459','12月3日5:00至1月4日4:59:59']){
    assert.equal(validateImageText(observations(['「测试活动」限时活动','活动时间：'+date]),context).accepted,0,date);
  }
  const gifts=observations(['「版本礼包」上新','上架时间：12月3日5:00至1月4日4:59','「好礼纷呈」限时活动','活动时间：12月3日5:00至1月4日4:59','活动说明：优惠组礼限时上架，购买本组付费奖励']);
  assert.equal(validateImageText(gifts,context).accepted,0,'paid packs are not game activities even when advertised as limited events');
});

test('two real OCR engines agree on future and claim dates, but a shared-looking bad title or next section cannot leak',async()=>{
  const night=JSON.parse(await fs.readFile(new URL('./fixtures/pengpeng-ocr-evidence.json',import.meta.url)));
  const first=validateImageText(night.observation,night);
  assert.match(first.text,/「冬杉叮当」限时活动\n活动时间：2026年12月17日5:00至2027年1月4日4:59/);
  assert.match(first.text,/兑换时间：2026年12月3日版本更新后至2026年12月24日4:59/);
  assert.doesNotMatch(first.text,/「选契约」/,'RapidOCR dropped a rare character; Vision disagrees, so the title cannot auto-publish');
  assert.equal(first.partial,true);
  const coast=JSON.parse(await fs.readFile(new URL('./fixtures/wqmt-ocr-evidence.json',import.meta.url)));
  const second=validateImageText(coast.observation,coast);
  assert.match(second.text,/兑换时间：12月09日开服后至01月09日04:59/);
  assert.match(second.text,/第二部分：12月10日05:00至01月06日04:59/);
  assert.match(second.text,/「三体假说」限时玩法活动开启\n活动时间：12月09日开服后至01月06日04:59/);
  assert.doesNotMatch(second.text,/12月16日10:00/,'an unconfirmed following heading cannot donate its schedule to 三体假说');
  const repeatedModel=structuredClone(night.observation);repeatedModel.passes[1].engine='rapidocr';
  assert.equal(validateImageText(repeatedModel,night).verified,false,'two passes of one model are not independent evidence');
});

test('cloud Vision split date and clock boxes retain claim and story phases without joining separate columns',async()=>{
  const cloud=JSON.parse(await fs.readFile(new URL('./fixtures/wqmt-cloud-ocr-evidence.json',import.meta.url)));
  const result=validateImageText(cloud.observation,cloud);
  assert.match(result.text,/兑换时间：12月09日开服后至01月09日04:59/);
  assert.match(result.text,/第一部分：12月09日开服后至01月06日04:59/);
  assert.match(result.text,/第二部分：12月10日05:00至01月06日04:59/);
  assert.match(result.text,/第三部分：12月11日05:00至01月06日04:59/);
  assert.doesNotMatch(result.text,/12月16日10:00/,'an unrelated next section still cannot donate its time');
  const split=observations(['「测试活动」限时活动','商店开启时间：12月3日5:00至1月4日4:59']);
  split.passes[1].lines[1]={text:'商店开启时间：12月3日5:00至1月4日',confidence:0.99,box:[[10,60],[600,60],[600,90],[10,90]]};
  split.passes[1].lines.push({text:'4:59',confidence:0.99,box:[[610,60],[700,60],[700,90],[610,90]]});
  assert.match(validateImageText(split,{publishTime:now}).text,/兑换时间：12月3日5:00至1月4日4:59/);
  split.passes[1].lines[2].box=[[1000,60],[1090,60],[1090,90],[1000,90]];
  assert.equal(validateImageText(split,{publishTime:now}).accepted,0,'a clock in a separate column is not a continuation');
});
