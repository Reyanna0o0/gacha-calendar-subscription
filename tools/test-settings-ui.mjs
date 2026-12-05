import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {createService} from '../src/service.mjs';
import games from '../cloudflare/catalog.json' with {type:'json'};

// An isolated local service and disposable browser: never use a real binding.
// The reserved example.test URL lets the fixture exercise the public-link UI.
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-settings-ui-'));
const evidence='Evidence/settings-ui',checks=[],errors=[];
fs.mkdirSync(evidence,{recursive:true});
const now=Date.now(),day=86400000,createKey='isolated-settings-browser-test';
const engineFactory=({storage})=>({async listGames(){return games;},async refresh(){
  const id=(await storage.get('shown'))[0];
  const group={key:'fixture-version',title:'版本活动 · 界面验证数据',kind:'version'};
  return {games:{[id]:{gacha:[{title:'验证卡池 · 限时招募',startTs:now-day,endTs:now+14*day,group}],events:Array.from({length:18},(_,n)=>({title:['剧情活动 · 星海旅途','限时挑战 · 循迹探访','签到活动 · 每日期待'][n%3]+' '+(n+1),startTs:now-day,endTs:now+(n+1)*day,group,raw:'明确标记的测试夹具，非实际游戏排期'})),gachaFail:null,eventFail:null}}};
}});
const app=await createService({filename:path.join(temp,'state.json'),publicURL:'https://calendar.example.test',createKey,engineFactory,demo:true,autoRefresh:false,allowedOrigins:['http://127.0.0.1:8796']});
let browser;
const checked=name=>{checks.push(name);console.log('PASS '+name);};
try {
  await new Promise(resolve=>app.server.listen(8796,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:8796';
  const response=await fetch(origin+'/api/subscriptions',{method:'POST',headers:{'Content-Type':'application/json','X-Create-Key':createKey},body:JSON.stringify({name:'我的二游日历',mode:'range',kinds:['event','gacha'],games:['hsr','pengpeng','wqmt','hlr','r1999'].map(id=>({id}))})});
  assert.equal(response.status,201);const subscription=await response.json();await app.refreshDue(true);
  const binding={v:1,server:origin,id:subscription.id,editToken:subscription.editToken};
  const auth={Authorization:'Bearer '+binding.editToken};
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:1000},locale:'zh-CN',colorScheme:'light',reducedMotion:'reduce'});
  context.setDefaultTimeout(15000);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(value=>localStorage.setItem('gacha-subscription',JSON.stringify(value)),binding);
  await page.goto(origin+'/settings/');
  const root=page.locator('#subscription'),save=root.getByRole('button',{name:'保存设置',exact:true});
  await save.waitFor();await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  const game=id=>root.locator('.game[data-game="'+id+'"]');
  assert.equal(await save.isDisabled(),true);
  assert.equal(await root.locator('details[open]').count(),0);
  assert.equal(await root.getByRole('textbox',{name:'订阅链接',exact:true}).isVisible(),false);
  assert.equal(await game('hsr').getByRole('combobox').first().isVisible(),false);
  assert.equal(await root.getByRole('link',{name:'添加到苹果日历'}).getAttribute('href'),subscription.feedURL.replace('https:','webcal:'));
  checked('默认只展示订阅入口与游戏摘要，技术项折叠，未修改时不能重复保存');
  await page.screenshot({path:evidence+'/desktop.png',fullPage:true});

  await root.getByRole('button',{name:'＋ 添加游戏',exact:true}).click();
  const search=root.getByRole('searchbox',{name:'搜索游戏',exact:true});
  assert.equal(await search.evaluate(el=>el===el.getRootNode().activeElement),true);
  await search.fill('Fate/Grand');
  await root.locator('.catalog').getByRole('button',{name:'Fate/Grand Order ＋',exact:true}).click();
  assert.equal(await game('fgo').count(),1);assert.equal(await save.isEnabled(),true);
  assert.equal(await search.evaluate(el=>el===el.getRootNode().activeElement),true);
  await root.getByRole('button',{name:'完成',exact:true}).click();
  await game('fgo').locator('.game-settings > summary').click();
  await game('fgo').getByRole('button',{name:'移除 Fate/Grand Order',exact:true}).click();
  assert.equal(await game('fgo').count(),0);
  checked('添加与移除游戏即时反馈，搜索焦点保留，选择器可主动收起');

  await game('hsr').locator('.game-settings > summary').click();
  const mode=game('hsr').getByRole('combobox',{name:'崩坏：星穹铁道 日程显示',exact:true});
  await mode.focus();await mode.selectOption('end');
  assert.equal(await game('hsr').locator('.game-settings').getAttribute('open'),'');
  assert.equal(await mode.evaluate(el=>el===el.getRootNode().activeElement),true);
  assert.match(await game('hsr').locator('.game-summary').textContent(),/仅结束时间/);
  assert.equal(await game('hsr').locator('.source-settings').getAttribute('open'),null);
  checked('调整显示方式后折叠状态和键盘焦点保持，来源信息仍隐藏');

  await game('hsr').locator('.activity-details > summary').click();
  const firstItem=game('hsr').getByRole('checkbox',{name:'崩坏：星穹铁道 订阅 剧情活动 · 星海旅途 1',exact:true});
  await firstItem.waitFor();await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  await firstItem.uncheck();
  await game('hsr').getByRole('button',{name:'刷新活动列表',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  assert.equal(await firstItem.isChecked(),false);assert.equal(await mode.inputValue(),'end');
  const list=game('hsr').locator('.items');await list.evaluate(el=>el.scrollTop=220);
  const beforeScroll=await list.evaluate(el=>el.scrollTop);
  await game('hsr').getByRole('button',{name:'全选当前列表',exact:true}).click();
  assert.equal(await list.evaluate(el=>el.scrollTop),beforeScroll);
  await list.evaluate(el=>el.scrollTop=0);await firstItem.uncheck();
  const feed=await root.getByRole('textbox',{name:'订阅链接',exact:true,includeHidden:true}).inputValue();
  await save.click();await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  assert.equal(await save.isDisabled(),true);assert.equal(await firstItem.isChecked(),false);
  assert.equal(await root.getByRole('textbox',{name:'订阅链接',exact:true,includeHidden:true}).inputValue(),feed);
  const view=await(await fetch(origin+'/api/subscriptions/'+binding.id,{headers:auth})).json();
  assert.equal(view.preferences.games.find(g=>g.id==='hsr').mode,'end');assert.equal(view.preferences.games.find(g=>g.id==='hsr').excludedItems.length,1);
  const ics=await(await fetch(origin+new URL(feed).pathname)).text();assert.match(ics,/结束/);
  assert.equal(ics.includes(view.preferences.games.find(g=>g.id==='hsr').excludedItems[0]),false);
  checked('刷新不丢草稿，批量勾选保留列表位置，保存后同一链接确实更新排期');
  await page.screenshot({path:evidence+'/activities.png',fullPage:true});

  await root.locator('.title-options > summary').click();
  const titleStyle=root.getByRole('combobox',{name:'日程标题',exact:true});
  await titleStyle.selectOption('activity');await save.click();
  await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  const compact=(await(await fetch(origin+new URL(feed).pathname)).text()).replace(/\r\n /g,'');
  assert.match(compact,/SUMMARY:剧情活动/);assert.doesNotMatch(compact,/SUMMARY:崩坏：星穹铁道/);
  await titleStyle.selectOption('auto');
  await root.getByRole('button',{name:'按游戏订阅',exact:true}).click();
  assert.equal(await root.locator('.game-feed').count(),5);
  const hsrFeed=root.locator('.game-feed[data-game="hsr"]');
  await hsrFeed.locator('summary').click();
  const splitURL=await hsrFeed.getByRole('textbox',{name:'崩坏：星穹铁道 订阅链接',exact:true}).inputValue();
  assert.notEqual(splitURL,feed);await hsrFeed.locator('svg').waitFor();assert.equal(await hsrFeed.locator('svg').count(),1);
  assert.equal(await hsrFeed.getByRole('link',{name:'订阅 崩坏：星穹铁道',exact:true}).getAttribute('href'),splitURL.replace('https:','webcal:'));
  await save.click();await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  assert.equal(await hsrFeed.getByRole('textbox',{name:'崩坏：星穹铁道 订阅链接',exact:true}).inputValue(),splitURL);
  const splitICS=(await(await fetch(origin+new URL(splitURL).pathname)).text()).replace(/\r\n /g,'');
  assert.match(splitICS,/X-WR-CALNAME:崩坏：星穹铁道/);assert.doesNotMatch(splitICS,/SUMMARY:崩坏|无期迷途|夜幕之下/);
  assert.match(splitICS,/SUMMARY:限时挑战/);
  const splitView=await(await fetch(origin+'/api/subscriptions/'+binding.id,{headers:auth})).json();
  assert.equal(splitView.preferences.subscriptionMode,'per-game');assert.equal(splitView.preferences.titleStyle,'auto');assert.equal(splitView.feedURL,feed);
  await hsrFeed.locator('summary').click();await root.locator('.title-options > summary').click();
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:evidence+'/split-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,0));
  const savebarBox=await root.locator('.savebar').boundingBox();assert.ok(savebarBox.y>=0&&savebarBox.y+savebarBox.height<=844,'save remains reachable above a long list of game feeds');
  await page.screenshot({path:evidence+'/split-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await root.locator('.split-links > summary').click();
  checked('网页可切换合并与分游戏链接、设置简洁标题、显示独立二维码并保存到原订阅');

  // Exercise actual narrow layouts, including opened controls and dark mode.
  await page.setViewportSize({width:390,height:844});
  const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert.equal(await overflow(),false);
  await mode.scrollIntoViewIfNeeded();await page.screenshot({path:evidence+'/mobile-expanded.png'});
  await game('hsr').locator('.activity-details > summary').click();await game('hsr').locator('.game-settings > summary').click();
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:evidence+'/mobile.png',fullPage:true});
  await page.emulateMedia({colorScheme:'dark'});assert.equal(await overflow(),false);
  await page.screenshot({path:evidence+'/mobile-dark.png',fullPage:true});
  await page.setViewportSize({width:1280,height:1000});await page.screenshot({path:evidence+'/desktop-dark.png',fullPage:true});
  checked('390px 手机布局与深色模式没有横向溢出，展开内容可操作');
  await page.reload();await save.waitFor();await page.waitForFunction(()=>!document.querySelector('#subscription').shadowRoot.querySelector('.card').hasAttribute('aria-busy'));
  assert.equal(await root.getByRole('button',{name:'按游戏订阅',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await root.locator('.split-links').getAttribute('open'),null);
  await root.locator('.split-links > summary').click();await hsrFeed.locator('summary').click();
  assert.equal(await hsrFeed.getByRole('textbox',{name:'崩坏：星穹铁道 订阅链接',exact:true}).inputValue(),splitURL);
  checked('刷新页面恢复已保存的拆分方式，分游戏链接不变，链接列表默认收起');

  // A separate clean session exercises onboarding instead of restoring a binding.
  const fresh=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN'});
  fresh.setDefaultTimeout(15000);
  const onboarding=await fresh.newPage();onboarding.on('pageerror',error=>errors.push(error.message));
  await onboarding.goto(origin+'/settings/');await onboarding.getByRole('button',{name:'创建订阅',exact:true}).waitFor();
  await onboarding.getByRole('textbox',{name:'创建码',exact:true}).fill(createKey);
  await onboarding.getByRole('searchbox',{name:'搜索游戏',exact:true}).fill('Fate/Grand');
  await onboarding.locator('.catalog').getByRole('button',{name:'Fate/Grand Order ＋',exact:true}).click();
  await onboarding.getByRole('button',{name:'创建订阅',exact:true}).click();
  await onboarding.getByRole('button',{name:'保存设置',exact:true}).waitFor();
  assert.equal(await onboarding.getByRole('heading',{name:'正在准备你的日历'}).isVisible(),true);
  assert.equal(await onboarding.getByRole('link',{name:'添加到苹果日历'}).count(),0);
  await fresh.close();
  checked('全新设备仍可添加游戏和创建订阅，首次数据就绪前不展示订阅按钮');
  assert.deepEqual(errors,[]);checked('全部交互没有浏览器运行时异常');
} finally {
  for(const context of browser?.contexts()||[])for(const page of context.pages())if(!page.isClosed()){
    await page.screenshot({path:evidence+'/last-state.png',fullPage:true}).catch(()=>{});
    fs.writeFileSync(evidence+'/last-state.txt',await page.locator('#subscription').innerText().catch(()=>''));
  }
  fs.writeFileSync(evidence+'/checks.json',JSON.stringify({checkedAt:new Date().toISOString(),checks,errors,boundary:'独立 Chromium 与本地测试服务，全部数据为夹具；手机宽度是浏览器模拟，未操作真实订阅或 iPhone'},null,2)+'\n');
  await browser?.close();await app.close();fs.rmSync(temp,{recursive:true,force:true});
}
