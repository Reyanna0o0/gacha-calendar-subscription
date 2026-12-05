import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {sourceHealth} from '../src/source-health.mjs';
import {refreshCloudflare} from '../tools/refresh-cloudflare.mjs';

test('source status distinguishes missing configuration, empty result, failure and partial images',()=>{
  const configured={source:'Official',eventSource:'Official'},choice={gachaSource:'',eventSource:''};
  const row={gacha:[],events:[],gachaFail:{kind:'down',reason:'HTTP 503'},eventFail:{kind:'nomatch'}};
  const state=sourceHealth(row,configured,choice);
  assert.equal(state.sides.gacha.state,'down');assert.match(state.health,/HTTP 503/);
  assert.equal(state.sides.event.state,'nomatch');assert.match(state.health,/活动未匹配/);assert.doesNotMatch(state.health,/活动抓取失败/);
  assert.equal(sourceHealth({}, {},choice).sides.event.state,'unconfigured');
  assert.equal(sourceHealth({},configured,choice).sides.event.state,'empty');
  assert.match(sourceHealth({gacha:[{}],events:[{}]},configured,choice,[{code:'image-text-partial'}]).health,/部分图片/);
});

for(const problem of ['invalid','cache-read','fetch','upload'])test('one '+problem+' profile does not stop a later game',async()=>{
  const choice=id=>({id,gachaSource:'',eventSource:'',profileKey:createHash('sha256').update(JSON.stringify([id,'',''])).digest('hex').slice(0,32)});
  const first=choice(problem==='invalid'?'unsupported':'first'),second=choice('second');
  const games=['first','second'].map(id=>({id,name:id,source:'Official',eventSource:'Official',altSources:[],eventAltSources:[]}));
  const factory=env=>({async listGames(){return games;},async refresh(){const id=(await env.storage.get('shown'))[0];if(problem==='fetch'&&id==='first')throw Error('source unavailable');return {games:{[id]:{gacha:[],events:[],gachaFail:{kind:'nomatch'},eventFail:{kind:'nomatch'}}}};}});
  const writes=[];let complete=false,report;
  const fetchImpl=async(url,options)=>{
    const route=new URL(url).pathname;
    if(route==='/internal/jobs')return Response.json({jobs:[first,second]});
    if(route==='/internal/complete'){complete=true;return Response.json({ok:true});}
    if(options.method==='GET'){if(problem==='cache-read'&&route.endsWith(first.profileKey))return new Response('',{status:503});return Response.json({items:[],checkedAt:0,health:'waiting'});}
    if(problem==='upload'&&route.endsWith(first.profileKey))return new Response('',{status:503});
    writes.push({route,value:JSON.parse(options.body)});return Response.json({ok:true});
  };
  const run=refreshCloudflare({origin:'https://example.com',key:'test-sync-key-'.repeat(4),engineFactory:factory,sourceTransport:{},fetchImpl,onReport:r=>{report=r;}});
  if(problem==='fetch')await run;else await assert.rejects(run);
  assert(writes.some(x=>x.route.endsWith(second.profileKey)),'later registered game still uploaded');
  assert.equal(report.checks.length,2);assert.equal(report.profiles,2);
  assert.equal(complete,problem==='fetch','incomplete uploads cannot mark the batch complete');
  if(problem==='fetch')assert.equal(report.unhealthy,2);
  if(problem==='invalid')assert.equal(report.invalidJobs,1);
  if(problem==='cache-read')assert.equal(report.cacheReadFailures,1);
  if(problem==='upload')assert.equal(report.uploadFailures,1);
});
