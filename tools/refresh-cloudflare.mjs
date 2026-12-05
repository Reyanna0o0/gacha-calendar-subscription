import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createEngine } from '../vendor/core.mjs';
import { transport } from '../src/transport.mjs';
import { reconcile } from '../src/calendar.mjs';
import { createImageTextReader } from '../src/image-text.mjs';

const calendarTransport={...transport,readImageText:createImageTextReader()};

export async function refreshCloudflare({origin,key,engineFactory=createEngine,sourceTransport=calendarTransport,now=Date.now,fetchImpl=fetch}) {
  const url=new URL(origin);
  if(url.username || url.password || url.pathname!=='/' || url.search || url.hash || (url.protocol!=='https:' && !(['localhost','127.0.0.1'].includes(url.hostname) && url.protocol==='http:')))throw new Error('SYNC_URL 需要 HTTPS 源地址');
  if(!key || key.length<32)throw new Error('SYNC_KEY 至少 32 字符');
  async function api(route,method='GET',body) {
    const response=await fetchImpl(url.origin+route,{method,redirect:'error',signal:AbortSignal.timeout(45000),headers:{'User-Agent':'GachaCalendarSubscriptionRefresh/1.0',Authorization:'Bearer '+key,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    if(!response.ok)throw new Error(`同步接口返回 HTTP ${response.status}`);
    return response.json();
  }
  const registry=await engineFactory({transport:sourceTransport}).listGames(),byID=new Map(registry.map(g=>[g.id,g]));
  const {jobs}=await api('/internal/jobs');let completed=0,unhealthy=0,errors=0;
  for(const choice of jobs) {
    const game=byID.get(choice.id),expected=createHash('sha256').update(JSON.stringify([choice.id,choice.gachaSource,choice.eventSource])).digest('hex').slice(0,32);
    if(!game || expected!==choice.profileKey || (choice.gachaSource && !game.altSources.some(x=>x.value===choice.gachaSource)) || (choice.eventSource && !game.eventAltSources.some(x=>x.value===choice.eventSource)))throw new Error('任务包含未登记来源，停止同步');
    const endpoint='/internal/profiles/'+choice.profileKey;
    const previous=await api(endpoint),at=now();let items=previous.items,health='已更新';
    try {
      const settings={hidden:registry.filter(g=>g.id!==game.id).map(g=>g.id),shown:[game.id],removed:'[]',customEntries:'[]',customUrls:JSON.stringify({[game.id]:choice.gachaSource}),customEventUrls:JSON.stringify({[game.id]:choice.eventSource})};
      const diagnostics=[];
      const engine=engineFactory({calendar:true,refreshBudgets:{entryTimeoutMs:600000,hardCapMs:660000},transport:{...sourceTransport,reportDiagnostic(issue){diagnostics.push(issue);sourceTransport.reportDiagnostic?.(issue);}},storage:{async get(k){return settings[k];},async set(k,v){settings[k]=v;}},now:()=>at});
      const result=await engine.refresh(),record=result.games?.[game.id];
      if(!record)throw new Error('来源没有返回游戏记录');
      items=reconcile(previous.items,record,game,at);
      const issues=[];
      for(const [side,label] of [['gacha','卡池'],['event','活动']])if(record[side+'Fail'])issues.push(label+'抓取失败');
      if(!game.source && !choice.gachaSource)issues.push('卡池未配置');
      if(!game.eventSource && !choice.eventSource)issues.push('活动未配置');
      if(diagnostics.some(x=>['image-text-unverified','image-text-partial'].includes(x.code)))issues.push('部分图片信息不明确，已跳过');
      if(diagnostics.some(x=>['image-text-unavailable','image-text-failed'].includes(x.code)))issues.push('部分图片识别失败');
      if(diagnostics.some(x=>x.code.startsWith('taptap-')))issues.push('部分公告读取失败');
      health=issues.join('；') || '已更新';
      if(issues.length)unhealthy++;
    } catch {health='抓取失败，保留上次成功数据';unhealthy++;items=previous.items.map(item=>item.stale?item:{...item,stale:true,sequence:item.sequence+1,modifiedAt:at});}
    try {await api(endpoint,'PUT',{items,checkedAt:at,health});completed++;} catch {errors++;}
  }
  if(!errors)await api('/internal/complete','POST',{});
  const result={profiles:jobs.length,completed,unhealthy,uploadFailures:errors};
  if(errors)throw new Error(`同步上传失败 ${errors} 项；已有缓存继续保留`);
  return result;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  refreshCloudflare({origin:process.env.SYNC_URL,key:process.env.SYNC_KEY}).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1;});
}
