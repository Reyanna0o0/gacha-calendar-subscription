import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createImageTextReader} from '../src/image-text.mjs';
import {reconcile,calendarEvents,renderCalendar} from '../src/calendar.mjs';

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
