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
const GCS_STYLE=`
:host{display:block;color:inherit;font:inherit;color-scheme:light dark}
*{box-sizing:border-box} .card{border:1px solid #8884;border-radius:14px;padding:20px;background:var(--dsw-alias-background-l1,transparent)}
h2{font-size:17px;margin:0 0 8px} p{font-size:13px;line-height:1.65;margin:8px 0;color:inherit;opacity:.78}
label{font-size:13px}input,select,button{font:inherit;font-size:13px;border:1px solid #8886;border-radius:7px;padding:8px;background:transparent;color:inherit;max-width:100%}
input[type=checkbox]{width:16px;height:16px;accent-color:#5676d9} button{cursor:pointer;white-space:nowrap}button:hover{background:#8882}button:disabled{opacity:.5;cursor:default}
.primary{background:#345fc2;color:white;border-color:#345fc2}.primary:hover{background:#294eaa}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:12px 0}.field{display:grid;gap:6px;flex:1;min-width:190px}.field input{width:100%}
.status{min-height:22px;line-height:1.6;font-size:13px;margin-top:12px;overflow-wrap:anywhere}.error{color:#c54742}
.games{max-height:240px;overflow:auto;border:1px solid #8884;border-radius:8px;padding:4px 12px}.game{border-bottom:1px solid #8883;padding:8px 0}.game:last-child{border:0}.game>label{display:flex;gap:9px;align-items:center}
.sources{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 0 25px}.sources label{display:grid;gap:4px;flex:1;min-width:130px}.sources select{width:100%}.tools{display:flex;gap:8px;flex-wrap:wrap}
.output{border-top:1px solid #8884;margin-top:16px;padding-top:16px}.feed{width:100%;font-family:monospace;font-size:12px}.qr{display:inline-block;padding:12px;background:white;border-radius:10px}.qr svg{display:block;width:180px;height:180px}
.health{padding-left:20px;font-size:12px;line-height:1.8}.badge{display:inline-block;font-size:11px;padding:2px 7px;border-radius:12px;background:#e4a52825;color:inherit;margin-left:8px}
.warning{padding:12px;border:1px solid #b8792255;border-radius:8px;background:#e4a52818;opacity:1}
details{margin-top:12px}summary{cursor:pointer;font-size:13px}.danger{color:#c54742}.small{font-size:12px}a{color:#5676d9} [hidden]{display:none!important}
`;

export function mountSubscriptionSettings(host,options={}) {
  const root=host.shadowRoot || host.attachShadow({mode:'open'});
  const document=host.ownerDocument;
  root.innerHTML='<style>'+GCS_STYLE+'</style><section class="card"></section>';
  const card=root.querySelector('.card'); let alive=true,busy=false,catalog=[],binding=null,revision=0,preferences=null,lastView=null;
  const choices=new Map();
  const node=(tag,text,attributes={})=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;for(const [k,v] of Object.entries(attributes))el.setAttribute(k,v);return el;};
  const append=(parent,...children)=>{parent.append(...children);return parent;};
  const row=(...children)=>append(node('div',undefined,{class:'row'}),...children);
  const input=(type,label,value='')=>{const el=node('input',undefined,{type,'aria-label':label});el.value=value;return el;};
  const field=(label,element)=>append(node('label',undefined,{class:'field'}),node('span',label),element);
  const button=(label,fn,primary=false)=>{const el=node('button',label,{type:'button',...(primary?{class:'primary'}:{})});el.addEventListener('click',()=>void run(fn));return el;};
  const status=node('div','',{class:'status',role:'status','aria-live':'polite'});
  async function run(fn) {
    if(busy || !alive)return;
    busy=true;setDisabled(true);status.textContent='处理中';status.classList.remove('error');
    try{await fn();}catch(error){status.textContent=error.message || '操作失败';status.classList.add('error');}
    finally{busy=false;if(alive)setDisabled(false);}
  }
  function setDisabled(value){for(const el of root.querySelectorAll('button,input,select')) el.disabled=value;server.disabled=value || !!binding;}
  const server=input('url','订阅服务地址',options.serverURL || 'http://127.0.0.1:8787');
  const createKey=input('password','创建码');createKey.autocomplete='off';
  const createKeyField=field('创建码',createKey);
  const connection=node('details');connection.open=true;
  const name=input('text','日历名称','我的二游日历');name.maxLength=80;
  const mode=node('select',undefined,{'aria-label':'日程显示'});append(mode,node('option','完整活动档期',{value:'range'}),node('option','开始和结束节点',{value:'milestones'}));
  const gacha=input('checkbox','卡池'),event=input('checkbox','活动');gacha.checked=true;event.checked=true;
  const search=input('search','搜索订阅游戏');search.placeholder='搜索游戏或区服';
  const count=node('span','尚未载入游戏',{class:'small'}),list=node('div',undefined,{class:'games'});
  const editor=node('div');editor.hidden=true;
  const output=node('div',undefined,{class:'output'});output.hidden=true;
  const feed=input('text','订阅链接');feed.readOnly=true;feed.className='feed';
  const qr=node('div',undefined,{class:'qr'}),health=node('ul',undefined,{class:'health'}),environment=node('p');
  const outputHeading=node('h3','订阅链接');
  const copyFeed=button('复制链接',async()=>{await copy(feed.value);status.textContent=isLocalSubscription(lastView)?'本机测试链接已复制，不能用于 iPhone 订阅':'订阅链接已复制';});
  const subscribeHint=node('p','用 iPhone 扫码后在苹果日历确认订阅，也可复制链接手动添加');
  const refreshHint=node('p','保存设置后，苹果日历将在下次刷新时更新');
  const manualCopy=input('text','手动复制内容');manualCopy.hidden=true;manualCopy.readOnly=true;
  const management=input('password','管理码');management.autocomplete='off';
  const createOrSave=button('创建订阅',save,true);
  const detach=button('解除本机绑定',async()=>{binding=null;revision=0;lastView=null;await options.saveBinding?.(null);output.hidden=true;createKeyField.hidden=false;connection.open=true;createOrSave.textContent='创建订阅';status.textContent='已解除本机绑定，线上订阅仍保留';});
  const deleteButton=button('删除线上订阅',async()=>{
    if(!binding)throw new Error('请先读取订阅');
    if(!document.defaultView.confirm('删除后，这条订阅链接将停止提供日历，是否继续？')){status.textContent='已取消';return;}
    await api('/api/subscriptions/'+binding.id,{method:'DELETE'});await options.saveBinding?.(null);binding=null;revision=0;output.hidden=true;createKeyField.hidden=false;connection.open=true;createOrSave.textContent='创建订阅';status.textContent='线上订阅已删除，可在苹果日历中取消订阅';
  });deleteButton.className='danger';
  append(connection,node('summary','服务连接'),row(field('订阅服务地址',server),createKeyField),row(button('连接服务',connect)));
  append(card,node('h2','日历订阅'),node('p','关注列表独立于桌面展示，订阅一次后持续更新'),connection,row(button('读取订阅',loadBinding)));
  const attach=node('details'),attachText=node('summary','在另一端绑定已有订阅');
  append(attach,attachText,row(field('管理码',management),button('绑定订阅',async()=>{
    const next=parseManagementCode(management.value); await options.authorize?.(next.server);
    // Verify before replacing an existing local binding.
    const result=await request(next.server,'/api/subscriptions/'+next.id,{headers:{Authorization:'Bearer '+next.editToken}});
    binding=next;server.value=next.server;await options.saveBinding?.(binding);await loadCatalog();applyView(result);management.value='';status.textContent='已绑定同一份订阅';
  })),node('p','管理码可以修改关注设置，请保留给自己使用',{class:'small'}));
  append(card,attach,editor,output,status);
  append(editor,row(field('日历名称',name),field('日程显示',mode)),row(append(node('label'),gacha,node('span',' 卡池')),append(node('label'),event,node('span',' 活动'))),row(field('关注游戏',search),count),list,row(createOrSave));
  append(output,outputHeading,environment,feed,row(copyFeed),qr,subscribeHint,refreshHint,health,row(button('复制管理码',async()=>{if(!binding)throw new Error('请先读取订阅');await copy(btoa(JSON.stringify(binding)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''));status.textContent='管理码已复制';}),detach,deleteButton));
  search.addEventListener('input',renderGames);
  output.append(manualCopy);
  async function copy(text){try{await document.defaultView.navigator.clipboard.writeText(text);}catch{manualCopy.hidden=false;manualCopy.value=text;manualCopy.focus();manualCopy.select();throw new Error('无法自动复制，内容已选中，请手动复制');}}
  async function request(origin,path,init={}) {
    const response=await fetch(origin+path,{...init,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json',...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}});
    const body=await response.json();if(!response.ok)throw new Error(body.error || `服务返回 HTTP ${response.status}`);return body;
  }
  function api(path,init={}){const origin=normalizeServiceURL(server.value);if(binding && origin!==binding.server)throw new Error('请先解除绑定再切换服务');return request(origin,path,{...init,headers:{...init.headers,...(binding?{Authorization:'Bearer '+binding.editToken}:{})}});}
  function environmentText(result){return [result.demo?'当前使用演示数据':'',isLocalSubscription(result)?'当前仅供这台电脑验证，尚不能在 iPhone 订阅；部署手机可访问的 HTTPS 服务后才会显示二维码':'请保持订阅服务持续运行，并确认手机能访问该地址'].filter(Boolean).join(' · ');}
  async function loadCatalog(){const result=await api('/api/games');catalog=result.games;environment.textContent=environmentText(result);return result;}
  async function connect(){const origin=normalizeServiceURL(server.value);await options.authorize?.(origin);server.value=origin;await loadCatalog();
    if(binding){await loadBinding();return;}
    const seeds=await options.seed?.() || [];
    preferences={name:name.value,mode:'range',kinds:['gacha','event'],games:seeds};applyPreferences(preferences);editor.hidden=false;status.textContent='已连接，请确认关注列表后创建订阅';
  }
  async function loadBinding(){if(!binding)throw new Error('尚未绑定订阅，请先创建或输入管理码');await options.authorize?.(binding.server);await loadCatalog();const result=await api('/api/subscriptions/'+binding.id);applyView(result);status.textContent='已读取线上设置';}
  function applyPreferences(value){preferences=value;name.value=value.name;mode.value=value.mode;gacha.checked=value.kinds.includes('gacha');event.checked=value.kinds.includes('event');choices.clear();for(const choice of value.games){const game=catalog.find(g=>g.id===choice.id);if(!game)continue;choices.set(choice.id,{id:choice.id,gachaSource:game.altSources.some(a=>a.value===choice.gachaSource)?choice.gachaSource:'',eventSource:game.eventAltSources.some(a=>a.value===choice.eventSource)?choice.eventSource:''});}renderGames();}
  function renderGames(){list.replaceChildren();count.textContent=`已选 ${choices.size} 款`;const query=search.value.trim().toLowerCase();
    for(const game of catalog.filter(g=>!query || g.name.toLowerCase().includes(query) || g.id.includes(query)).sort((a,b)=>Number(choices.has(b.id))-Number(choices.has(a.id)))) {
      const line=node('div',undefined,{class:'game'}),check=input('checkbox','关注 '+game.name);check.checked=choices.has(game.id);
      check.addEventListener('change',()=>{if(check.checked)choices.set(game.id,{id:game.id,gachaSource:'',eventSource:''});else choices.delete(game.id);renderGames();});
      append(line,append(node('label'),check,node('span',game.name)));
      if(!game.source || !game.eventSource) line.firstChild.append(node('span','部分来源未配置',{class:'badge'}));
      if(check.checked){const sources=node('div',undefined,{class:'sources'});for(const [key,label,source,alternates] of [['gachaSource','卡池来源',game.source,game.altSources],['eventSource','活动来源',game.eventSource,game.eventAltSources]]){const select=node('select',undefined,{'aria-label':game.name+' '+label});append(select,node('option',source || '未配置',{value:''}),...alternates.map(a=>node('option',a.label,{value:a.value})));select.value=choices.get(game.id)[key];select.addEventListener('change',()=>{choices.get(game.id)[key]=select.value;});sources.append(append(node('label'),node('span',label),select));}line.append(sources);}
      list.append(line);
    }
  }
  function applyView(result){lastView=result;revision=result.revision;applyPreferences(result.preferences);editor.hidden=false;output.hidden=false;createKeyField.hidden=true;connection.open=false;attach.open=false;createOrSave.textContent='保存订阅';feed.value=result.feedURL;
    const local=isLocalSubscription(result),pending=result.sources.every(source=>!source.checkedAt);
    outputHeading.textContent=local?'本机测试链接':'订阅链接';copyFeed.textContent=local?'复制本机测试链接':'复制链接';environment.className=local?'warning':'';
    qr.hidden=local || pending;subscribeHint.hidden=local || pending;refreshHint.hidden=local || pending;qr.replaceChildren();
    if(!local && !pending){const qrCode=subscriptionQR(0,'M');qrCode.addData(result.feedURL.replace(/^https?:/,'webcal:'));qrCode.make();qr.innerHTML=qrCode.createSvgTag({cellSize:4,margin:4,scalable:true});}
    health.replaceChildren(...result.sources.map(s=>node('li',`${s.name}：${s.health}${s.checkedAt?' · '+new Date(s.checkedAt).toLocaleString():''}`)));environment.textContent=environmentText(result)+(!local && pending?' · 首次抓取尚未完成，请稍后读取订阅；完成后才可扫码':'');
  }
  async function save(){const value={name:name.value.trim(),mode:mode.value,kinds:[...(gacha.checked?['gacha']:[]),...(event.checked?['event']:[])],games:[...choices.values()]};
    if(!value.games.length || !value.kinds.length)throw new Error('请至少选择一款游戏和一种日程内容');
    const result=binding?await api('/api/subscriptions/'+binding.id,{method:'PUT',body:JSON.stringify({revision,preferences:value})}):await api('/api/subscriptions',{method:'POST',headers:{'X-Create-Key':createKey.value},body:JSON.stringify(value)});
    if(!binding){binding={v:1,server:normalizeServiceURL(server.value),id:result.id,editToken:result.editToken};await options.saveBinding?.(binding);}
    createKey.value='';applyView(result);status.textContent=`已保存，当前可用日程 ${result.events} 条；${isLocalSubscription(result)?'仅供本机验证，尚不能在 iPhone 订阅':'苹果日历将在下次刷新后更新'}`;
  }
  Promise.resolve(options.loadBinding?.()).then(value=>{if(!alive)return;if(value){binding=parseManagementCode(btoa(JSON.stringify(value)));server.value=binding.server;server.disabled=true;status.textContent='本机已保存管理码，点击读取订阅查看线上设置';}}).catch(error=>{status.textContent='本机管理码读取失败：'+error.message;status.classList.add('error');});
  return ()=>{alive=false;root.replaceChildren();};
}
