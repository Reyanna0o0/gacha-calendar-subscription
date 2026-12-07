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
export function activityIncluded(choice,item) {
  if(choice.selection==='selected')return (choice.includedItems||[]).includes(item.uid);
  if((choice.excludedItems||[]).includes(item.uid))return false;
  if(choice.selection==='recommended')return (choice.includedItems||[]).includes(item.uid)||item.recommendation?.recommended===true;
  return true;
}
export function setActivityIncluded(choice,item,included) {
  const yes=new Set(choice.includedItems||[]),no=new Set(choice.excludedItems||[]);
  if(included){yes.add(item.uid);no.delete(item.uid);}else{no.add(item.uid);yes.delete(item.uid);}
  choice.includedItems=[...yes];choice.excludedItems=[...no];
}
export function changeActivitySelection(choice,items,selection) {
  if(selection===choice.selection)return;
  if(selection==='selected')choice.includedItems=items.filter(item=>activityIncluded(choice,item)).map(item=>item.uid);
  // Old clients could retain inactive, conflicting override lists. Preserve the
  // effective manual choice when enabling recommendations, not the stale list.
  if(selection==='recommended') {
    if(choice.selection==='selected')choice.excludedItems=(choice.excludedItems||[]).filter(id=>!(choice.includedItems||[]).includes(id));
    else choice.includedItems=(choice.includedItems||[]).filter(id=>!(choice.excludedItems||[]).includes(id));
  }
  choice.selection=selection;
}
export function compareCalendarItems(a,b,sort='importance',now=Date.now()) {
  const ended=(a.endTs<now)-(b.endTs<now);
  if(sort==='end')return a.endTs-b.endTs||a.uid.localeCompare(b.uid);
  return ended||(a.recommendation?.priority??60)-(b.recommendation?.priority??60)||
    (a.startTs>now)-(b.startTs>now)||a.endTs-b.endTs||a.uid.localeCompare(b.uid);
}
export function groupCalendarItems(items,{sort='importance',now=Date.now()}={}) {
  const groups=new Map();
  for(const item of items){const key=item.group?.key || 'ungrouped';if(!groups.has(key))groups.set(key,{key,title:item.group?.title || '其他活动与卡池',kind:item.group?.kind || 'other',items:[]});groups.get(key).items.push(item);}
  const priority=g=>Math.min(...g.items.filter(i=>i.endTs>=now).map(i=>i.recommendation?.priority??60),100);
  const state=g=>g.items.every(i=>i.endTs<now)?2:g.items.every(i=>i.startTs>now)?1:0;
  return [...groups.values()].sort((a,b)=>sort==='end'?Math.min(...a.items.map(i=>i.endTs))-Math.min(...b.items.map(i=>i.endTs)):
    state(a)-state(b)||priority(a)-priority(b)||(a.kind==='other')-(b.kind==='other')||Math.max(...b.items.map(i=>i.endTs))-Math.max(...a.items.map(i=>i.endTs)));
}
const GCS_STYLE=`
:host{display:block;color:inherit;font:inherit;color-scheme:light dark;--accent:#2f6551;--accent-hover:#24533f;--line:#425a481c;--muted:#68766d;--panel:var(--dsw-alias-background-l1,#fff);--soft:#f5f7f3;--tint:#eaf0e7;--focus:#3c806b80}
*{box-sizing:border-box}[hidden]{display:none!important}h2,h3,p{margin:0}h2{font-size:18px;font-weight:650;letter-spacing:-.4px}h3{font-size:16px;font-weight:600;line-height:1.5;letter-spacing:-.2px}.card{display:grid;gap:20px}
p,.small{font-size:12px;line-height:1.8;color:var(--muted)}.section,.output,.connection{border:1px solid var(--line);border-radius:20px;padding:24px;background:var(--panel);box-shadow:0 2px 5px #23392b03}
.row,.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.toolbar{justify-content:space-between}.stack{display:grid;gap:16px}.field{display:grid;gap:8px;flex:1;min-width:180px;font-size:12px;color:var(--muted)}.field input,.field select{width:100%;color:var(--ink,inherit)}
input,select,button,a.action{font:inherit;font-size:13px;line-height:1.5;border:1px solid var(--line);border-radius:10px;padding:11px 14px;background:var(--panel);color:inherit;max-width:100%;min-height:44px}
button,a.action{cursor:pointer;text-decoration:none;text-align:center;font-weight:500;touch-action:manipulation;transition:background .16s,border-color .16s,box-shadow .16s,transform .16s}button:disabled{opacity:.45;cursor:default}button:not(:disabled):active,a.action:active{transform:translateY(1px)}
button.primary,a.primary{background:var(--accent);color:#fff;border-color:var(--accent);box-shadow:0 2px 4px #18372810}button.quiet{background:transparent;border-color:transparent;color:var(--muted)}
@media(hover:hover){button:not(:disabled):hover,a.action:hover{background:var(--soft);border-color:#47775a50}button.primary:not(:disabled):hover,a.primary:hover{background:var(--accent-hover);border-color:var(--accent-hover)}summary:hover{color:var(--accent)}}
input:focus-visible,select:focus-visible,button:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid var(--focus);outline-offset:3px}input[type=checkbox]{width:18px;height:18px;min-height:18px;accent-color:var(--accent);flex:none;margin:0}.check{display:flex;align-items:center;gap:9px;font-size:13px;min-height:44px}
.muted{color:var(--muted)}.badge{font-size:11px;line-height:1.5;border-radius:20px;padding:4px 9px;background:var(--soft);color:var(--muted);font-variant-numeric:tabular-nums}.warning{background:#bb802510;color:#8b601f;border-radius:10px;padding:12px 14px}.danger{color:#b4413b}
details>summary{display:flex;align-items:center;justify-content:space-between;gap:14px;cursor:pointer;font-size:13px;padding:13px 0;min-height:46px;line-height:1.6;list-style:none;transition:color .16s}summary::-webkit-details-marker{display:none}summary::after{content:'';width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(-45deg);flex:none;margin-right:4px;opacity:.55;transition:transform .18s}details[open]>summary::after{transform:rotate(45deg)}details[open]>summary{margin-bottom:12px}
.output{background:linear-gradient(115deg,#edf2e9,#f6f8f2);border-color:#3f714526;padding:26px 28px 14px;display:grid;gap:16px}.output h2{font-size:20px;letter-spacing:-.5px}.output .stack{gap:7px}.output .row{gap:8px}.output-kicker{font-size:10px;letter-spacing:.14em;color:var(--accent);font-weight:600}.output .toolbar{gap:20px}.output-note{font-size:12px}.feed{width:100%;font-family:ui-monospace,monospace;font-size:12px}.link-details{border-top:1px solid var(--line);color:var(--muted)}.qr{display:inline-block;padding:10px;background:white;border-radius:12px;margin:16px 0 8px}.qr svg{width:190px;height:190px;display:block}
.games-section>p{margin-top:7px}.chooser{margin-top:18px;padding:16px;border-radius:14px;background:var(--soft);border:1px solid var(--line)}.chooser input{width:100%}.chooser .toolbar{gap:8px;margin-bottom:12px}.chooser .toolbar input{flex:1;min-width:100px}.catalog{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-height:320px;overflow:auto;scroll-padding:4px}.catalog button{text-align:left;display:flex;align-items:center;justify-content:space-between;gap:8px}.catalog button[data-added=true]{background:var(--tint);color:var(--accent);opacity:.8}.catalog-mark{font-size:12px;white-space:nowrap}.catalog p{grid-column:1/-1}
.games{display:grid;gap:12px;margin-top:22px}.game{border:1px solid var(--line);border-radius:14px;padding:18px 20px;background:var(--panel)}.game-head{gap:12px;padding:0 0 13px}.game-heading{min-width:0}.game-summary{margin-top:4px;font-size:12px}.health{display:inline-flex;align-items:center;gap:6px;font-size:11px;white-space:nowrap;color:var(--muted)}.health::before{content:'';width:5px;height:5px;border-radius:50%;background:#6b9479}.health[data-tone=pending]::before{background:#b99b62}.health[data-tone=partial]::before{background:#c2964b}
.game .row{margin:12px 0}.activity-details,.game-settings{border-top:1px solid var(--line)}.activity-details>summary{font-weight:500}.game-settings>summary{color:var(--muted);font-size:12px}.game-settings:not([open])>summary{padding-bottom:2px;min-height:38px}.source-settings{background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:0 12px;margin-top:16px}.source-settings>summary{font-size:12px;color:var(--muted)}.source-settings p{overflow-wrap:anywhere}.game-remove{display:flex;justify-content:flex-end;margin-top:8px}.game-remove button{font-size:12px}
.activity-body>p{margin:8px 0}.activity-body>.row:first-child{margin-top:0}.items{max-height:460px;overflow:auto;border:1px solid var(--line);border-radius:12px;scroll-padding:8px;scrollbar-width:thin;scrollbar-color:#81968650 transparent}.item{display:flex;align-items:flex-start;gap:12px;padding:14px;border-bottom:1px solid var(--line);cursor:pointer;transition:background .14s}.item:hover{background:var(--soft)}.item:last-child{border-bottom:0}.item input{margin-top:3px}.item-body{flex:1;min-width:0}.item-title{display:block;font-size:13px;line-height:1.6;overflow-wrap:anywhere}.item-meta{display:block;font-size:11px;color:var(--muted);margin-top:5px;line-height:1.8}.item.off{opacity:.55}.empty{padding:30px 16px;text-align:center;font-size:13px;color:var(--muted);line-height:1.9}
.status{font-size:12px;color:var(--muted);line-height:1.7;overflow-wrap:anywhere;padding:0 4px}.status:empty{display:none}.error{color:#b4413b}.savebar{position:sticky;bottom:max(14px,env(safe-area-inset-bottom));z-index:2;border:1px solid var(--line);background:var(--panel);border-radius:16px;padding:16px 20px;box-shadow:0 8px 30px #23392b0c;transition:border-color .2s,box-shadow .2s}.savebar[data-dirty=true]{border-color:#38745760;box-shadow:0 8px 30px #23392b14}.savebar strong{font-size:13px;font-weight:550}.savebar p{margin-top:4px;font-size:11px}.savebar[data-dirty=true] strong{color:var(--accent)}.read-actions{display:flex;align-items:center;gap:8px}.defaults{padding:7px 22px}.defaults[open]{padding-bottom:22px}.defaults>summary{font-size:12px;color:var(--muted)}.defaults .row{margin:12px 0}.advanced{padding:0 4px;color:var(--muted)}.advanced>summary{font-size:12px}.advanced .row{margin-top:14px}.manual-copy{width:100%}
.activity-group{border-bottom:1px solid var(--line)}.activity-group:last-child{border-bottom:0}.activity-group>summary{padding:14px;background:var(--soft);font-size:12px;font-weight:600}.activity-group[open]>summary{margin-bottom:0}.group-children{margin-left:14px;border-left:2px solid var(--line)}.group-actions{display:flex;gap:6px;padding:6px 10px}.group-actions button{font-size:11px;padding:8px 10px;min-height:40px}.list-actions button{font-size:12px}.list-count{font-size:11px}.item-heading{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.item-heading .badge{padding:2px 7px;flex:none}.badge.recommended{background:var(--tint);color:var(--accent)}.item-meta:empty{display:none}
.delivery-options{display:flex;gap:12px 24px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:16px}.delivery-switch{display:flex;gap:4px;padding:4px;background:var(--soft);border:1px solid var(--line);border-radius:12px}.delivery-switch button{border-color:transparent;background:transparent;color:var(--muted);padding:8px 15px;min-height:40px}.delivery-switch button[aria-pressed=true]{background:var(--panel);color:var(--accent);border-color:var(--line);box-shadow:0 1px 4px #23392b0b}.title-options{max-width:310px;flex:1;min-width:180px}.title-options>summary{font-size:12px;color:var(--muted)}.title-options .field{margin:6px 0 10px}.output-draft{color:var(--accent);border-left:2px solid var(--accent);padding-left:10px}.split-links{border-top:1px solid var(--line)}.split-links>summary{color:var(--accent);font-weight:500}.split-feeds{display:grid;gap:10px}.game-feed{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px 18px 4px}.game-feed .stack{gap:4px}.game-feed h3{font-size:14px}.game-feed .link-details{margin-top:12px}.game-feed summary{font-size:12px}.game-feed .qr{display:table}.split-hint{font-size:11px;padding-bottom:8px}
@media(prefers-color-scheme:dark){:host{--accent:#91bea4;--accent-hover:#a8ceb7;--line:#bdd2c41c;--muted:#a3b2a7;--panel:var(--dsw-alias-background-l1,#1e2723);--soft:#242f29;--tint:#2c4034;--focus:#91bea480}.output{background:linear-gradient(115deg,#2b3c2e,#243128);border-color:#91bea42e}button.primary,a.primary{color:#17271e}.warning{color:#dfb575}.danger,.error{color:#f0998f}.savebar[data-dirty=true]{border-color:#91bea460}.health::before{background:#91bea4}.health[data-tone=partial]::before,.health[data-tone=pending]::before{background:#d8b16e}}
@media(max-width:600px){.section,.connection{padding:18px;border-radius:16px}.output{padding:22px 20px 10px;border-radius:18px}.output .toolbar{display:grid;gap:18px}.output .row{flex-wrap:wrap}.output .row>a,.output .row>button{flex:1;white-space:nowrap;padding-inline:10px;font-size:12px}.output h2{font-size:20px}.card{gap:16px}.games{margin-top:18px}.game{padding:16px}.game-head{align-items:flex-start;gap:6px}.health{font-size:10px;padding-top:4px}.game-heading{flex:1;min-width:120px}.game h3{font-size:15px}.game-summary{font-size:11px}.catalog{grid-template-columns:1fr}.field{min-width:100%}input,select{font-size:16px}select{padding:11px 10px}.row{gap:10px}.savebar{bottom:max(10px,env(safe-area-inset-bottom));padding:14px 16px}.savebar .toolbar{gap:12px;flex-wrap:nowrap}.savebar p{max-width:180px}.savebar[data-dirty=false] p{display:none}.read-actions{flex:none}.read-actions .primary{white-space:nowrap}.defaults{padding:5px 18px}.defaults[open]{padding-bottom:18px}.items{max-height:420px}.group-children{margin-left:8px}.item{padding:12px 10px;gap:10px}.game-remove{justify-content:flex-start}}
.group-manager{border-top:1px solid var(--line)}.group-manager>summary{font-weight:500}.group-manager>.row{margin:12px 0}.subscription-groups{display:grid;gap:10px;margin-top:14px}.subscription-group{border:1px solid var(--line);background:var(--panel);border-radius:12px;padding:0 16px}.subscription-group[open]{padding-bottom:16px}.subscription-group>.field{margin:6px 0 12px}.group-heading{display:grid;gap:4px;min-width:0}.group-heading strong{font-size:13px;font-weight:550;overflow-wrap:anywhere}.group-members{font-size:11px;color:var(--muted);font-weight:400;overflow-wrap:anywhere}.group-picker{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}.group-choice{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;min-height:48px;cursor:pointer;font-size:12px}.group-choice:has(input:checked){background:var(--tint);border-color:var(--focus)}.group-choice>span{display:grid;gap:4px;overflow-wrap:anywhere}.group-choice small{font-size:10px;color:var(--muted)}.subscription-group>.row{justify-content:space-between;margin:8px 0}.subscription-group>p:last-child{font-size:11px}
@media(max-width:600px){.activity-filters>.field{min-width:calc(50% - 5px)}.activity-filters>.field:first-child{min-width:100%}.group-picker{grid-template-columns:1fr}.subscription-group{padding:0 12px}.delivery-switch button{white-space:nowrap!important;padding-inline:5px!important}}
@media(prefers-reduced-motion:reduce){*,*::after{transition:none!important;scroll-behavior:auto!important}}
@media(max-width:600px){.delivery-options{gap:8px}.delivery-switch{width:100%}.delivery-switch button{flex:1;font-size:12px;padding:8px}.title-options{max-width:none;width:100%}.title-options>summary{min-height:40px;padding:8px 0}.game-feed{padding:16px 14px 2px}.game-feed .toolbar{display:flex!important;gap:12px!important}.game-feed .toolbar>.row{width:100%}.output .game-feed .row>a,.output .game-feed .row>button{flex:1}.game-feed .link-details{margin-top:10px}}
`;
const modeLabels={range:'完整活动时段',end:'仅显示结束时间',milestones:'开始和结束两个时间点'};
const encodeCode=binding=>btoa(JSON.stringify(binding)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

export function mountSubscriptionSettings(host,options={}) {
  const root=host.shadowRoot || host.attachShadow({mode:'open'}),document=host.ownerDocument;
  root.innerHTML='<style>'+GCS_STYLE+'</style><section class="card"></section>';
  const card=root.querySelector('.card');let alive=true,busy=false,dirty=false,catalog=[],binding=null,revision=0,lastView=null,subscriptionMode='combined',subscriptionGroups=[];
  const choices=new Map(),itemCache=new Map(),openGames=new Set(),activityFilters=new Map(),groupOpen=new Map(),openSettings=new Set(),openSources=new Set();
  const node=(tag,text,attributes={})=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;for(const [k,v]of Object.entries(attributes))el.setAttribute(k,v);return el;};
  const append=(parent,...children)=>{parent.append(...children);return parent;};
  const row=(...children)=>append(node('div',undefined,{class:'row'}),...children);
  const input=(type,label,value='')=>{const el=node('input',undefined,{type,'aria-label':label});el.value=value;return el;};
  const field=(label,element)=>append(node('label',undefined,{class:'field'}),node('span',label),element);
  const button=(label,fn,primary=false,blocking=true)=>{const el=node('button',label,{type:'button',...(primary?{class:'primary'}:{})});el.addEventListener('click',()=>{if(busy||!alive||el.disabled)return;if(blocking)void run(fn);else fn();});return el;};
  const localButton=(label,fn,primary=false)=>button(label,fn,primary,false);
  const select=(label,entries,value,change)=>{const el=node('select',undefined,{'aria-label':label});for(const [v,t]of entries)el.append(node('option',t,{value:v}));el.value=value;el.addEventListener('change',()=>change(el.value));return el;};
  const status=node('div','正在读取设置…',{class:'status',role:'status','aria-live':'polite'});
  function captureFocus(){const el=root.activeElement;return el?{el,key:el.dataset.focus,label:el.getAttribute('aria-label')}:null;}
  function restoreFocus(saved){if(!saved)return;const el=saved.el.isConnected?saved.el:[...root.querySelectorAll('[data-focus],[aria-label]')].find(el=>saved.key?el.dataset.focus===saved.key:saved.label&&el.getAttribute('aria-label')===saved.label);if(el&&!el.disabled)el.focus({preventScroll:true});}
  async function run(fn){if(busy||!alive)return;const focused=captureFocus();busy=true;setDisabled(true);card.setAttribute('aria-busy','true');status.textContent='处理中…';status.classList.remove('error');try{await fn();}catch(error){status.textContent=error.message||'操作失败';status.classList.add('error');}finally{busy=false;if(alive){setDisabled(false);card.removeAttribute('aria-busy');if(!root.activeElement)restoreFocus(focused);retry.hidden=!status.classList.contains('error')||!!lastView;}}}
  function setDisabled(value){for(const el of root.querySelectorAll('button,input,select'))el.disabled=value||el.dataset.disabled==='true';server.disabled=value||!!binding;saveButton.disabled=value||!!binding&&!dirty;savebar.dataset.dirty=String(dirty);}
  const retry=button('重试载入设置',async()=>{if(binding)await loadBinding();else await connect();});retry.hidden=true;
  const server=input('url','订阅服务地址',options.serverURL||'http://127.0.0.1:8787');
  const createKey=input('password','创建码');createKey.autocomplete='off';
  const createKeyField=field('创建码',createKey),management=input('password','管理码');management.autocomplete='off';
  const connection=node('div',undefined,{class:'connection stack'}),serviceDetails=node('details');
  const attach=node('details');
  append(attach,node('summary','恢复已有订阅'),node('p','换浏览器或设备时，粘贴管理码即可找回原来的链接和关注列表。'),row(field('管理码',management),button('绑定订阅',attachBinding)));
  append(serviceDetails,node('summary','高级 · 服务连接'),row(field('订阅服务地址',server),button('连接服务',connect)));
  append(connection,node('h2','开始使用'),node('p','先添加游戏，再用创建码生成订阅。已有订阅可以直接恢复。'),attach,createKeyField,serviceDetails);

  const editor=node('div',undefined,{class:'stack'});editor.hidden=true;
  const name=input('text','日历名称','我的二游日历');name.maxLength=80;
  const mode=select('默认日程显示',Object.entries(modeLabels),'range',()=>{markDirty();renderGames();});
  const gacha=input('checkbox','默认订阅卡池'),event=input('checkbox','默认订阅活动');gacha.checked=event.checked=true;
  for(const el of [gacha,event])el.addEventListener('change',()=>{markDirty();renderGames();});name.addEventListener('input',markDirty);
  const defaults=node('details',undefined,{class:'section defaults'});
  append(defaults,node('summary','日历名称与默认显示'),row(field('日历名称',name),field('默认日程显示',mode)),row(append(node('label',undefined,{class:'check'}),gacha,node('span','卡池')),append(node('label',undefined,{class:'check'}),event,node('span','活动'))),node('p','这些是默认设置，每款游戏还可以单独调整。仅结束时间会在截止时刻显示一条日程，不自动设置提醒。'));

  const output=node('section',undefined,{class:'output'});output.hidden=true;
  const deliveryButtons=new Map(),deliverySwitch=node('div',undefined,{class:'delivery-switch',role:'group','aria-label':'订阅方式'});
  for(const [value,label]of [['combined','合并订阅'],['per-game','按游戏订阅'],['custom','自定义分组']]){
    const control=localButton(label,()=>{if(subscriptionMode===value)return;subscriptionMode=value;if(value!=='combined')splitLinks.open=true;if(value==='custom')groupManager.open=true;markDirty();renderOutput(lastView);});
    control.setAttribute('aria-pressed',String(subscriptionMode===value));deliveryButtons.set(value,control);deliverySwitch.append(control);
  }
  const titleStyle=select('日程标题',[['auto','自动：单游戏日历省略游戏名'],['activity','仅活动名称'],['game','游戏名 · 活动名称']],'auto',()=>{markDirty();renderOutput(lastView);});
  const titleOptions=node('details',undefined,{class:'title-options'}),titleSummary=node('summary','标题：自动');
  append(titleOptions,titleSummary,field('日程标题',titleStyle),node('p','自动模式下，合并与分组日历保留游戏名，单游戏日历只显示活动名。也可统一选择“仅活动名称”。开始与结束标记仍保留。'));
  const deliveryOptions=append(node('div',undefined,{class:'delivery-options'}),deliverySwitch,titleOptions);
  const eventCount=node('p'),feed=input('text','订阅链接');feed.readOnly=true;feed.className='feed';
  const subscribe=node('a','添加到苹果日历',{class:'action primary'});
  const copyFeed=button('复制订阅链接',async()=>{await copy(feed.value);status.textContent='订阅链接已复制，调整设置后仍使用这一条链接';});
  const qrDetails=node('details',undefined,{class:'link-details'}),qr=node('div',undefined,{class:'qr'}),environment=node('p');
  const qrHint=node('p','在电脑上打开此页时，用 iPhone 相机扫描二维码。');
  const combinedActions=row(subscribe,copyFeed),splitFeeds=node('div',undefined,{class:'split-feeds'}),splitHint=node('p','改用拆分日历后，可在苹果日历取消勾选原合并日历，避免重复显示。',{class:'split-hint'}),outputDraft=node('p','有未保存的调整，请先保存设置，再添加日历。',{class:'output-draft'});
  const splitLinks=node('details',undefined,{class:'split-links'}),splitSummary=node('summary','获取各游戏的订阅链接');append(splitLinks,splitSummary,splitFeeds);
  const groupManager=node('details',undefined,{class:'group-manager'}),groupManagerSummary=node('summary','管理分组'),groupList=node('div',undefined,{class:'subscription-groups'}),ungroupedHint=node('p');
  const newGroup=localButton('＋ 新建分组',()=>{
    let number=1;while(subscriptionGroups.some(group=>group.name.trim()==='我的分组 '+number))number++;
    const group={id:document.defaultView.crypto.randomUUID(),name:'我的分组 '+number,gameIds:[]};subscriptionGroups.push(group);markDirty();renderOutput(lastView);
    const detail=[...groupList.children].find(el=>el.dataset.group===group.id);detail.open=true;const input=detail.querySelector('input[type=text]');input.focus();input.select();
  });
  append(groupManager,groupManagerSummary,node('p','把几款游戏放进一个日历。未分组的游戏单独订阅；每款游戏只属于一个组。'),groupList,row(newGroup),ungroupedHint);
  groupManager.hidden=true;
  splitLinks.hidden=splitHint.hidden=outputDraft.hidden=true;
  append(qrDetails,node('summary','扫码订阅与查看链接'),feed,row(qr),qrHint);
  append(output,append(node('div',undefined,{class:'toolbar'}),append(node('div',undefined,{class:'stack'}),node('span','一条链接，持续更新',{class:'output-kicker'}),node('h2','你的日历，准备好了'),eventCount),combinedActions),deliveryOptions,environment,outputDraft,groupManager,qrDetails,splitLinks,splitHint);

  const gamesSection=node('section',undefined,{class:'section games-section'}),count=node('span','',{class:'badge'}),gamesList=node('div',undefined,{class:'games'});
  const chooser=node('div',undefined,{class:'chooser'});chooser.hidden=true;
  const search=input('search','搜索游戏');search.placeholder='搜索游戏名称或区服';
  const catalogList=node('div',undefined,{class:'catalog'});
  search.addEventListener('input',renderCatalog);
  const addButton=localButton('＋ 添加游戏',()=>{chooser.hidden=!chooser.hidden;addButton.setAttribute('aria-expanded',String(!chooser.hidden));if(!chooser.hidden){renderCatalog();search.focus();}},true);addButton.setAttribute('aria-expanded','false');
  const recommendAll=localButton('启用智能推荐',()=>{let changed=0;for(const choice of choices.values())if(choice.selection!=='recommended'){changeActivitySelection(choice,[],'recommended');changed++;}if(changed){markDirty();renderGames();status.textContent=`已为 ${changed} 款游戏启用智能推荐，手动选择保留；保存后生效`;}else status.textContent='已关注的游戏均已使用智能推荐';});
  const closeChooser=localButton('完成',()=>{chooser.hidden=true;addButton.setAttribute('aria-expanded','false');addButton.focus();});closeChooser.className='quiet';
  append(chooser,append(node('div',undefined,{class:'toolbar'}),search,closeChooser),catalogList);
  append(gamesSection,append(node('div',undefined,{class:'toolbar'}),row(node('h2','关注的游戏'),count),row(recommendAll,addButton)),node('p','选择想看的活动，也可以为每款游戏单独调整显示方式。'),chooser,gamesList);
  const saveButton=button('创建订阅',save,true),dirtyLabel=node('strong','设置已同步'),saveHint=node('p','保存后会更新原链接，手机在下次刷新时获取更改。');
  const reload=button('重新读取',async()=>{if(dirty&&!document.defaultView.confirm('尚有未保存的修改，重新读取将放弃这些修改。是否继续？'))return;await loadBinding();});
  reload.className='quiet';
  const savebar=append(node('div',undefined,{class:'savebar'}),append(node('div',undefined,{class:'toolbar'}),append(node('div'),dirtyLabel,saveHint),append(node('div',undefined,{class:'read-actions'}),saveButton)));
  savebar.hidden=true;append(editor,gamesSection,defaults);
  const advanced=node('details',undefined,{class:'advanced'});advanced.hidden=true;
  const detach=button('解除本机绑定',async()=>{if(dirty&&!document.defaultView.confirm('解除绑定会放弃未保存的修改，线上订阅仍保留。是否继续？'))return;await options.saveBinding?.(null);binding=null;lastView=null;revision=0;itemCache.clear();choices.clear();dirty=false;output.hidden=advanced.hidden=true;connection.hidden=false;setDisabled(false);await connect();status.textContent='已解除本机绑定，线上订阅仍保留';});
  const deleteButton=button('删除线上订阅',async()=>{if(!binding)throw Error('请先读取订阅');if(!document.defaultView.confirm('删除后，所有设备上的这条订阅链接都将失效。是否继续？'))return;await api('/api/subscriptions/'+binding.id,{method:'DELETE'});await options.saveBinding?.(null);binding=null;lastView=null;revision=0;itemCache.clear();choices.clear();dirty=false;output.hidden=advanced.hidden=true;connection.hidden=false;await connect();status.textContent='线上订阅已删除';});deleteButton.className='danger';
  const serviceAddress=node('p','',{class:'service-address'});
  append(advanced,node('summary','跨设备管理与高级操作'),node('p','管理码可以修改订阅，请只保留给自己。解除本机绑定不会删除日历。'),serviceAddress,row(button('复制管理码',async()=>{await copy(encodeCode(binding));status.textContent='管理码已复制，可在另一台设备上恢复此订阅';}),reload,detach,deleteButton));
  const manualCopy=input('text','手动复制内容');manualCopy.hidden=true;manualCopy.readOnly=true;manualCopy.className='manual-copy';
  append(card,output,connection,editor,savebar,status,retry,advanced,manualCopy);
  function markDirty(){dirty=true;dirtyLabel.textContent='有更改待保存';saveHint.textContent='保存到同一条订阅，日历下次刷新时更新。';outputDraft.hidden=false;setDisabled(busy);status.textContent='';status.classList.remove('error');}
  async function copy(text){try{await document.defaultView.navigator.clipboard.writeText(text);}catch{manualCopy.hidden=false;manualCopy.value=text;manualCopy.focus();manualCopy.select();throw Error('无法自动复制，内容已选中，请手动复制');}}
  async function request(origin,path,init={}){const response=await fetch(origin+path,{...init,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json',...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}});const body=await response.json();if(!response.ok)throw Error(body.error||`服务返回 HTTP ${response.status}`);return body;}
  function api(path,init={}){const origin=normalizeServiceURL(server.value);if(binding&&origin!==binding.server)throw Error('请先解除绑定再切换服务');return request(origin,path,{...init,headers:{...init.headers,...(binding?{Authorization:'Bearer '+binding.editToken}:{})}});}
  async function loadCatalog(){catalog=(await api('/api/games')).games;renderCatalog();}
  async function connect(){const origin=normalizeServiceURL(server.value);await options.authorize?.(origin);server.value=origin;await loadCatalog();if(binding){await loadBinding();return;}const seeds=await options.seed?.()||[];applyPreferences({name:name.value,mode:'range',kinds:['gacha','event'],games:seeds});editor.hidden=savebar.hidden=false;chooser.hidden=choices.size>0;addButton.setAttribute('aria-expanded',String(!chooser.hidden));saveButton.textContent='创建订阅';reload.hidden=true;dirtyLabel.textContent='选择游戏后创建订阅';status.textContent='游戏列表已载入，可以添加关注';}
  async function attachBinding(){if(dirty&&!document.defaultView.confirm('绑定另一份订阅会放弃当前未保存的修改。是否继续？'))return;const next=parseManagementCode(management.value);await options.authorize?.(next.server);const result=await request(next.server,'/api/subscriptions/'+next.id,{headers:{Authorization:'Bearer '+next.editToken}});binding=next;server.value=next.server;await options.saveBinding?.(binding);await loadCatalog();applyView(result);management.value='';await reloadOpenItems();status.textContent='已恢复原订阅，关注与链接保持不变';}
  async function loadBinding(){if(!binding)throw Error('请先创建订阅，或使用管理码恢复');await options.authorize?.(binding.server);await loadCatalog();const result=await api('/api/subscriptions/'+binding.id);applyView(result);await reloadOpenItems();status.textContent='已自动载入订阅，可以直接调整游戏和活动';}
  const choiceFor=id=>({id,gachaSource:'',eventSource:'',mode:'inherit',kinds:null,selection:'recommended',excludedItems:[],includedItems:[]});
  function applyPreferences(value){name.value=value.name;mode.value=value.mode;subscriptionMode=value.subscriptionMode||'combined';subscriptionGroups=(value.groups||[]).map(group=>({...group,gameIds:[...group.gameIds]}));titleStyle.value=value.titleStyle||'auto';gacha.checked=value.kinds.includes('gacha');event.checked=value.kinds.includes('event');choices.clear();for(const choice of value.games)if(catalog.some(g=>g.id===choice.id))choices.set(choice.id,{...choiceFor(choice.id),...choice,selection:choice.selection||'all'});renderGames();renderCatalog();}
  function renderCatalog(){const scroll=catalogList.scrollTop;catalogList.replaceChildren();const query=search.value.trim().toLowerCase();const matches=catalog.filter(g=>!query||g.name.toLowerCase().includes(query)||g.id.includes(query));for(const game of matches){const added=choices.has(game.id);const add=localButton(undefined,()=>{if(!choices.has(game.id)){choices.set(game.id,choiceFor(game.id));markDirty();renderGames();renderCatalog();renderOutput(lastView);search.focus({preventScroll:true});status.textContent=`已添加${game.name}，保存后生效`;}});append(add,node('span',game.name),node('span',added?'已添加':'＋',{class:'catalog-mark'}));add.dataset.added=String(added);add.dataset.disabled=String(added);add.disabled=busy||added;catalogList.append(add);}if(!matches.length)catalogList.append(node('p','没有找到这款游戏或区服'));catalogList.scrollTop=scroll;}
  function currentKinds(choice){return choice.kinds??[...(gacha.checked?['gacha']:[]),...(event.checked?['event']:[])];}
  const isIncluded=activityIncluded,setIncluded=setActivityIncluded;
  function matchesSaved(choice){const saved=lastView?.preferences.games.find(g=>g.id===choice.id);return saved&&saved.gachaSource===choice.gachaSource&&saved.eventSource===choice.eventSource;}
  function renderGames(){
    const focused=gamesList.contains(root.activeElement)?captureFocus():null;
    const scrolls=new Map([...gamesList.querySelectorAll('.game')].map(el=>[el.dataset.game,el.querySelector('.items')?.scrollTop||0]));
    for(const el of gamesList.querySelectorAll('.activity-group'))groupOpen.set(el.dataset.group,el.open);
    // Native toggle events are queued. Read the DOM too, so a quick selection
    // immediately after opening a section cannot collapse it during a redraw.
    for(const block of gamesList.querySelectorAll('.game'))if(choices.has(block.dataset.game))for(const [selector,opened]of [['.activity-details',openGames],['.game-settings',openSettings],['.source-settings',openSources]]){if(block.querySelector(selector)?.open)opened.add(block.dataset.game);else opened.delete(block.dataset.game);}
    gamesList.replaceChildren();count.textContent=`${choices.size} 款`;
    for(const choice of choices.values()){
      const game=catalog.find(g=>g.id===choice.id);if(!game)continue;
      const block=node('article',undefined,{class:'game','data-game':game.id}),source=lastView?.sources.find(s=>s.id===game.id);
      const kinds=currentKinds(choice),effectiveMode=choice.mode==='inherit'?mode.value:choice.mode;
      const kindLabel=kinds.length===2?'卡池与活动':kinds[0]==='gacha'?'仅卡池':kinds[0]==='event'?'仅活动':'已暂停';
      const modeLabel={range:'完整时段',end:'仅结束时间',milestones:'开始与结束'}[effectiveMode];
      const healthLabel=!source?'保存后更新':!source.checkedAt?'等待更新':source.health==='已更新'?'已更新':source.health.startsWith('抓取失败')?'更新遇到问题':'部分信息待补全';
      const health=node('span',healthLabel,{class:'health','data-tone':!source?.checkedAt?'pending':source.health==='已更新'?'ok':'partial'});
      append(block,append(node('div',undefined,{class:'toolbar game-head'}),append(node('div',undefined,{class:'game-heading'}),node('h3',game.name),node('p',kindLabel+(kinds.length?' · '+modeLabel:''),{class:'game-summary'})),health));

      const detail=node('details',undefined,{class:'activity-details'});detail.open=openGames.has(game.id);
      append(detail,node('summary','选择具体活动与卡池',{'data-focus':'activities:'+game.id}));
      const body=node('div',undefined,{class:'activity-body'});detail.append(body);
      detail.addEventListener('toggle',()=>{if(!alive||!detail.isConnected)return;if(detail.open){openGames.add(game.id);if(!itemCache.has(game.id)&&matchesSaved(choice))void run(async()=>{await loadItems(game.id);});}else openGames.delete(game.id);});
      block.append(detail);renderItems(body,game,choice);

      const settings=node('details',undefined,{class:'game-settings'});settings.open=openSettings.has(game.id);
      append(settings,node('summary','日程设置',{'data-focus':'settings:'+game.id}));
      settings.addEventListener('toggle',()=>{if(settings.isConnected){if(settings.open)openSettings.add(game.id);else openSettings.delete(game.id);}});
      const gameMode=select(game.name+' 日程显示',[['inherit','跟随默认 · '+modeLabels[mode.value]],...Object.entries(modeLabels)],choice.mode,v=>{choice.mode=v;markDirty();renderGames();});
      const content=select(game.name+' 订阅内容',[['inherit','跟随默认内容'],['both','卡池与活动'],['gacha','仅卡池'],['event','仅活动'],['none','暂停该游戏日程']],choice.kinds===null?'inherit':choice.kinds.length===2?'both':choice.kinds[0]||'none',v=>{choice.kinds=v==='inherit'?null:v==='both'?['gacha','event']:v==='none'?[]:[v];markDirty();renderGames();});
      settings.append(row(field('日程显示',gameMode),field('订阅内容',content)));

      const sources=node('details',undefined,{class:'source-settings'});sources.open=openSources.has(game.id);
      append(sources,node('summary','高级 · 数据来源与诊断',{'data-focus':'sources:'+game.id}));
      sources.addEventListener('toggle',()=>{if(sources.isConnected){if(sources.open)openSources.add(game.id);else openSources.delete(game.id);}});
      append(sources,node('p',source?.health||'保存后获取日程'),node('p',source?.checkedAt?'最近检查：'+new Date(source.checkedAt).toLocaleString():'尚未完成首次更新'));
      const sourceRow=row();
      for(const [key,label,standard,alternates]of [['gachaSource','卡池来源',game.source,game.altSources],['eventSource','活动来源',game.eventSource,game.eventAltSources]])sourceRow.append(field(label,select(game.name+' '+label,[['',standard||'未配置'],...alternates.map(a=>[a.value,a.label])],choice[key],v=>{choice[key]=v;choice.selection='recommended';choice.excludedItems=[];choice.includedItems=[];itemCache.delete(game.id);markDirty();renderGames();status.textContent='来源已更改，保存后读取新来源；原活动选择已清空，新活动使用智能推荐';})));
      append(sources,sourceRow,node('p','来源切换后会重新获取日程，原来源的活动勾选会清空。'));
      const remove=localButton('移除这款游戏',()=>{choices.delete(game.id);for(const group of subscriptionGroups)group.gameIds=group.gameIds.filter(id=>id!==game.id);openGames.delete(game.id);openSettings.delete(game.id);openSources.delete(game.id);markDirty();renderGames();renderCatalog();renderOutput(lastView);addButton.focus({preventScroll:true});});remove.setAttribute('aria-label','移除 '+game.name);remove.className='quiet';
      append(settings,sources,append(node('div',undefined,{class:'game-remove'}),remove));
      append(block,settings);gamesList.append(block);
      const list=block.querySelector('.items');if(list)list.scrollTop=scrolls.get(game.id)||0;
    }
    if(!choices.size)gamesList.append(node('div','还没有关注的游戏。添加几款，让日历从这里开始。',{class:'empty'}));
    setDisabled(busy);restoreFocus(focused);
  }
  async function loadItems(id,refreshSummary=true){
    const [data,summary]=await Promise.all([api('/api/subscriptions/'+binding.id+'/items?game='+encodeURIComponent(id)),refreshSummary?api('/api/subscriptions/'+binding.id):null]);
    if(summary){
      if(summary.revision!==revision)throw Error('另一端已修改设置，请重新读取后再调整活动');
      // Source refreshes update availability and counts, never the local draft
      // or its revision. Reapplying preferences here would discard unsaved choices.
      lastView={...lastView,sources:summary.sources,events:summary.events,gameFeeds:summary.gameFeeds,groupFeeds:summary.groupFeeds};renderOutput(lastView);
    }
    const choice=choices.get(id);if(choice&&matchesSaved(choice)&&data.profileKey===lastView.preferences.games.find(g=>g.id===id).profileKey){itemCache.set(id,data);renderGames();}
    status.textContent=!data.checkedAt?'正在等待后台首次更新，完成后会自动加入原订阅':dirty?'活动列表已刷新，未保存的选择保持不变':'活动列表已刷新';
  }
  async function reloadOpenItems(){for(const id of openGames)if(choices.has(id)&&matchesSaved(choices.get(id)))await loadItems(id,false);}
  function renderItems(body,game,choice){
    const data=itemCache.get(game.id),saved=matchesSaved(choice);
    if(!saved){body.append(node('p','先保存这款游戏及来源设置，再选择具体活动。首次获取由服务定时完成。',{class:'warning'}));return;}
    if(!data){body.append(node('p','正在准备活动列表。'),button('重试读取活动',async()=>{await loadItems(game.id);}));return;}
    const selection=select(game.name+' 新活动处理',[['recommended','智能推荐重要活动'],['all','自动加入全部新活动'],['selected','只保留手动勾选的活动']],choice.selection,v=>{changeActivitySelection(choice,data.items,v);markDirty();renderGames();});
    append(body,row(field('自动选择',selection),button('刷新活动列表',async()=>{await loadItems(game.id);})),node('p',choice.selection==='recommended'?'优先加入版本剧情、角色故事和玩法挑战；签到、资源加成与类型不明的条目留给你选择。卡池沿用内容开关，手动选择始终保留。':choice.selection==='all'?'新活动会全部加入；你取消的条目会保持取消。可切换“智能推荐重要活动”，保留手动选择并筛选主要内容。':'只订阅你明确勾选的条目，之后的新活动需要在这里手动加入。'));
    if(!data.items.length){body.append(node('p',data.checkedAt?'暂时没有可选日程，请查看游戏下方的来源状态。':'新添加的游戏将在下一轮后台更新后显示。刷新列表可查看进度，不会立即抓取公告。',{class:'empty'}));return;}
    const filter=activityFilters.get(game.id)||{query:'',time:'current',sort:'importance'};activityFilters.set(game.id,filter);
    const find=input('search',game.name+' 搜索活动',filter.query);find.placeholder='搜索活动或卡池';
    const when=select(game.name+' 活动时间范围',[['current','进行中与即将开始'],['all','全部（含近 30 天已结束）']],filter.time,v=>{filter.time=v;draw();});
    const order=select(game.name+' 活动排序',[['importance','重要活动优先'],['end','按结束时间']],filter.sort||'importance',v=>{filter.sort=v;draw();});
    const selectionCount=node('p','',{class:'list-count'}),list=node('div',undefined,{class:'items'});
    const visible=()=>data.items.filter(item=>(filter.time==='all'||item.endTs>=Date.now())&&(!filter.query||(item.title+' '+(item.group?.title||'')+' '+(item.recommendation?.label||'')).toLowerCase().includes(filter.query.toLowerCase()))).sort((a,b)=>compareCalendarItems(a,b,filter.sort));
    const batch=included=>{for(const item of visible())if(currentKinds(choice).includes(item.side))setIncluded(choice,item,included);markDirty();draw();};
    const listActions=row(localButton('全选当前列表',()=>batch(true)),localButton('取消当前列表',()=>batch(false)));listActions.classList.add('list-actions');
    const filters=row(field('查找日程',find),field('时间范围',when),field('排序',order));filters.classList.add('activity-filters');
    append(body,filters,listActions,selectionCount,list,node('p','推荐会随公告补充而更新；你手动勾选或取消的条目不受影响。时间按当前设备时区显示，已结束日程保留 30 天。'));
    find.addEventListener('input',()=>{filter.query=find.value.trim();draw();});
    const date=ts=>new Date(ts).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
    const groupSummaries=[];
    function updateCount(){const chosen=data.items.filter(i=>currentKinds(choice).includes(i.side)&&isIncluded(choice,i)).length;selectionCount.textContent=`已选择 ${chosen} / ${data.items.length} 条 · 当前列表 ${visible().length} 条`;for(const {summary,group}of groupSummaries){const selected=group.items.filter(i=>currentKinds(choice).includes(i.side)&&isIncluded(choice,i)).length;summary.textContent=`${group.kind==='version'?'版本 · ':group.kind==='announcement'?'公告 · ':''}${group.title} · ${selected} / ${group.items.length} 条`;}}
    function draw(){const scroll=list.scrollTop,focused=list.contains(root.activeElement)?captureFocus():null;for(const el of list.querySelectorAll('.activity-group'))groupOpen.set(el.dataset.group,el.open);list.replaceChildren();groupSummaries.length=0;const kinds=currentKinds(choice),items=visible();
      for(const group of groupCalendarItems(items,{sort:filter.sort})){
        const details=node('details',undefined,{class:'activity-group'}),summary=node('summary'),stateKey=game.id+'|'+group.key;
        details.dataset.group=stateKey;
        summary.dataset.focus='group:'+stateKey;
        details.open=groupOpen.get(stateKey)!==false;details.addEventListener('toggle',()=>{if(details.isConnected)groupOpen.set(stateKey,details.open);});
        groupSummaries.push({summary,group});details.append(summary);
        const selectGroup=included=>{for(const item of group.items)if(kinds.includes(item.side))setIncluded(choice,item,included);markDirty();draw();};
        const selectAll=localButton('全选本组',()=>selectGroup(true)),selectNone=localButton('取消本组',()=>selectGroup(false));selectAll.setAttribute('aria-label',game.name+' 全选 '+group.title);selectNone.setAttribute('aria-label',game.name+' 取消 '+group.title);
        details.append(append(node('div',undefined,{class:'group-actions'}),selectAll,selectNone));const children=node('div',undefined,{class:'group-children'});details.append(children);list.append(details);
      for(const item of group.items){const enabled=kinds.includes(item.side),check=input('checkbox',game.name+' 订阅 '+item.title);check.checked=enabled&&isIncluded(choice,item);check.dataset.disabled=String(!enabled);check.disabled=busy||!enabled;
        const decision=node('span',undefined,{class:'item-meta'});
        const updateDecision=()=>{const manual=choice.includedItems.includes(item.uid)||choice.excludedItems.includes(item.uid);decision.textContent=manual?(isIncluded(choice,item)?'已手动选择':'已手动取消'):choice.selection==='recommended'&&item.recommendation?.recommended?'自动推荐':'';};
        check.addEventListener('change',()=>{setIncluded(choice,item,check.checked);markDirty();updateCount();updateDecision();});updateDecision();
        const effectiveMode=choice.mode==='inherit'?mode.value:choice.mode;
        const times=effectiveMode==='end'?'结束于 '+date(item.endTs):Number.isFinite(item.startTs)?date(item.startTs)+' — '+date(item.endTs):'开始时刻待定 · 结束于 '+date(item.endTs);
        const meta=[item.side==='gacha'?'卡池':'活动',times,item.endTs<Date.now()?'已结束':!Number.isFinite(item.startTs)?'仅提供结束提醒':item.startTs>Date.now()?'未开始':'进行中',!enabled?'该类型已关闭':'',item.stale?'沿用上次数据':''].filter(Boolean).join(' · ');
        const badge=node('span',item.recommendation?.label||'待选择',{class:'badge'+(item.recommendation?.recommended&&item.side==='event'?' recommended':'')});badge.title=item.recommendation?.reason||'';
        children.append(append(node('label',undefined,{class:'item'+(!enabled?' off':'')}),check,append(node('span',undefined,{class:'item-body'}),append(node('span',undefined,{class:'item-heading'}),node('span',item.title,{class:'item-title'}),badge),node('span',meta,{class:'item-meta'}),decision)));
      }}updateCount();if(!items.length)list.append(node('div','当前范围没有日程。可以切换“全部”查看近期已结束的活动。',{class:'empty'}));list.scrollTop=scroll;restoreFocus(focused);
    }draw();
  }
  function applyView(result){lastView=result;revision=result.revision;for(const [id,data]of itemCache)if(!result.preferences.games.some(game=>game.id===id&&game.profileKey===data.profileKey))itemCache.delete(id);dirty=false;applyPreferences(result.preferences);editor.hidden=savebar.hidden=false;output.hidden=advanced.hidden=false;connection.hidden=true;saveButton.textContent='保存设置';reload.hidden=false;dirtyLabel.textContent='所有设置已保存';saveHint.textContent='订阅链接保持不变，放心调整。';serviceAddress.textContent='当前服务：'+server.value;renderOutput(result);}
  function fillQR(container,href){const code=subscriptionQR(0,'M');code.addData(href);code.make();container.innerHTML=code.createSvgTag({cellSize:4,margin:4,scalable:true});}
  function groupingChanged(result){
    const snapshot=(groups,ids)=>JSON.stringify({groups:groups.map(group=>({id:group.id,name:group.name.trim(),gameIds:[...group.gameIds].sort()})),games:[...ids].sort()});
    return snapshot(subscriptionGroups,choices.keys())!==snapshot(result.preferences.groups||[],result.preferences.games.map(game=>game.id));
  }
  function renderGrouping(){
    const focused=groupList.contains(root.activeElement)?captureFocus():null,opened=new Set([...groupList.querySelectorAll('.subscription-group[open]')].map(el=>el.dataset.group));
    groupList.replaceChildren();
    groupManagerSummary.textContent=`管理分组 · ${subscriptionGroups.length} 组`;
    const gameName=id=>catalog.find(game=>game.id===id)?.name||id;
    for(const group of subscriptionGroups){
      const detail=node('details',undefined,{class:'subscription-group','data-group':group.id});detail.open=opened.has(group.id);
      const heading=node('strong',group.name.trim()||'未命名分组'),members=node('span',group.gameIds.length?group.gameIds.map(gameName).join('、'):'空分组 · 可以稍后加入游戏',{class:'group-members'});
      append(detail,append(node('summary',undefined,{'data-focus':'group-editor:'+group.id}),append(node('span',undefined,{class:'group-heading'}),heading,members)));
      const groupName=input('text','分组名称',group.name);groupName.maxLength=80;groupName.dataset.focus='group-name:'+group.id;
      groupName.addEventListener('input',()=>{group.name=groupName.value;heading.textContent=group.name.trim()||'未命名分组';markDirty();renderSplitFeeds(lastView,isLocalSubscription(lastView));});
      const picker=node('div',undefined,{class:'group-picker'});
      for(const choice of choices.values()){
        const current=subscriptionGroups.find(value=>value.gameIds.includes(choice.id)),check=input('checkbox','将 '+gameName(choice.id)+' 加入此分组');check.checked=current?.id===group.id;check.dataset.focus='group-member:'+group.id+':'+choice.id;
        check.addEventListener('change',()=>{const include=check.checked;for(const value of subscriptionGroups)value.gameIds=value.gameIds.filter(id=>id!==choice.id);if(include)group.gameIds.push(choice.id);markDirty();renderOutput(lastView);});
        const label=append(node('label',undefined,{class:'group-choice'}),check,append(node('span'),node('span',gameName(choice.id)),node('small',current&&current!==group?'从「'+current.name+'」移入':check.checked?'已加入':'单独订阅')));picker.append(label);
      }
      const clear=localButton('移出全部游戏',()=>{group.gameIds=[];markDirty();renderOutput(lastView);});clear.className='quiet';clear.dataset.disabled=String(!group.gameIds.length);clear.dataset.focus='group-clear:'+group.id;
      const remove=localButton('删除分组',()=>{subscriptionGroups=subscriptionGroups.filter(value=>value.id!==group.id);markDirty();renderOutput(lastView);newGroup.focus({preventScroll:true});});remove.className='quiet';remove.setAttribute('aria-label','删除分组 '+group.name);
      append(detail,field('分组名称',groupName),node('p','选择该日历包含的游戏'),picker,row(clear,remove),node('p','改名和增减成员后，链接保持不变。清空成员会保留空组；删除分组后，旧日历清空。'));groupList.append(detail);
    }
    if(!subscriptionGroups.length)groupList.append(node('p','还没有分组。新建一个，把想一起看的游戏放进来。',{class:'empty'}));
    const assigned=new Set(subscriptionGroups.flatMap(group=>group.gameIds)),solo=[...choices.keys()].filter(id=>!assigned.has(id));
    ungroupedHint.textContent=solo.length?'单独订阅：'+solo.map(gameName).join('、'):'全部游戏都已归入分组。';
    newGroup.dataset.disabled=String(subscriptionGroups.length>=63);setDisabled(busy);restoreFocus(focused);
  }
  function outputFeeds(result){
    if(subscriptionMode!=='custom')return result.gameFeeds||[];
    const assigned=new Set((result.preferences.groups||[]).flatMap(group=>group.gameIds));
    return [...(result.groupFeeds||[]),...(result.gameFeeds||[]).filter(game=>!assigned.has(game.gameId))];
  }
  function renderSplitFeeds(result,local){
    const focused=splitFeeds.contains(root.activeElement)?captureFocus():null;
    const opened=new Set([...splitFeeds.querySelectorAll('details[open]')].map(el=>el.dataset.feed));
    splitFeeds.replaceChildren();
    if(subscriptionMode==='custom'&&groupingChanged(result)){splitFeeds.append(node('p','分组有更改，保存后即可获取最新链接。已有分组的链接保持不变。'));return;}
    const items=outputFeeds(result);
    for(const item of items){
      const key=(item.groupId?'group:':'game:')+(item.groupId||item.gameId),label=(item.groupId?'分组 ':'')+item.name;
      const block=node('section',undefined,{class:'game-feed'+(item.groupId?' group-feed':''),...(item.groupId?{'data-group':item.groupId}:{'data-game':item.gameId})});
      const add=node('a','添加日历',{class:'action primary','aria-label':'订阅 '+label});
      add.hidden=local||!item.ready;if(!add.hidden)add.href=item.feedURL.replace(/^https?:/,'webcal:');
      const copyButton=button('复制链接',async()=>{await copy(item.feedURL);status.textContent=item.name+'的订阅链接已复制';});copyButton.setAttribute('aria-label','复制 '+label+' 的订阅链接');
      const text=input('text',label+' 订阅链接',item.feedURL);text.readOnly=true;text.className='feed';
      const details=node('details',undefined,{class:'link-details','data-feed':key});details.open=opened.has(key);
      const code=node('div',undefined,{class:'qr'});code.hidden=local||!item.ready;
      append(details,node('summary',local?'查看本机测试链接':'二维码与链接',{'data-focus':'feed:'+key}),text,code);
      const makeCode=()=>{if(details.open&&!code.hidden&&!code.firstChild)fillQR(code,add.href);};details.addEventListener('toggle',makeCode);makeCode();
      const description=item.groupId?(item.gameIds.length?`${item.gameIds.length} 款游戏 · `:'空分组 · '):(subscriptionMode==='custom'?'单独订阅 · ':'');
      append(block,append(node('div',undefined,{class:'toolbar'}),append(node('div',undefined,{class:'stack'}),node('h3',item.name),node('p',description+(item.ready?`${item.events} 条日程`:'等待首次更新'))),row(add,copyButton)),details);
      splitFeeds.append(block);
    }
    if(!items.length)splitFeeds.append(node('p','暂时未取得订阅链接，请重新读取设置。'));
    setDisabled(busy);restoreFocus(focused);
  }
  function renderOutput(result){if(!result)return;feed.value=result.feedURL;eventCount.textContent=`已关注 ${result.preferences.games.length} 款游戏 · 当前日程 ${result.events} 条`;
    const custom=subscriptionMode==='custom',split=subscriptionMode!=='combined';
    for(const [value,control]of deliveryButtons)control.setAttribute('aria-pressed',String(subscriptionMode===value));
    titleSummary.textContent='标题：'+({auto:'自动',activity:'仅活动名称',game:'含游戏名'}[titleStyle.value]);
    combinedActions.hidden=qrDetails.hidden=split;splitLinks.hidden=splitHint.hidden=!split;groupManager.hidden=!custom;outputDraft.hidden=!dirty;splitSummary.textContent=custom?'获取分组与单独订阅链接':`获取各游戏的订阅链接 · ${result.gameFeeds?.length||0} 款`;
    splitHint.textContent=custom?'添加分组日历后，可取消勾选包含同款游戏的旧日历，避免重复显示。改动组内游戏只需保存，无需重新订阅。':'改用拆分日历后，可在苹果日历取消勾选原合并日历，避免重复显示。';
    output.querySelector('.output-kicker').textContent=custom?'自由分组，链接不变':split?'每款游戏，一个日历':'一条链接，持续更新';
    const local=isLocalSubscription(result),pending=result.sources.every(s=>!s.checkedAt);qr.replaceChildren();qr.hidden=subscribe.hidden=qrHint.hidden=local||pending;qr.parentElement.hidden=local||pending;qrDetails.querySelector('summary').textContent=local?'查看本机测试链接':'扫码订阅与查看链接';output.querySelector('h2').textContent=local?'本机预览日历':pending?'正在准备你的日历':'你的日历，准备好了';
    subscribe.removeAttribute('href');if(!local&&!pending){subscribe.href=result.feedURL.replace(/^https?:/,'webcal:');fillQR(qr,subscribe.href);}
    environment.textContent=local?(result.demo?'当前是明确标记的测试数据，本机链接不能在 iPhone 订阅。':'本机验证链接不能在 iPhone 订阅。'):pending?'首次日程正在等待获取，完成后即可扫码订阅。':custom?'每组一条固定链接，未分组的游戏单独订阅。调整分组后保存，日历下次刷新时同步。':split?'每款游戏分别添加一次。日历名就是游戏名，之后的调整会同步到对应日历。':'只需订阅一次。之后的调整，会在日历下次刷新时同步。';environment.className=local||pending?'warning':'output-note';
    if(custom)renderGrouping();
    if(split)renderSplitFeeds(result,local);
  }
  async function save(){const value={name:name.value.trim(),mode:mode.value,kinds:[...(gacha.checked?['gacha']:[]),...(event.checked?['event']:[])],games:[...choices.values()],subscriptionMode,titleStyle:titleStyle.value,groups:subscriptionGroups};if(!value.games.length||!value.kinds.length)throw Error('请至少选择一款游戏和一种默认日程内容');
    const result=binding?await api('/api/subscriptions/'+binding.id,{method:'PUT',body:JSON.stringify({revision,preferences:value})}):await api('/api/subscriptions',{method:'POST',headers:{'X-Create-Key':createKey.value},body:JSON.stringify(value)});
    if(!binding){binding={v:1,server:normalizeServiceURL(server.value),id:result.id,editToken:result.editToken};await options.saveBinding?.(binding);}createKey.value='';applyView(result);await reloadOpenItems();const pending=result.sources.filter(s=>!s.checkedAt).length;status.textContent=`已保存，当前日程 ${result.events} 条。${isLocalSubscription(result)?'当前为本机验证。':pending?`${pending} 款游戏等待首次更新，完成后会自动加入原订阅。`:'订阅链接不变，苹果日历刷新后更新。'}`;
  }
  const beforeUnload=e=>{if(dirty){e.preventDefault();e.returnValue='';}};document.defaultView.addEventListener('beforeunload',beforeUnload);
  void run(async()=>{const value=await options.loadBinding?.();if(!alive)return;if(value){binding=parseManagementCode(encodeCode(value));server.value=binding.server;await loadBinding();}else if(options.autoConnect){await connect();}else{status.textContent='连接服务或恢复已有订阅，即可添加游戏';serviceDetails.open=true;}});
  return ()=>{alive=false;document.defaultView.removeEventListener('beforeunload',beforeUnload);root.replaceChildren();};
}
