import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateImageText} from '../src/image-consensus.mjs';
import {sourceHealth} from '../src/source-health.mjs';

const folder=new URL('./fixtures/overview-stream-20261205/',import.meta.url);
const posts=JSON.parse(readFileSync(new URL('baseline.json',folder)));
const fixture=(post,index)=>JSON.parse(readFileSync(new URL(posts[post].images[index-1].fixture,folder)));
const read=(post,index)=>{const data=fixture(post,index);return validateImageText(data.observation,data);};

test('real overview posters recover split titles, preserve exact windows and omit known shops/packs',()=>{
 const titles=['黑暗时代的歌','众手织就的荣光','被掩埋的真相','金羊毛之征','终有万千星火·上','冬杉叮当'];
 const accepted=[3,4,5,6,9,11].map(i=>read(0,i));
 assert.deepEqual(accepted.map(r=>r.text.match(/^「([^」]+)」/)[1]),titles);
 assert(accepted.every(r=>r.accepted===1&&!r.partial));
 assert.match(accepted[2].text,/12月3日版本更新后至12月22日04:59/);
 assert.match(accepted[5].text,/12月17日05:00至1月4日04:59/);
 assert.equal(posts[0].images.slice(0,3).filter(i=>i.result.text).length,0,'frozen pre-change gallery returned no activities');
 for(const [p,i]of [[0,8],[0,12],[1,7],[1,11]]){const r=read(p,i);assert.equal(r.text,'');assert.equal(r.partial,false);assert(r.ignored>0);}
 for(const i of [3,4,5,6,8,9,10])assert.equal(read(1,i).accepted,1,'previous version also works: '+i);
 assert.match(read(1,10).text,/11月20日05:00至11月23日04:59[\s\S]*11月27日05:00至11月30日04:59/);
});

test('a title, date or column disagreement cannot be repaired by the neighboring poster',()=>{
 for(const i of [7,10]){const r=read(0,i);assert.equal(r.text,'');assert.equal(r.partial,true);}
 const input=fixture(0,5);
 for(const change of ['date','column','title']) {
  const observation=structuredClone(input.observation);
  for(const line of observation.passes[1].lines){
   if(change==='date'&&line.text.includes('12月22日'))line.text=line.text.replace('12月22日','12月23日');
   if(change==='column'&&line.text.includes('12月22日'))line.box=line.box.map(([x,y])=>[x+1500,y]);
   if(change==='title'&&line.text==='被掩埋的真相')line.text='不同活动的真相';
  }
  const r=validateImageText(observation,input);assert.equal(r.text,'',change);assert.equal(r.partial,true,change);
 }
});

test('day-only timeline keeps a later occurrence separate without inventing midnight or closing hours',()=>{
 const r=read(0,2);assert.equal(r.text,'');assert.equal(r.partial,false);
 assert.deepEqual(r.pending.find(x=>x.title==='无尽之阶'),{title:'无尽之阶',kind:'event',startDay:[12,17],endDay:[12,31],reason:'day-only'});
 assert.deepEqual(r.pending.find(x=>x.title==='冬杉叮当').endDay,[1,4]);
 assert(r.pending.every(x=>!('startTs' in x)&&!('endTs' in x)));
 const input=fixture(0,2),bad=structuredClone(input.observation);
 for(const line of bad.passes[1].lines)if(line.text==='12.17-12.31')line.text='12.17-12.30';
 assert(!validateImageText(bad,input).pending.some(x=>x.title==='无尽之阶'));
});

test('livestream names can be linked to later details; codes, mail, offline promotion and annual teasers supply no dates',()=>{
 const r=read(2,1);assert.equal(r.text,'');assert.equal(r.partial,false);
 assert.deepEqual(r.pending.map(x=>x.title),['群星终将应答','红岸寻声','时尚巡回庆典']);
 assert(r.pending.every(x=>x.reason==='schedule-unannounced'&&!x.endTs));
 const input=fixture(2,1),future=structuredClone(input.observation);
 for(const pass of future.passes)for(const line of pass.lines)line.text=line.text.replaceAll('群星终将应答','新版本的旅程').replaceAll('红岸寻声','灯火寻声').replaceAll('时尚巡回庆典','全新巡回庆典');
 assert.deepEqual(validateImageText(future,input).pending.map(x=>x.title),['新版本的旅程','灯火寻声','全新巡回庆典']);
});

test('recognition budget exhaustion is visible separately from unpublished schedules',()=>{
 const health=sourceHealth({events:[{}]},{eventSource:'TapTap'},{},[{code:'image-text-budget'}]);
 assert(health.issues.includes('公告配图超过本轮识别上限'));
});
