import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validateImageText} from '../src/image-consensus.mjs';
import {createImageTextReader} from '../src/image-text.mjs';

const fixture=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url)));
const folder='image-sections-20261205/';
const hint={gameId:'pengpeng',title:'遴选契约',type:'常驻风格轮替UP',source:'https://www.bilibili.com/opus/1222633204725317641'};
const sections=text=>text.split(/\n(?=「)/).filter(Boolean);

test('official vocabulary repairs one missing glyph while all old sections and dates stay identical',()=>{
 const evidence=fixture('pengpeng-ocr-evidence.json'),baseline=fixture(folder+'baseline.json')['pengpeng-ocr-evidence.json'];
 const result=validateImageText(evidence.observation,{...evidence,gameId:'pengpeng',titleHints:[hint]});
 assert.equal(result.partial,false);assert.equal(result.accepted,7);
 assert.deepEqual(sections(result.text).filter(x=>!x.startsWith('「遴选契约」')),sections(baseline.text));
 assert.match(result.text,/「遴选契约」常驻风格轮替UP\n活动时间：2026年12月3日版本更新后至2026年12月17日4:59/);
 assert.deepEqual(result.corroborations,[{title:hint.title,source:hint.source}]);
 for(const context of [{gameId:'wqmt',titleHints:[hint]},{gameId:'pengpeng',titleHints:[]},{gameId:'pengpeng',titleHints:[{...hint,title:'其他契约'}]}])assert.doesNotMatch(validateImageText(evidence.observation,{...evidence,...context}).text,/「遴选契约」/);
 const changed=structuredClone(evidence.observation);
 for(const line of changed.passes[1].lines)if(line.text.includes('本期UP时间'))line.text=line.text.replace('12月17日','12月18日');
 assert.doesNotMatch(validateImageText(changed,{...evidence,gameId:'pengpeng',titleHints:[hint]}).text,/「遴选契约」/,'a correct name cannot override disagreeing dates');
});

test('official recurring name also uses the previous version own dates',()=>{
 const evidence=fixture(folder+'pengpeng-previous-evidence.json');
 const result=validateImageText(evidence.observation,{...evidence,gameId:'pengpeng',titleHints:[hint]});
 assert.match(result.text,/「遴选契约」常驻风格轮替UP\n活动时间：2026年11月19日5:00至2026年12月3日4:59/);
 assert.doesNotMatch(result.text,/2026年7月16日|2026年12月17日/);
});

test('original-coordinate rereading adds three WQMT sections with no changes to previously accepted windows',()=>{
 const evidence=fixture(folder+'wqmt-refined-evidence.json'),baseline=fixture(folder+'baseline.json')['wqmt-cloud-ocr-evidence.json'];
 const result=validateImageText(evidence.observation,evidence);
 assert.equal(result.accepted,7);assert.equal(result.rejected,0);assert.equal(result.ignored,2);
 const added=['联动追踪特别福利','疑凶追影','进化算法-极限挑战'];
 assert.deepEqual(sections(result.text).filter(x=>!added.some(n=>x.startsWith('「'+n+'」'))),sections(baseline.text));
 assert.match(result.text,/「疑凶追影」禁闭者专属试炼\n活动时间：12月09日开服后至01月06日09:59/);
 assert.match(result.text,/「进化算法-极限挑战」限时活动\n活动时间：12月16日10:00至01月06日09:59/);
 const unrefined=structuredClone(evidence.observation);delete unrefined.passes[0].refinements;
 assert.doesNotMatch(validateImageText(unrefined,evidence).text,/「疑凶追影」|「进化算法-极限挑战」/);
 const badDate=structuredClone(evidence.observation);
 for(const line of badDate.passes[1].lines)if(line.text.includes('12月16日'))line.text=line.text.replace('12月16日','12月17日');
 assert.doesNotMatch(validateImageText(badDate,evidence).text,/「进化算法-极限挑战」/);
 const distant=structuredClone(evidence.observation);
 for(const line of distant.passes[0].refinements)line.box=line.box.map(([x,y])=>[x+2000,y]);
 assert.doesNotMatch(validateImageText(distant,evidence).text,/「疑凶追影」|「进化算法-极限挑战」/,'another column cannot supply the heading');
});

test('WQMT welfare and store images distinguish four activities from mail, outfits and paid packs',()=>{
 const evidence=fixture(folder+'d29366-evidence.json'),result=validateImageText(evidence.observation,evidence);
 assert.equal(result.accepted,4);assert.equal(result.partial,false);
 assert.deepEqual(sections(result.text).map(x=>x.split('\n')[0]),['「红岸寻声」联动预热特别活动','「向日问星」特别登录活动','「锈河汛警」材料副本限时掉落提升','「时尚巡回庆典」限时开启']);
 assert.doesNotMatch(result.text,/邮件|装束订购|装束返场|售卖/);
 const packs=fixture(folder+'70e8b8-evidence.json'),excluded=validateImageText(packs.observation,packs);
 assert.equal(excluded.accepted,0);assert.equal(excluded.text,'');assert.equal(excluded.partial,false);assert.equal(excluded.ignored,7);
});

test('v3 cache is refined once, retains original observations and revalidates each context',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'gacha-heading-cache-'));
 const bytes=Buffer.from('fixture image'),hash=createHash('sha256').update(bytes).digest('hex'),file=path.join(directory,hash+'.json');
 const original=fixture('wqmt-cloud-ocr-evidence.json'),refined=fixture(folder+'wqmt-refined-evidence.json');let calls=0;
 try {
  await fs.writeFile(file,JSON.stringify({cacheVersion:3,observation:original.observation,checkedAt:new Date().toISOString()}));
  const reader=createImageTextReader({cacheDirectory:directory,fetchImage:async()=>new Response(bytes,{headers:{'content-type':'image/jpeg'}}),runOCR:async()=>{throw Error('full OCR must not run')},runRefinement:async()=>{calls++;return refined.observation.passes[0].refinements;}});
  assert.equal((await reader(original.imageURL,original)).accepted,7);
  assert.equal((await reader(original.imageURL,original)).accepted,7);assert.equal(calls,1);
  const saved=JSON.parse(await fs.readFile(file));assert.equal(saved.cacheVersion,4);
  assert.deepEqual(saved.observation.passes[0].lines,original.observation.passes[0].lines);
  assert.deepEqual(saved.observation.passes[1],original.observation.passes[1]);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});
