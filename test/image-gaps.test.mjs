import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateImageText} from '../src/image-consensus.mjs';

test('official Nikki long announcement preserves verified version-relative windows',()=>{
 const evidence=JSON.parse(readFileSync(new URL('./fixtures/wxnn-ocr-evidence.json',import.meta.url)));
 const result=validateImageText(evidence.observation,evidence);
 assert.match(result.text,/「谁将群星归还尘世」星冕限定共鸣开启\n活动时间：3\.0版本更新后至2027年1月6日03:49/);
 assert.match(result.text,/「谁曾叩响她的清晨」限定共鸣开启\n活动时间：3\.0版本更新后至2027年1月6日03:49/);
 assert.match(result.text,/「馥郁的盛宴」签到活动开启\n活动时间：3\.0版本更新后至12月16日09:59/);
 assert.doesNotMatch(result.text,/预下载时间|维护时间|永久开放/);
 const altered=structuredClone(evidence.observation);
 for(const line of altered.passes[1].lines)if(line.text.includes('2027年1月6日'))line.text=line.text.replace('2027年1月6日','2027年1月8日');
 assert.doesNotMatch(validateImageText(altered,evidence).text,/谁将群星归还尘世|谁曾叩响她的清晨/,'conflicting endpoints remain rejected');
});

test('long second image keeps distinct monthly phases and excludes shops',()=>{
 const evidence=JSON.parse(readFileSync(new URL('./fixtures/wxnn-ocr-evidence-second.json',import.meta.url)));
 const result=validateImageText(evidence.observation,evidence);
 assert.match(result.text,/「乐园构想」新一期开启/);
 assert.match(result.text,/12月上半期：12月1日04:00至12月16日03:59/);
 assert.match(result.text,/12月下半期：12月16日04:00至1月1日03:59/);
 assert.doesNotMatch(result.text,/兑换时间|商城|礼包|累赠|小铺/);
});

test('official CDN requires its own announcement referrer and failed size-cache is retried',async()=>{
 const {createImageTextReader}=await import('../src/image-text.mjs');
 const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
 const {createHash}=await import('node:crypto');
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'gacha-official-image-'));
 const url='https://webstatic.papegames.com/announcement.jpg',bytes=Buffer.from('long official image'),hash=createHash('sha256').update(bytes).digest('hex');
 const evidence=JSON.parse(readFileSync(new URL('./fixtures/wxnn-ocr-evidence.json',import.meta.url)));let calls=0;
 try {
  await fs.writeFile(path.join(directory,hash+'.json'),JSON.stringify({cacheVersion:2,error:'图片文字识别失败',checkedAt:new Date().toISOString()}));
  const reader=createImageTextReader({cacheDirectory:directory,fetchImage:async()=>new Response(bytes,{headers:{'content-type':'image/jpeg'}}),runOCR:async()=>{calls++;return evidence.observation;}});
  for(const referer of [undefined,'https://infinitynikki.nuanpaper.com.evil.invalid/news/1183','https://www.taptap.cn/moment/1'])await assert.rejects(reader(url,{referer,...evidence}));
  const result=await reader(url,{...evidence,referer:'https://infinitynikki.nuanpaper.com/news/1183'});
  assert.equal(calls,1);assert.ok(result.accepted>=3);
  await reader(url,{...evidence,referer:'https://infinitynikki.nuanpaper.com/news/1183'});assert.equal(calls,1,'successful independent observations are reused');
 } finally {await fs.rm(directory,{recursive:true,force:true});}
});
