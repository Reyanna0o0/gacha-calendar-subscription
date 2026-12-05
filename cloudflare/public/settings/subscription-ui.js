import { subscriptionQR } from './qr.js';

function isLocalSubscription(result) {
  if (result.localOnly) return true;
  if (!result.feedURL) return false;
  const host=new URL(result.feedURL).hostname;
  return host==='localhost' || host.endsWith('.localhost') || host==='[::1]' || /^127\./.test(host);
}

export function normalizeServiceURL(value) {
  const url=new URL(value);
  if(url.username || url.password || url.search || url.hash || url.pathname!=='/' || (url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) throw new Error('请输入 HTTPS 服务地址，本机验证可使用 HTTP');
  return url.origin;
}
export function parseManagementCode(code) {
  let value;
  try {value=JSON.parse(atob(code.trim().replace(/-/g,'+').replace(/_/g,'/')));} catch {throw new Error('管理码格式无效');}
  if(value.v!==1 || !/^[\w-]{32}$/.test(value.id) || !/^[\w-]{32}$/.test(value.editToken)) throw new Error('管理码格式无效');
  return {...value,server:normalizeServiceURL(value.server)};
}
export function groupCalendarItems(items) {
  const groups=new Map();
  for(const item of items){const key=item.group?.key || 'ungrouped';if(!groups.has(key))groups.set(key,{key,title:item.group?.title || '其他活动与卡池',kind:item.group?.kind || 'other',items:[]});groups.get(key).items.push(item);}
  return [...groups.values()].sort((a,b)=>(a.kind==='other')-(b.kind==='other') || Math.max(...b.items.map(i=>i.endTs))-Math.max(...a.items.map(i=>i.endTs)));
}
const GCS_STYLE=`
:host{display:block;color:inherit;font:inherit;color-scheme:light dark;--accent:#345fc2;--line:#8792a32e;--muted:#667184;--panel:var(--dsw-alias-background-l1,#fff)}
*{box-sizing:border-box}[hidden]{display:none!important}h2,h3,p{margin:0}h2{font-size:19px;letter-spacing:-.3px}h3{font-size:16px}.card{display:grid;gap:20px}
p,.small{font-size:13px;line-height:1.65;color:var(--muted)}.section,.output,.connection{border:1px solid var(--line);border-radius:18px;padding:22px;background:var(--panel)}
.row,.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.toolbar{justify-content:space-between}.stack{display:grid;gap:14px}.section-title{margin-bottom:18px}.field{display:grid;gap:7px;flex:1;min-width:180px;font-size:13px}.field input,.field select{width:100%}
input,select,button,a.action{font:inherit;font-size:14px;border:1px solid #8792a34d;border-radius:9px;padding:10px 12px;background:transparent;color:inherit;max-width:100%;min-height:40px}button,a.action{cursor:pointer;text-decoration:none;text-align:center}button:hover,a.action:hover{background:#8792a312}button:disabled{opacity:.5;cursor:default}button.primary,a.primary{background:var(--accent);color:#fff;border-color:var(--accent)}button.primary:hover,a.primary:hover{background:#294fa9}
input:focus-visible,select:focus-visible,button:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid #547cdb88;outline-offset:3px}input[type=checkbox]{width:18px;height:18px;min-height:18px;accent-color:var(--accent);flex:none}.check{display:flex;align-items:center;gap:9px;font-size:14px}
.muted{color:var(--muted)}.badge{font-size:12px;line-height:1.5;border-radius:20px;padding:4px 9px;background:#edf2ff;color:#3e5c9c}.warning{background:#bb802513;color:#926319;border-radius:9px;padding:10px 12px}.danger{color:#b4413b}details>summary{cursor:pointer;font-size:14px;padding:10px 0;line-height:1.6}details[open]>summary{margin-bottom:10px}.output{background:linear-gradient(120deg,#eef3ff,var(--panel));display:grid;gap:14px}.output h2{font-size:18px}.feed{width:100%;font-family:ui-monospace,monospace;font-size:12px}.link-details{border-top:1px solid var(--line);padding-top:4px}.qr{display:inline-block;padding:10px;background:white;border-radius:12px}.qr svg{width:190px;height:190px;display:block}
.chooser{margin-top:18px;padding:16px;border-radius:12px;background:#8792a30b;border:1px solid var(--line)}.chooser input{width:100%}.catalog{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:14px;max-height:320px;overflow:auto}.catalog button{text-align:left;display:flex;justify-content:space-between;gap:8px}.catalog button[data-added=true]{background:#345fc210;color:var(--accent)}
.games{display:grid;gap:14px;margin-top:18px}.game{border:1px solid var(--line);border-radius:13px;padding:18px}.game-head{margin-bottom:14px}.game .row{margin:10px 0}.game .health{margin-top:6px;font-size:12px}.source-settings{border-top:1px solid var(--line);margin-top:10px}.activity-details{border-top:1px solid var(--line);margin-top:14px}.items{max-height:430px;overflow:auto;border:1px solid var(--line);border-radius:10px}.item{display:flex;align-items:flex-start;gap:10px;padding:12px;border-bottom:1px solid var(--line);cursor:pointer}.item:last-child{border-bottom:0}.item input{margin-top:3px}.item-body{flex:1;min-width:0}.item-title{display:block;font-size:14px;line-height:1.55;overflow-wrap:anywhere}.item-meta{display:block;font-size:12px;color:var(--muted);margin-top:4px;line-height:1.6}.item.off{opacity:.55}.empty{padding:24px 12px;text-align:center;font-size:14px;color:var(--muted);line-height:1.8}.status{font-size:13px;line-height:1.6;overflow-wrap:anywhere}.error{color:#b4413b}.savebar{position:sticky;bottom:12px;z-index:2;border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:14px 18px;box-shadow:0 6px 24px #25314b14}.savebar p{margin-top:3px}.advanced{border-top:1px solid var(--line);padding-top:4px}.read-actions{display:flex;align-items:center;gap:8px}.manual-copy{width:100%}
.activity-group{border-bottom:1px solid var(--line)}.activity-group:last-child{border-bottom:0}.activity-group>summary{padding:12px;background:#8792a30b;font-weight:600}.activity-group[open]>summary{margin-bottom:0}.group-children{margin-left:16px;border-left:2px solid var(--line)}.group-actions{display:flex;gap:8px;padding:8px 12px}.group-actions button{font-size:12px;min-height:32px;padding:5px 9px}
@media(prefers-color-scheme:dark){:host{--panel:var(--dsw-alias-background-l1,#1c2534);--muted:#a9b6c9;--line:#9badc52e}.output{background:linear-gradient(120deg,#243651,var(--panel))}.badge{background:#314366;color:#c2d2ff}.warning{color:#e6bb72}}
@media(max-width:600px){.section,.output,.connection{padding:16px;border-radius:14px}.game{padding:14px}.catalog{grid-template-columns:1fr}.field{min-width:100%}.game-head{align-items:flex-start}.game-head button{padding:6px 10px;min-height:34px}.savebar{bottom:8px;padding:12px}.savebar .toolbar{gap:8px}.savebar .primary{flex:1}.read-actions{width:100%}.read-actions button{flex:1}.card{gap:16px}}
`;
const modeLabels={range:'完整活动时段',end:'仅显示结束时间',milestones:'开始和结束两个时间点'};
const encodeCode=binding=>btoa(JSON.stringify(binding)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

export function mountSubscriptionSettings(host,options={}) {
  const root=host.shadowRoot || host.attachShadow({mode:'open'}),document=host.ownerDocument;
  root.innerHTML='<style>'+GCS_STYLE+'</style><section class="card"></section>';
  const card=root.querySelector('.card');let alive=true,busy=false,dirty=false,catalog=[],binding=null,revision=0,lastView=null;
  const choices=new Map(),itemCache=new Map(),openGames=new Set(),activityFilters=new Map(),groupOpen=new Map();
  const node=(tag,text,attributes={})=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;for(const [k,v]of Object.entries(attributes))el.setAttribute(k,v);return el;};
  const append=(parent,...children)=>{parent.append(...children);return parent;};
  const row=(...children)=>append(node('div',undefined,{class:'row'}),...children);
  const input=(type,label,value='')=>{const el=node('input',undefined,{type,'aria-label':label});el.value=value;return el;};
  const field=(label,element)=>append(node('label',undefined,{class:'field'}),node('span',label),element);
  const button=(label,fn,primary=false)=>{const el=node('button',label,{type:'button',...(primary?{class:'primary'}:{})});el.addEventListener('click',()=>void run(fn));return el;};
  const select=(label,entries,value,change)=>{const el=node('select',undefined,{'aria-label':label});for(const [v,t]of entries)el.append(node('option',t,{value:v}));el.value=value;el.addEventListener('change',()=>change(el.value));return el;};
  const status=node('div','正在读取设置…',{class:'status',role:'status','aria-live':'polite'});
  async function run(fn){if(busy||!alive)return;busy=true;setDisabled(true);status.textContent='处理中…';status.classList.remove('error');try{await fn();}catch(error){status.textContent=error.message||'操作失败';status.classList.add('error');}finally{busy=false;if(alive){setDisabled(false);retry.hidden=!status.classList.contains('error')||!!lastView;}}}
  function setDisabled(value){for(const el of root.querySelectorAll('button,input,select'))el.disabled=value||el.dataset.disabled==='true';server.disabled=value||!!binding;}
  const retry=button('重试载入设置',async()=>{if(binding)await loadBinding();else await connect();});retry.hidden=true;
  const server=input('url','订阅服务地址',options.serverURL||'http://127.0.0.1:8787');
  const createKey=input('password','创建码');createKey.autocomplete='off';
  const createKeyField=field('创建码',createKey),management=input('password','管理码');management.autocomplete='off';
  const connection=node('div',undefined,{class:'connection stack'}),serviceDetails=node('details');
  const attach=node('details');attach.open=true;
  append(attach,node('summary','恢复已有订阅'),node('p','换浏览器或设备时，粘贴管理码即可找回原来的链接和关注列表。'),row(field('管理码',management),button('绑定订阅',attachBinding)));
  append(serviceDetails,node('summary','服务连接'),row(field('订阅服务地址',server),button('连接服务',connect)));
  append(connection,node('h2','开始使用'),node('p','先添加游戏，再用创建码生成订阅。已有订阅可以直接恢复。'),attach,createKeyField,serviceDetails);

  const editor=node('div',undefined,{class:'stack'});editor.hidden=true;
  const name=input('text','日历名称','我的二游日历');name.maxLength=80;
  const mode=select('默认日程显示',Object.entries(modeLabels),'range',()=>{markDirty();renderGames();});
  const gacha=input('checkbox','默认订阅卡池'),event=input('checkbox','默认订阅活动');gacha.checked=event.checked=true;
  for(const el of [gacha,event])el.addEventListener('change',()=>{markDirty();renderGames();});name.addEventListener('input',markDirty);
  const defaults=node('details',undefined,{class:'section'});
  append(defaults,node('summary','日历名称与默认显示'),row(field('日历名称',name),field('默认日程显示',mode)),row(append(node('label',undefined,{class:'check'}),gacha,node('span','卡池')),append(node('label',undefined,{class:'check'}),event,node('span','活动'))),node('p','这些是默认设置，每款游戏还可以单独调整。仅结束时间会在截止时刻显示一条日程，不自动设置提醒。'));

  const output=node('section',undefined,{class:'output'});output.hidden=true;
  const eventCount=node('p'),feed=input('text','订阅链接');feed.readOnly=true;feed.className='feed';
  const subscribe=node('a','在苹果日历中订阅',{class:'action primary'});
  const copyFeed=button('复制订阅链接',async()=>{await copy(feed.value);status.textContent='订阅链接已复制，调整设置后仍使用这一条链接';});
  const qrDetails=node('details',undefined,{class:'link-details'}),qr=node('div',undefined,{class:'qr'}),environment=node('p');
  const qrHint=node('p','在电脑上打开此页时，用 iPhone 相机扫描二维码。');
  append(qrDetails,node('summary','查看链接与扫码二维码'),feed,row(qr),qrHint);
  append(output,append(node('div',undefined,{class:'toolbar'}),append(node('div',undefined,{class:'stack'}),node('h2','你的订阅链接'),eventCount),row(subscribe,copyFeed)),environment,qrDetails);

  const gamesSection=node('section',undefined,{class:'section'}),count=node('span','',{class:'badge'}),gamesList=node('div',undefined,{class:'games'});
  const chooser=node('div',undefined,{class:'chooser'});chooser.hidden=true;
  const search=input('search','搜索游戏');search.placeholder='搜索游戏名称或区服';
  const catalogList=node('div',undefined,{class:'catalog'});
  search.addEventListener('input',renderCatalog);
  const addButton=button('＋ 添加游戏',()=>{chooser.hidden=!chooser.hidden;addButton.setAttribute('aria-expanded',String(!chooser.hidden));if(!chooser.hidden){renderCatalog();search.focus();}status.textContent='选择想关注的游戏，保存后加入订阅';},true);addButton.setAttribute('aria-expanded','false');
  append(chooser,search,catalogList);
  append(gamesSection,append(node('div',undefined,{class:'toolbar'}),row(node('h2','关注的游戏'),count),addButton),node('p','展开“选择具体活动”，逐项决定哪些内容出现在日历里。'),chooser,gamesList);
  const saveButton=button('创建订阅',save,true),dirtyLabel=node('strong','设置已同步'),saveHint=node('p','保存后会更新原链接，手机在下次刷新时获取更改。');
  const reload=button('重新读取',async()=>{if(dirty&&!document.defaultView.confirm('尚有未保存的修改，重新读取将放弃这些修改。是否继续？'))return;await loadBinding();});
  const savebar=append(node('div',undefined,{class:'savebar'}),append(node('div',undefined,{class:'toolbar'}),append(node('div'),dirtyLabel,saveHint),append(node('div',undefined,{class:'read-actions'}),reload,saveButton)));
  append(editor,defaults,gamesSection,savebar);
  const advanced=node('details',undefined,{class:'advanced'});advanced.hidden=true;
  const detach=button('解除本机绑定',async()=>{if(dirty&&!document.defaultView.confirm('解除绑定会放弃未保存的修改，线上订阅仍保留。是否继续？'))return;await options.saveBinding?.(null);binding=null;lastView=null;revision=0;itemCache.clear();choices.clear();dirty=false;output.hidden=advanced.hidden=true;connection.hidden=false;setDisabled(false);await connect();status.textContent='已解除本机绑定，线上订阅仍保留';});
  const deleteButton=button('删除线上订阅',async()=>{if(!binding)throw Error('请先读取订阅');if(!document.defaultView.confirm('删除后，所有设备上的这条订阅链接都将失效。是否继续？'))return;await api('/api/subscriptions/'+binding.id,{method:'DELETE'});await options.saveBinding?.(null);binding=null;lastView=null;revision=0;itemCache.clear();choices.clear();dirty=false;output.hidden=advanced.hidden=true;connection.hidden=false;await connect();status.textContent='线上订阅已删除';});deleteButton.className='danger';
  append(advanced,node('summary','跨设备管理与高级操作'),node('p','管理码可以修改订阅，请只保留给自己。解除本机绑定不会删除日历。'),row(button('复制管理码',async()=>{await copy(encodeCode(binding));status.textContent='管理码已复制，可在另一台设备上恢复此订阅';}),detach,deleteButton));
  const manualCopy=input('text','手动复制内容');manualCopy.hidden=true;manualCopy.readOnly=true;manualCopy.className='manual-copy';
  append(card,output,connection,status,retry,editor,advanced,manualCopy);
  function markDirty(){dirty=true;dirtyLabel.textContent='有未保存的更改';status.textContent='调整尚未保存，订阅内容暂时保持原样';status.classList.remove('error');}
  async function copy(text){try{await document.defaultView.navigator.clipboard.writeText(text);}catch{manualCopy.hidden=false;manualCopy.value=text;manualCopy.focus();manualCopy.select();throw Error('无法自动复制，内容已选中，请手动复制');}}
  async function request(origin,path,init={}){const response=await fetch(origin+path,{...init,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json',...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}});const body=await response.json();if(!response.ok)throw Error(body.error||`服务返回 HTTP ${response.status}`);return body;}
  function api(path,init={}){const origin=normalizeServiceURL(server.value);if(binding&&origin!==binding.server)throw Error('请先解除绑定再切换服务');return request(origin,path,{...init,headers:{...init.headers,...(binding?{Authorization:'Bearer '+binding.editToken}:{})}});}
  async function loadCatalog(){catalog=(await api('/api/games')).games;renderCatalog();}
  async function connect(){const origin=normalizeServiceURL(server.value);await options.authorize?.(origin);server.value=origin;await loadCatalog();if(binding){await loadBinding();return;}const seeds=await options.seed?.()||[];applyPreferences({name:name.value,mode:'range',kinds:['gacha','event'],games:seeds});editor.hidden=false;chooser.hidden=choices.size>0;addButton.setAttribute('aria-expanded',String(!chooser.hidden));saveButton.textContent='创建订阅';reload.hidden=true;dirtyLabel.textContent='选择游戏后创建订阅';status.textContent='游戏列表已载入，可以添加关注';}
  async function attachBinding(){if(dirty&&!document.defaultView.confirm('绑定另一份订阅会放弃当前未保存的修改。是否继续？'))return;const next=parseManagementCode(management.value);await options.authorize?.(next.server);const result=await request(next.server,'/api/subscriptions/'+next.id,{headers:{Authorization:'Bearer '+next.editToken}});binding=next;server.value=next.server;await options.saveBinding?.(binding);await loadCatalog();applyView(result);management.value='';await reloadOpenItems();status.textContent='已恢复原订阅，关注与链接保持不变';}
  async function loadBinding(){if(!binding)throw Error('请先创建订阅，或使用管理码恢复');await options.authorize?.(binding.server);await loadCatalog();const result=await api('/api/subscriptions/'+binding.id);applyView(result);await reloadOpenItems();status.textContent='已自动载入订阅，可以直接调整游戏和活动';}
  const choiceFor=id=>({id,gachaSource:'',eventSource:'',mode:'inherit',kinds:null,selection:'all',excludedItems:[],includedItems:[]});
  function applyPreferences(value){name.value=value.name;mode.value=value.mode;gacha.checked=value.kinds.includes('gacha');event.checked=value.kinds.includes('event');choices.clear();for(const choice of value.games)if(catalog.some(g=>g.id===choice.id))choices.set(choice.id,{...choiceFor(choice.id),...choice});renderGames();renderCatalog();}
  function renderCatalog(){catalogList.replaceChildren();const query=search.value.trim().toLowerCase();const matches=catalog.filter(g=>!query||g.name.toLowerCase().includes(query)||g.id.includes(query));for(const game of matches){const added=choices.has(game.id);const add=button(game.name+(added?' · 已添加':' ＋'),()=>{if(!choices.has(game.id)){choices.set(game.id,choiceFor(game.id));markDirty();renderGames();renderCatalog();status.textContent=`已添加${game.name}，保存后生效`;}});add.dataset.added=String(added);add.dataset.disabled=String(added);add.disabled=busy||added;catalogList.append(add);}if(!matches.length)catalogList.append(node('p','没有找到这款游戏或区服'));}
  function currentKinds(choice){return choice.kinds??[...(gacha.checked?['gacha']:[]),...(event.checked?['event']:[])];}
  function isIncluded(choice,item){return choice.selection==='selected'?choice.includedItems.includes(item.uid):!choice.excludedItems.includes(item.uid);}
  function setIncluded(choice,item,included){const key=choice.selection==='selected'?'includedItems':'excludedItems',set=new Set(choice[key]);if(included===(key==='includedItems'))set.add(item.uid);else set.delete(item.uid);choice[key]=[...set];}
  function matchesSaved(choice){const saved=lastView?.preferences.games.find(g=>g.id===choice.id);return saved&&saved.gachaSource===choice.gachaSource&&saved.eventSource===choice.eventSource;}
  function renderGames(){gamesList.replaceChildren();count.textContent=`${choices.size} 款`;for(const choice of choices.values()){
    const game=catalog.find(g=>g.id===choice.id);if(!game)continue;
    const block=node('article',undefined,{class:'game'}),source=lastView?.sources.find(s=>s.id===game.id);
    const remove=button('移除',()=>{choices.delete(game.id);openGames.delete(game.id);markDirty();renderGames();renderCatalog();});remove.setAttribute('aria-label','移除 '+game.name);
    append(block,append(node('div',undefined,{class:'toolbar game-head'}),append(node('div'),node('h3',game.name),node('p',source?`${source.health}${source.checkedAt?' · 更新于 '+new Date(source.checkedAt).toLocaleString():''}`:'保存后获取日程',{class:'health'})),remove));
    const gameMode=select(game.name+' 日程显示',[['inherit','跟随默认 · '+modeLabels[mode.value]],...Object.entries(modeLabels)],choice.mode,v=>{choice.mode=v;markDirty();renderGames();});
    const content=select(game.name+' 订阅内容',[['inherit','跟随默认内容'],['both','卡池与活动'],['gacha','仅卡池'],['event','仅活动'],['none','暂停该游戏日程']],choice.kinds===null?'inherit':choice.kinds.length===2?'both':choice.kinds[0]||'none',v=>{choice.kinds=v==='inherit'?null:v==='both'?['gacha','event']:v==='none'?[]:[v];markDirty();renderGames();});
    append(block,row(field('日程显示',gameMode),field('订阅内容',content)));
    const detail=node('details',undefined,{class:'activity-details'});detail.open=openGames.has(game.id);append(detail,node('summary','选择具体活动与卡池'));const body=node('div');detail.append(body);
    detail.addEventListener('toggle',()=>{if(!alive||!detail.isConnected)return;if(detail.open){openGames.add(game.id);if(!itemCache.has(game.id)&&matchesSaved(choice))void run(async()=>{await loadItems(game.id);});}else openGames.delete(game.id);});
    block.append(detail);renderItems(body,game,choice);
    const sources=node('details',undefined,{class:'source-settings'});append(sources,node('summary','调整数据来源'));
    const sourceRow=row();for(const [key,label,standard,alternates]of [['gachaSource','卡池来源',game.source,game.altSources],['eventSource','活动来源',game.eventSource,game.eventAltSources]])sourceRow.append(field(label,select(game.name+' '+label,[['',standard||'未配置'],...alternates.map(a=>[a.value,a.label])],choice[key],v=>{choice[key]=v;choice.selection='all';choice.excludedItems=[];choice.includedItems=[];itemCache.delete(game.id);markDirty();renderGames();status.textContent='来源已更改，保存后读取新来源；原活动选择已清空，新活动默认加入';})));
    append(sources,sourceRow,node('p','来源切换后会重新获取日程，原来源的活动勾选会清空。'));block.append(sources);gamesList.append(block);
  }if(!choices.size)gamesList.append(node('div','还没有关注的游戏。点击“添加游戏”，选几款开始吧。',{class:'empty'}));setDisabled(busy);}
  async function loadItems(id,refreshSummary=true){
    const [data,summary]=await Promise.all([api('/api/subscriptions/'+binding.id+'/items?game='+encodeURIComponent(id)),refreshSummary?api('/api/subscriptions/'+binding.id):null]);
    if(summary){
      if(summary.revision!==revision)throw Error('另一端已修改设置，请重新读取后再调整活动');
      // Source refreshes update availability and counts, never the local draft
      // or its revision. Reapplying preferences here would discard unsaved choices.
      lastView={...lastView,sources:summary.sources,events:summary.events};renderOutput(lastView);
    }
    const choice=choices.get(id);if(choice&&matchesSaved(choice)&&data.profileKey===lastView.preferences.games.find(g=>g.id===id).profileKey){itemCache.set(id,data);renderGames();}
    status.textContent=!data.checkedAt?'正在等待后台首次更新，完成后会自动加入原订阅':dirty?'活动列表已刷新，未保存的选择保持不变':'活动列表已刷新';
  }
  async function reloadOpenItems(){for(const id of openGames)if(choices.has(id)&&matchesSaved(choices.get(id)))await loadItems(id,false);}
  function renderItems(body,game,choice){
    const data=itemCache.get(game.id),saved=matchesSaved(choice);
    if(!saved){body.append(node('p','先保存这款游戏及来源设置，再选择具体活动。首次获取由服务定时完成。',{class:'warning'}));return;}
    if(!data){body.append(node('p','正在准备活动列表。'),button('重试读取活动',async()=>{await loadItems(game.id);}));return;}
    const selection=select(game.name+' 新活动处理',[['all','自动加入新活动'],['selected','只保留手动勾选的活动']],choice.selection,v=>{if(v===choice.selection)return;if(v==='selected')choice.includedItems=data.items.filter(item=>isIncluded(choice,item)).map(item=>item.uid);else choice.excludedItems=data.items.filter(item=>!isIncluded(choice,item)).map(item=>item.uid);choice.selection=v;markDirty();renderGames();});
    append(body,row(field('以后抓到的新活动',selection),button('刷新活动列表',async()=>{await loadItems(game.id);})),node('p',choice.selection==='all'?'新活动会自动加入；你取消的条目会保持取消，即使该活动改期。':'只订阅你明确勾选的条目，之后的新活动需要在这里手动加入。'));
    if(!data.items.length){body.append(node('p',data.checkedAt?'暂时没有可选日程，请查看游戏下方的来源状态。':'新添加的游戏将在下一轮后台更新后显示。刷新列表可查看进度，不会立即抓取公告。',{class:'empty'}));return;}
    const filter=activityFilters.get(game.id)||{query:'',time:'current'};activityFilters.set(game.id,filter);
    const find=input('search',game.name+' 搜索活动',filter.query);find.placeholder='搜索活动或卡池';
    const when=select(game.name+' 活动时间范围',[['current','进行中与即将开始'],['all','全部（含近 30 天已结束）']],filter.time,v=>{filter.time=v;draw();});
    const selectionCount=node('p'),list=node('div',undefined,{class:'items'});
    const visible=()=>data.items.filter(item=>(filter.time==='all'||item.endTs>=Date.now())&&(!filter.query||(item.title+' '+(item.group?.title||'')).toLowerCase().includes(filter.query.toLowerCase()))).sort((a,b)=>a.endTs-b.endTs||a.uid.localeCompare(b.uid));
    const batch=included=>{for(const item of visible())if(currentKinds(choice).includes(item.side))setIncluded(choice,item,included);markDirty();draw();};
    append(body,row(field('查找日程',find),field('时间范围',when)),row(button('全选当前列表',()=>batch(true)),button('取消当前列表',()=>batch(false))),selectionCount,list,node('p','时间按当前设备时区显示；已结束的日程保留 30 天供日历同步。'));
    find.addEventListener('input',()=>{filter.query=find.value.trim();draw();});
    const date=ts=>new Date(ts).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
    const groupSummaries=[];
    function updateCount(){const chosen=data.items.filter(i=>currentKinds(choice).includes(i.side)&&isIncluded(choice,i)).length;selectionCount.textContent=`已选择 ${chosen} / ${data.items.length} 条 · 当前列表 ${visible().length} 条`;for(const {summary,group}of groupSummaries){const selected=group.items.filter(i=>currentKinds(choice).includes(i.side)&&isIncluded(choice,i)).length;summary.textContent=`${group.kind==='version'?'版本 · ':group.kind==='announcement'?'公告 · ':''}${group.title} · ${selected} / ${group.items.length} 条`;}}
    function draw(){list.replaceChildren();groupSummaries.length=0;const kinds=currentKinds(choice),items=visible();
      for(const group of groupCalendarItems(items)){
        const details=node('details',undefined,{class:'activity-group'}),summary=node('summary'),stateKey=game.id+'|'+group.key;
        details.open=groupOpen.get(stateKey)!==false;details.addEventListener('toggle',()=>{if(details.isConnected)groupOpen.set(stateKey,details.open);});
        groupSummaries.push({summary,group});details.append(summary);
        const selectGroup=included=>{for(const item of group.items)if(kinds.includes(item.side))setIncluded(choice,item,included);markDirty();draw();};
        const selectAll=button('全选本组',()=>selectGroup(true)),selectNone=button('取消本组',()=>selectGroup(false));selectAll.setAttribute('aria-label',game.name+' 全选 '+group.title);selectNone.setAttribute('aria-label',game.name+' 取消 '+group.title);
        details.append(append(node('div',undefined,{class:'group-actions'}),selectAll,selectNone));const children=node('div',undefined,{class:'group-children'});details.append(children);list.append(details);
      for(const item of group.items){const enabled=kinds.includes(item.side),check=input('checkbox',game.name+' 订阅 '+item.title);check.checked=enabled&&isIncluded(choice,item);check.dataset.disabled=String(!enabled);check.disabled=busy||!enabled;
        check.addEventListener('change',()=>{setIncluded(choice,item,check.checked);markDirty();updateCount();});
        const effectiveMode=choice.mode==='inherit'?mode.value:choice.mode;
        const times=effectiveMode==='end'?'结束于 '+date(item.endTs):Number.isFinite(item.startTs)?date(item.startTs)+' — '+date(item.endTs):'开始时刻待定 · 结束于 '+date(item.endTs);
        const meta=[item.side==='gacha'?'卡池':'活动',times,item.endTs<Date.now()?'已结束':!Number.isFinite(item.startTs)?'仅提供结束提醒':item.startTs>Date.now()?'未开始':'进行中',!enabled?'该类型已关闭':'',item.stale?'沿用上次数据':''].filter(Boolean).join(' · ');
        children.append(append(node('label',undefined,{class:'item'+(!enabled?' off':'')}),check,append(node('span',undefined,{class:'item-body'}),node('span',item.title,{class:'item-title'}),node('span',meta,{class:'item-meta'}))));
      }}updateCount();if(!items.length)list.append(node('div','当前范围没有日程。可以切换“全部”查看近期已结束的活动。',{class:'empty'}));
    }draw();
  }
  function applyView(result){lastView=result;revision=result.revision;itemCache.clear();dirty=false;applyPreferences(result.preferences);editor.hidden=false;output.hidden=advanced.hidden=false;connection.hidden=true;saveButton.textContent='保存设置';reload.hidden=false;dirtyLabel.textContent='设置已同步';renderOutput(result);}
  function renderOutput(result){feed.value=result.feedURL;eventCount.textContent=`已关注 ${result.preferences.games.length} 款游戏 · 当前日程 ${result.events} 条`;
    const local=isLocalSubscription(result),pending=result.sources.every(s=>!s.checkedAt);qr.replaceChildren();qr.hidden=subscribe.hidden=qrHint.hidden=local||pending;qr.parentElement.hidden=local||pending;qrDetails.querySelector('summary').textContent=local?'查看本机测试链接':'查看链接与扫码二维码';
    subscribe.removeAttribute('href');if(!local&&!pending){subscribe.href=result.feedURL.replace(/^https?:/,'webcal:');const code=subscriptionQR(0,'M');code.addData(subscribe.href);code.make();qr.innerHTML=code.createSvgTag({cellSize:4,margin:4,scalable:true});}
    environment.textContent=local?(result.demo?'当前是明确标记的测试数据，本机链接不能在 iPhone 订阅。':'本机验证链接不能在 iPhone 订阅。'):pending?'首次日程正在等待获取，完成后即可扫码订阅。':'链接保持不变，保存设置后，苹果日历会在下次刷新时更新。';environment.className=local||pending?'warning':'';
  }
  async function save(){const value={name:name.value.trim(),mode:mode.value,kinds:[...(gacha.checked?['gacha']:[]),...(event.checked?['event']:[])],games:[...choices.values()]};if(!value.games.length||!value.kinds.length)throw Error('请至少选择一款游戏和一种默认日程内容');
    const result=binding?await api('/api/subscriptions/'+binding.id,{method:'PUT',body:JSON.stringify({revision,preferences:value})}):await api('/api/subscriptions',{method:'POST',headers:{'X-Create-Key':createKey.value},body:JSON.stringify(value)});
    if(!binding){binding={v:1,server:normalizeServiceURL(server.value),id:result.id,editToken:result.editToken};await options.saveBinding?.(binding);}createKey.value='';applyView(result);await reloadOpenItems();const pending=result.sources.filter(s=>!s.checkedAt).length;status.textContent=`已保存，当前日程 ${result.events} 条。${isLocalSubscription(result)?'当前为本机验证。':pending?`${pending} 款游戏等待首次更新，完成后会自动加入原订阅。`:'订阅链接不变，苹果日历刷新后更新。'}`;
  }
  const beforeUnload=e=>{if(dirty){e.preventDefault();e.returnValue='';}};document.defaultView.addEventListener('beforeunload',beforeUnload);
  void run(async()=>{const value=await options.loadBinding?.();if(!alive)return;if(value){binding=parseManagementCode(encodeCode(value));server.value=binding.server;await loadBinding();}else if(options.autoConnect){await connect();}else{status.textContent='连接服务或恢复已有订阅，即可添加游戏';serviceDetails.open=true;}});
  return ()=>{alive=false;document.defaultView.removeEventListener('beforeunload',beforeUnload);root.replaceChildren();};
}
