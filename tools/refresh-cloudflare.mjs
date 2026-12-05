import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import { createEngine } from '../vendor/core.mjs';
import { transport } from '../src/transport.mjs';
import { reconcile } from '../src/calendar.mjs';
import { createImageTextReader } from '../src/image-text.mjs';
import { sourceHealth } from '../src/source-health.mjs';

const calendarTransport={...transport,readImageText:createImageTextReader()};

export async function refreshCloudflare({origin,key,engineFactory=createEngine,sourceTransport=calendarTransport,now=Date.now,fetchImpl=fetch,onReport=()=>{}}) {
  const url=new URL(origin);
  if(url.username || url.password || url.pathname!=='/' || url.search || url.hash || (url.protocol!=='https:' && !(['localhost','127.0.0.1'].includes(url.hostname) && url.protocol==='http:')))throw new Error('SYNC_URL 需要 HTTPS 源地址');
  if(!key || key.length<32)throw new Error('SYNC_KEY 至少 32 字符');
  async function api(route,method='GET',body) {
    const response=await fetchImpl(url.origin+route,{method,redirect:'error',signal:AbortSignal.timeout(45000),headers:{'User-Agent':'GachaCalendarSubscriptionRefresh/1.0',Authorization:'Bearer '+key,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    if(!response.ok)throw new Error(`同步接口返回 HTTP ${response.status}`);
    return response.json();
  }
  const registry=await engineFactory({transport:sourceTransport}).listGames(),byID=new Map(registry.map(g=>[g.id,g]));
  const {jobs}=await api('/internal/jobs');let completed=0,unhealthy=0,errors=0,invalidJobs=0,cacheReadFailures=0;const checks=[];
  for(const choice of jobs) {
    const game=byID.get(choice.id),expected=createHash('sha256').update(JSON.stringify([choice.id,choice.gachaSource,choice.eventSource])).digest('hex').slice(0,32);
    if(!game || expected!==choice.profileKey || (choice.gachaSource && !game.altSources.some(x=>x.value===choice.gachaSource)) || (choice.eventSource && !game.eventAltSources.some(x=>x.value===choice.eventSource))){invalidJobs++;checks.push({gameId:choice.id,state:'invalid-source'});continue;}
    const endpoint='/internal/profiles/'+choice.profileKey;
    let previous;try{previous=await api(endpoint);}catch{cacheReadFailures++;checks.push({gameId:game.id,state:'cache-read-failed'});continue;}
    const at=now();let items=previous.items,health='已更新';const check={gameId:game.id,checkedAt:at};checks.push(check);
    try {
      const settings={hidden:registry.filter(g=>g.id!==game.id).map(g=>g.id),shown:[game.id],removed:'[]',customEntries:'[]',customUrls:JSON.stringify({[game.id]:choice.gachaSource}),customEventUrls:JSON.stringify({[game.id]:choice.eventSource})};
      const diagnostics=[];
      const engine=engineFactory({calendar:true,refreshBudgets:{entryTimeoutMs:600000,hardCapMs:660000},transport:{...sourceTransport,reportDiagnostic(issue){diagnostics.push(issue);sourceTransport.reportDiagnostic?.(issue);}},storage:{async get(k){return settings[k];},async set(k,v){settings[k]=v;}},now:()=>at});
      const result=await engine.refresh(),record=result.games?.[game.id];
      if(!record)throw new Error('来源没有返回游戏记录');
      items=reconcile(previous.items,record,game,at);
      const status=sourceHealth(record,game,choice,diagnostics);health=status.health;
      Object.assign(check,{state:'fetched',sides:status.sides,diagnostics:[...new Set(diagnostics.map(x=>x.code))]});
      if(status.issues.length)unhealthy++;
    } catch {health='抓取失败，保留上次成功数据';check.state='fetch-failed';unhealthy++;items=previous.items.map(item=>item.stale?item:{...item,stale:true,sequence:item.sequence+1,modifiedAt:at});}
    try {await api(endpoint,'PUT',{items,checkedAt:at,health});completed++;check.uploaded=true;} catch {errors++;check.uploaded=false;}
  }
  const result={profiles:jobs.length,completed,unhealthy,uploadFailures:errors,invalidJobs,cacheReadFailures};
  await onReport({...result,checks});
  if(!errors&&!invalidJobs&&!cacheReadFailures)await api('/internal/complete','POST',{});
  if(invalidJobs)throw new Error(`任务包含未登记来源 ${invalidJobs} 项；其余来源已继续同步`);
  if(cacheReadFailures)throw new Error(`缓存读取失败 ${cacheReadFailures} 项；其余来源已继续同步`);
  if(errors)throw new Error(`同步上传失败 ${errors} 项；已有缓存继续保留`);
  return result;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  refreshCloudflare({origin:process.env.SYNC_URL,key:process.env.SYNC_KEY,onReport(report){fs.mkdirSync('.data',{recursive:true});fs.writeFileSync('.data/source-health.json',JSON.stringify(report,null,2)+'\n');}}).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1;});
}
