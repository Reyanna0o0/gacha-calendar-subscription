import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createService } from '../src/service.mjs';
import { fetchSource } from '../src/transport.mjs';
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'gacha-sub-live-'));
const requests=[];
const transport={async fetchRaw(url,options){const started=Date.now();try{const response=await fetchSource(url,options);requests.push({host:new URL(url).hostname,status:response.status,elapsedMs:Date.now()-started});return response;}catch(error){requests.push({host:new URL(url).hostname,error:error.message});throw error;}},async fetchViaProxy(url,options){const response=await this.fetchRaw(url,options);if(!response.ok)throw new Error('HTTP '+response.status);return response.text();}};
const app=await createService({filename:path.join(directory,'data.json'),publicURL:'http://127.0.0.1:8787',createKey:'local-live-probe-key',transport,autoRefresh:false});
await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${app.server.address().port}`;
try{
  const response=await fetch(origin+'/api/subscriptions',{method:'POST',headers:{'Content-Type':'application/json','X-Create-Key':'local-live-probe-key'},body:JSON.stringify({name:'本机真实网络验证',games:[{id:'fgo'},{id:'pengpeng'}],kinds:['gacha','event'],mode:'range'})});
  if(!response.ok)throw new Error(await response.text());
  const subscription=await response.json();await app.refreshDue();
  const feed=await fetch(origin+new URL(subscription.feedURL).pathname),ics=await feed.text();
  const view=app.view(app.state.subscriptions[subscription.id]);
  fs.mkdirSync('Evidence',{recursive:true});fs.writeFileSync('Evidence/server-live.json',JSON.stringify({checkedAt:new Date().toISOString(),status:feed.status,eventCount:view.events,sources:view.sources,requests},null,2)+'\n');
  fs.writeFileSync('Evidence/server-live.ics',ics);console.log(JSON.stringify({status:feed.status,eventCount:view.events,sources:view.sources,requests:requests.length}));
}finally{await app.close();fs.rmSync(directory,{recursive:true,force:true});}
