import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { createService } from '../src/service.mjs';
import { createEngine } from '../vendor/core.mjs';
const root=process.cwd(), ext=path.resolve('../gacha-calendar-extension-subscription'), dsh=path.resolve('../gacha-calendar-dsh-subscription');
const work=path.resolve('../../work/subscription-browser');fs.mkdirSync(work,{recursive:true});fs.mkdirSync('Evidence',{recursive:true});
const NOW=Date.now(),registry=await createEngine({}).listGames();
const factory=({storage})=>({async listGames(){return registry;},async refresh(){const id=(await storage.get('shown'))[0];return {games:{[id]:{gacha:[],events:[{title:'订阅验证示例活动',startTs:NOW-86400000,endTs:NOW+86400000,raw:'测试夹具，非游戏实际公告'}],gachaFail:null,eventFail:null}}};}});
const database=path.join(work,'state.json');fs.rmSync(database,{force:true});
const app=await createService({filename:database,publicURL:'http://127.0.0.1:8789',createKey:'browser-test-create-key',engineFactory:factory,demo:true});
await new Promise(resolve=>app.server.listen(8789,'127.0.0.1',resolve));
const harnessEntry=path.join(work,'dsh-entry.js');
fs.writeFileSync(harnessEntry,`import React from ${JSON.stringify(path.join(ext,'node_modules/react/index.js'))};
import {createRoot} from ${JSON.stringify(path.join(ext,'node_modules/react-dom/client.js'))};
import * as jsx from ${JSON.stringify(path.join(ext,'node_modules/react/jsx-runtime.js'))};
window.__ModuleLoader__={load({factory}){window.dshModule=factory(name=>name==='react'?React:jsx);}};
window.renderDSH=async()=>{const defaults=window.dshModule.defaults;let settings={...defaults};const callbacks=new Set();let snapshot={value:settings};
const scope={getSnapshot:()=>snapshot,subscribe:fn=>{callbacks.add(fn);return()=>callbacks.delete(fn);},set:async(k,v)=>{settings={...settings,[k]:v};snapshot={value:settings};for(const fn of callbacks)fn();}};
const engine=window.dshModule.engine({storage:{async get(k){return settings[k];},async set(k,v){settings[k]=v;}}});
const ids=(await engine.listGames()).map(x=>x.id);settings.hidden=ids.filter(x=>x!=='fgo');settings.shown=['fgo'];
document.head.appendChild(Object.assign(document.createElement('style'),{textContent:window.dshModule.style}));
createRoot(document.querySelector('#root')).render(React.createElement(window.dshModule.Settings,{engine,scope}));};`);
createRequire(path.join(ext,'package.json'))('esbuild').buildSync({entryPoints:[harnessEntry],bundle:true,format:'iife',outfile:path.join(work,'dsh-entry-built.js'),logLevel:'error'});
const dshBundle=fs.readFileSync(path.join(dsh,'lib/client.js'),'utf8').replace('exports.apply = apply;','exports.Settings=CalendarSettingsPage; exports.engine=createEngine; exports.defaults=DEFAULT_SETTINGS; exports.style=STYLE; exports.apply=apply;');
const harness=http.createServer((req,res)=>{
  if(req.url.startsWith('/api/')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({supported:false,enabled:false,name:'测试'}));return;}
  if(req.url==='/entry.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(work,'dsh-entry-built.js')));return;}
  if(req.url==='/dsh.js'){res.setHeader('Content-Type','text/javascript');res.end(dshBundle);return;}
  res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>DSH 设置页隔离验证</title><style>body{font:14px system-ui;background:#f7f8fa;color:#202837;margin:24px}#root{max-width:760px;margin:auto}</style><div id="root"></div><script src="/entry.js"></script><script src="/dsh.js"></script><script>renderDSH()</script>');
});await new Promise(resolve=>harness.listen(8790,'127.0.0.1',resolve));
const profile=path.join(work,'chromium-profile');fs.rmSync(profile,{recursive:true,force:true});
const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:process.env.HEADED!=='1',viewport:{width:1100,height:1000},args:[`--disable-extensions-except=${path.join(ext,'dist')}`,`--load-extension=${path.join(ext,'dist')}`,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
const checks=[],errors=[];const checked=name=>{checks.push({name,passed:true});console.log('PASS '+name);};
try {
  const sw=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:15000});const id=new URL(sw.url()).hostname;
  await sw.evaluate(()=>chrome.storage.local.set({autoRefresh:false,hidden:['pengpeng'],shown:['fgo']}));
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`chrome-extension://${id}/options.html`);await page.getByRole('heading',{name:'日历订阅',exact:true}).waitFor();
  checked('扩展真实设置页加载订阅模块');
  await page.getByRole('textbox',{name:'订阅服务地址',exact:true}).fill('http://127.0.0.1:8789');
  await page.getByRole('textbox',{name:'创建码',exact:true}).fill('browser-test-create-key');
  await page.getByRole('button',{name:'连接服务',exact:true}).click();
  await page.waitForTimeout(1500);
  console.log('CONNECT STATUS',await page.locator('#calendar-subscription').locator('.status').textContent());
  await page.getByRole('button',{name:'创建订阅',exact:true}).waitFor({timeout:60000});
  checked('扩展可选主机授权与连接');
  // Use UI selection to reduce the initial desktop selection to two subscriptions.
  const labels=await page.locator('#calendar-subscription').getByRole('checkbox',{checked:true}).evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));
  for(const label of labels){if(label?.startsWith('关注 ') && label!=='关注 Fate/Grand Order')await page.getByRole('checkbox',{name:label,exact:true}).uncheck();}
  await page.getByRole('checkbox',{name:'关注 夜幕之下',exact:true}).check();
  await page.getByRole('button',{name:'创建订阅',exact:true}).click();
  await page.getByRole('button',{name:'保存订阅',exact:true}).waitFor();
  const feed=await page.getByRole('textbox',{name:'订阅链接',exact:true}).inputValue();assert.match(feed,/\/cal\//);
  assert.equal(await page.locator('#calendar-subscription').locator('svg').count(),0);
  assert.equal(await page.getByRole('button',{name:'复制本机测试链接',exact:true}).isVisible(),true);
  assert.equal(await page.getByText('用 iPhone 扫码后在苹果日历确认订阅，也可复制链接手动添加',{exact:true}).isVisible(),false);
  checked('扩展创建固定链接，本机模式隐藏二维码并明确限制');
  await app.refreshDue();await page.getByRole('button',{name:'读取订阅',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#calendar-subscription').shadowRoot.querySelector('.status').textContent==='已读取线上设置');
  await page.screenshot({path:'Evidence/extension-settings.png',fullPage:false});
  const binding=await sw.evaluate(async()=> (await chrome.storage.local.get('calendarSubscription')).calendarSubscription);
  assert.ok(binding?.editToken);checked('扩展管理码在 chrome.storage.local 持久保存');
  const code=Buffer.from(JSON.stringify(binding)).toString('base64url');
  const dshPage=await context.newPage();dshPage.on('pageerror',e=>errors.push('DSH: '+e.message));await dshPage.goto('http://127.0.0.1:8790');
  await dshPage.getByRole('heading',{name:'日历订阅',exact:true}).waitFor();checked('DSH 完整设置组件在隔离宿主中挂载');
  await dshPage.getByText('在另一端绑定已有订阅',{exact:true}).click();await dshPage.getByRole('textbox',{name:'管理码',exact:true}).fill(code);await dshPage.getByRole('button',{name:'绑定订阅',exact:true}).click();
  await dshPage.getByRole('button',{name:'保存订阅',exact:true}).waitFor();assert.equal(await dshPage.getByRole('textbox',{name:'订阅链接',exact:true}).inputValue(),feed);checked('DSH 使用管理码绑定扩展创建的同一订阅');
  await dshPage.getByRole('textbox',{name:'日历名称',exact:true}).fill('跨端验证日历');await dshPage.getByRole('checkbox',{name:'关注 夜幕之下',exact:true}).uncheck();await dshPage.getByRole('button',{name:'保存订阅',exact:true}).click();
  await dshPage.waitForFunction(()=>document.querySelector('[data-calendar-subscription]').shadowRoot.querySelector('.status').textContent.startsWith('已保存'));
  assert.equal(await dshPage.getByRole('textbox',{name:'订阅链接',exact:true}).inputValue(),feed);checked('跨端修改游戏列表保持原订阅链接');
  const ics=await (await fetch(feed)).text();assert.match(ics,/X-WR-CALNAME:跨端验证日历/);assert.ok(!ics.includes('夜幕之下'));checked('保存后的日历内容确实更新');
  await page.getByRole('textbox',{name:'日历名称',exact:true}).fill('过期客户端');await page.getByRole('button',{name:'保存订阅',exact:true}).click();await page.getByText('另一端已修改设置，请重新读取后再保存',{exact:true}).waitFor();checked('界面显示跨端并发修改冲突');
  await page.getByRole('button',{name:'读取订阅',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#calendar-subscription').shadowRoot.querySelector('input[aria-label="日历名称"]').value==='跨端验证日历');
  await dshPage.screenshot({path:'Evidence/dsh-settings-harness.png',fullPage:false});
  await dshPage.reload();await dshPage.getByRole('button',{name:'读取订阅',exact:true}).click();await dshPage.getByRole('button',{name:'保存订阅',exact:true}).waitFor();assert.equal(await dshPage.getByRole('textbox',{name:'订阅链接',exact:true}).inputValue(),feed);checked('DSH 重新挂载后可恢复订阅管理');
  assert.deepEqual(errors,[]);checked('两个设置页无运行时异常');
} finally {
  for(const page of context.pages())if(page.url().includes('options.html'))await page.screenshot({path:'Evidence/extension-last-state.png'}).catch(()=>{});
  fs.writeFileSync('Evidence/browser-checks.json',JSON.stringify({checkedAt:new Date().toISOString(),checks,errors,boundary:'扩展在隔离 Chromium 中真实加载；DSH 使用真实产物与 React 的隔离宿主；服务数据为标记测试夹具，未操作日常浏览器或真实 DSH 配置'},null,2)+'\n');
  await context.close();await new Promise(resolve=>harness.close(resolve));await app.close();
}
