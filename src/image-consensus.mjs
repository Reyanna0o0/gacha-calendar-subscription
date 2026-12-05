// OCR is evidence, not a calendar fact. Match the title and complete date range
// in two layout-preserving observations before handing text to the core parser.
const normalize=value=>String(value || '').normalize('NFKC').replace(/\s/g,'').replace(/[：]/g,':').replace(/[－—–～~-](?=(?:20\d{2}年)?\d{1,2}月)/g,'至').replace(/日[·•](?=(?:版本)?(?:更新|维护|开服)后|\d)/g,'日');
const point='(?:(20\\d{2})年)?(\\d{1,2})月(\\d{1,2})日(?:(\\d{1,2}):(\\d{2})(?![:\\d])|((?:版本)?(?:更新|维护|开服)后))';
const range=new RegExp(point+'至'+point);
const relativeRange=new RegExp('((?:\\d+\\.\\d+)?版本更新后|更新后|维护结束后)至'+point);
function rangeMatch(text) {
 const dated=text.match(range);if(dated)return dated;
 const relative=text.match(relativeRange);
 return relative?Object.assign([relative[0],undefined,undefined,undefined,undefined,undefined,relative[1],...relative.slice(2)],{relativeStart:true}):null;
}
const headingSuffix='版本主题活动|版本活动|联动主题活动|联动预热特别活动|特别登录活动|禁闭者专属试炼|材料副本限时掉落提升|限时玩法活动开启|限时活动开启|签到活动开启|周年活动限时开启|星冕限定共鸣开启|限定共鸣开启|限定共鸣复刻开启|新一期开启|赛场更新|暖暖生日活动开启|双倍奖励活动开启|活动开启|限时活动|主题活动|限时契约|限时追踪|联动追踪开启|联动追踪特别福利|联动追踪|限时寻访|限时画廊|周期挑战|常驻风格轮替UP|限时开启|上新';
const headingPattern=new RegExp('^[·•*★⭐◆✦❖:]*[「【\\[]?(.{2,50}?)[」】\\]J|]?('+headingSuffix+')$');
const offer=/礼包|直购|特惠|售卖|充值返利|补给上架/;
const paidDescription=/购买本组付费奖励|优惠组礼限时上架|限时售卖.*礼包/;
const labelOf=text=>text.match(/\d+月[上下]半期/)?.[0] || (/兑换时间|商店.*时间|奖励领取时间/.test(text)?'兑换时间':text.match(/第[一二三四五六七八九十\d]+部分/)?.[0] || (/挑战.*(?:时间|开放)/.test(text)?'活动挑战关卡开放时间':'活动时间'));
const timeLabel=/^(?:(?:活动|商店|兑换|奖励领取|挑战|上架|本期UP|本期轮换)(?:开启|开放|关闭)?时间)[:：]?$/;
const timeFragment=/^(?:(?:(?:活动|商店|兑换|奖励领取|挑战|上架|本期UP|本期轮换)(?:开启|开放|关闭)?时间|第[一二三四五六七八九十\d]+部分)[:：]?)?(?:20\d{2}年)?\d{1,3}(?:月|[:：])/;

function bounds(line) {
  if(!Array.isArray(line.box) || line.box.length!==4 || line.box.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))return null;
  const xs=line.box.map(p=>p[0]),ys=line.box.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  return {...line,left,right,top,bottom,height:bottom-top,center:(top+bottom)/2,text:normalize(line.text)};
}
function samePlace(a,b) {
  const overlap=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));
  return Math.abs(a.center-b.center)<Math.max(a.height,b.height)*0.65 && overlap/Math.max(1,Math.min(a.right-a.left,b.right-b.left))>0.7;
}
function orderedLines(pass) {
  const selected=[];
  const completeHeading=line=>line.confidence>=0.80 && /[「【\[]/.test(line.text) && !!heading(line);
  for(const item of (pass?.lines || []).map(bounds).filter(x=>x&&x.text&&Number.isFinite(x.confidence)&&x.height>0).sort((a,b)=>Number(completeHeading(b))-Number(completeHeading(a))||b.confidence-a.confidence)) {
    if(!selected.some(other=>samePlace(item,other)))selected.push(item);
  }
  selected.sort((a,b)=>a.top-b.top || a.left-b.left);
  // OCR engines may split the label, date and clock into adjacent boxes on one
  // baseline. Join only time fragments, never independent columns of events.
  const baselines=[];
  for(const line of selected){const peers=baselines.find(group=>Math.abs(group[0].center-line.center)<Math.max(group[0].height,line.height)*0.4);if(peers)peers.push(line);else baselines.push([line]);}
  const reflow=[];
  for(const group of baselines){
    group.sort((a,b)=>a.left-b.left);
    if(group.length>1 && group.every(x=>timeLabel.test(x.text)||timeFragment.test(x.text)) && group.some(x=>/\d{1,2}月/.test(x.text)) && group.filter(x=>range.test(x.text)).length<=1 && group.every((x,i)=>!i || x.left-group[i-1].right<=Math.max(x.height,group[i-1].height)*2.5)){
      const dated=group.filter(x=>!timeLabel.test(x.text));
      reflow.push({...group[0],text:group.map(x=>x.text).join(''),right:group.at(-1).right,bottom:Math.max(...group.map(x=>x.bottom)),confidence:Math.min(...dated.map(x=>x.confidence))});
    }else reflow.push(...group);
  }
  selected.splice(0,selected.length,...reflow.sort((a,b)=>a.top-b.top||a.left-b.left));
  const result=[];
  for(let i=0;i<selected.length;i++) {
    let line={...selected[i]};
    // Join a wrapped endpoint, never two columns or the next activity's heading.
    while(/\d{1,2}月\d{1,2}/.test(line.text) && !range.test(line.text) && i+1<selected.length) {
      const next=selected[i+1];
      if(next.top-line.bottom>line.height*1.8 || Math.abs(next.left-line.left)>line.height*2 || !/^(?:\d|日|月|年)/.test(next.text))break;
      line={...line,text:line.text+next.text,bottom:next.bottom,confidence:Math.min(line.confidence,next.confidence)};i++;
    }
    result.push(line);
  }
  return result;
}
function heading(line) {
  const candidate=line.text.replace(/^\d{1,2}(?=[「【\[])/,'').replace(/[，,。“”！!]+$/,'');
  if(candidate==='联动追踪特别福利')return {title:candidate,type:'限时活动',text:`「${candidate}」限时活动`};
  const match=candidate.match(headingPattern);
  if(!match || /[:：。！!]|活动说明/.test(match[1]))return null;
  if(match[2]==='限时开启' && !/[「【\[]/.test(candidate))return null;
  const title=match[1].replace(/^[「【\[]|[」】\]J|]$/g,'').replace(/[.．]/g,'·');
  return {title,type:match[2],text:`「${title}」${match[2]}`};
}
// A section is excluded only when both engines identify its commercial nature.
// An activity's own redemption window is not a standalone shop update.
function excludedSection(line) {
  const text=line.text.replace(/^\d{1,2}(?=[「【\[])/,'');
  if(/^(?:[「【\[].{2,40}[」】\]|])?(?:插画)?商店(?:更新|上新)$/.test(text))return 'shop';
  if(/^(?:[「【\[].{2,40}[」】\]|])?(?:主题礼盒|名片礼盒|头像框礼盒|组合特供|追踪补给|精选福利组合)$/.test(text))return 'offer';
  if(/^[「【\[][^」】\]|]{0,30}装束(?:订购|复刻)[」】\]|]限时开启$/.test(text))return 'offer';
  if(/^限时装束返场$|^.{2,20}特供补给$/.test(text))return 'offer';
  if(/^.{2,16}纪念邮件发放$/.test(text))return 'notice';
  return null;
}

function hintedHeading(first,second,{gameId,titleHints=[]}) {
  if(!first || !second || first.type!==second.type)return null;
  // Official vocabulary can repair one omitted glyph, never substitute a
  // different name or supply a date. A complete OCR reading must match it.
  const missingOne=(short,long)=>long.length===short.length+1 && [...long].some((_,i)=>long.slice(0,i)+long.slice(i+1)===short);
  for(const hint of titleHints) {
    if(hint.gameId!==gameId || !gameId || hint.type!==first.type || !/^https:\/\//.test(hint.source || ''))continue;
    const a=first.title,b=second.title;
    if((a===hint.title&&missingOne(b,a)) || (b===hint.title&&missingOne(a,b)))return {...first,title:hint.title,text:`「${hint.title}」${first.type}`,corroboration:hint.source};
  }
  return null;
}
const potentialHeading=line=> !(!/[「【\[]/.test(line.text) && /限时开启$/.test(line.text)) && (new RegExp('(?:'+headingSuffix+')$').test(line.text) || /^(?:\d{1,2})?[「【\[].{2,65}[」】\]|].{0,25}$/.test(line.text) && !/[。:]/.test(line.text));
function near(a,b) {
  return Math.abs(a.top-b.top)<Math.max(a.height,b.height)*1.3 && Math.abs(a.left-b.left)<Math.max(a.height,b.height)*2;
}
function validRange(match,publishedAt) {
  const date=new Date(publishedAt),year=date.getUTCFullYear(),month=date.getUTCMonth()+1;
  if(!Number.isFinite(year))return false;
  let sy=Number(match[1]) || year,sm=Number(match[2]),sd=Number(match[3]);
  if(!match[1] && sm<month-6)sy++;if(!match[1] && sm>month+6)sy--;
  const em=Number(match[8]),ed=Number(match[9]),ey=Number(match[7]) || (match.relativeStart?year+(em<month-6?1:em>month+6?-1:0):sy+(em<sm?1:0));
  const valid=(y,m,d,h,mi)=>y>=year-1&&y<=year+1&&m>=1&&m<=12&&d>=1&&new Date(Date.UTC(y,m-1,d)).getUTCDate()===d&&Number(h)<24&&Number(mi)<60;
  if(match[12] || (!match.relativeStart&&!valid(sy,sm,sd,match[4] || 0,match[5] || 0)) || !valid(ey,em,ed,match[10],match[11]))return false;
  const start=match.relativeStart?publishedAt:Date.UTC(sy,sm-1,sd,Number(match[4] || 0),Number(match[5] || 0)),end=Date.UTC(ey,em-1,ed,Number(match[10]),Number(match[11]));
  return end>start && end-start<=180*86400000 && Math.abs(end-publishedAt)<370*86400000;
}

export function validateImageText(observation,{publishTime,title='',gameId,titleHints=[]}={}) {
  if(!observation || !Array.isArray(observation.passes) || observation.passes.length!==2 || observation.passes[0]?.engine!=='rapidocr' || observation.passes[1]?.engine!=='apple-vision')return {verified:false,text:'',reason:'missing-independent-observations'};
  const [first,second]=observation.passes.map(orderedLines);
  const refinements=(observation.passes[0].refinements || []).map(bounds).filter(x=>x&&x.confidence>=0.90);
  if(!first.length || !second.length)return {verified:false,text:'',reason:'unreadable-image'};
  const groups=[];let current=null,rejected=0,candidates=0,ignored=0;
  const fallback=String(title).match(/「([^」]{2,45})」/);
  if(fallback && /活动|赛季/.test(title) && !/版本|更新公告|维护公告|布告栏/.test(title))current={title:fallback[1],type:'限时活动',text:`「${fallback[1]}」限时活动`,windows:[],approved:true};
  if(current)groups.push(current);
  for(const line of first) {
    const excluded=excludedSection(line);
    if(excluded && (current?.excluded===excluded || line.confidence>=0.90 && second.some(other=>near(line,other)&&other.confidence>=0.30&&excludedSection(other)===excluded))){current={excluded};continue;}
    let head=heading(line);
    if(head) {
      const other=second.find(other=>near(line,other)&&other.confidence>=0.30&&heading(other));
      const h=other&&heading(other);
      const refined=refinements.find(x=>samePlace(line,x)&&near(line,x)&&heading(x)?.title===h?.title&&heading(x)?.type===h?.type);
      if(refined)head=heading(refined);
      const resolved=hintedHeading(head,h,{gameId,titleHints});
      if(resolved)head=resolved;
      current={...head,top:line.top,windows:[],approved:(refined?.confidence || line.confidence)>=0.90 && !!h && (resolved || h.title===head.title&&h.type===head.type)};
      groups.push(current);continue;
    }
    // Explicit major sections and unrecognized large headings are boundaries.
    // A failed title must not donate its dates to the preceding activity.
    if(potentialHeading(line) || /^(?:活动|契约|挑战|商城上新|优化内容|修复内容|全新内容|全新活动|礼包)$/.test(line.text)) {current=null;continue;}
    if(current && paidDescription.test(line.text) && line.confidence>=0.95 && second.some(other=>near(line,other)&&other.confidence>=0.5&&paidDescription.test(other.text)))current.paidText=line.text;
    const match=rangeMatch(line.text);
    if(current?.excluded){if(match)ignored++;continue;}
    if(!match) {
      if(/(?:活动|兑换|挑战|上架).{0,8}时间.*\d/.test(line.text)){candidates++;rejected++;}
      continue;
    }
    candidates++;
    const kind=labelOf(line.text);
    const lastOtherHeading=second.filter(other=>other.top<line.top && (heading(other)||potentialHeading(other))).at(-1);
    const otherOwner=lastOtherHeading&&heading(lastOtherHeading);
    const ownerAgrees=lastOtherHeading?otherOwner?.title===current?.title || !!hintedHeading(current,otherOwner,{gameId,titleHints}):!!fallback;
    const agrees=line.confidence>=0.94 && validRange(match,publishTime) && second.some(other=>{
      const otherMatch=rangeMatch(other.text);
      const same=otherMatch && match.slice(1).every((value,i)=>/^\d+$/.test(value || '')?Number(value)===Number(otherMatch[i+1]):value===otherMatch[i+1]);
      return near(line,other)&&other.confidence>=0.5&&same&&labelOf(other.text)===kind;
    });
    if(!current?.approved || !agrees || !ownerAgrees){rejected++;continue;}
    if(!current.windows.some(x=>x.text===match[0] && x.kind===kind))current.windows.push({kind,text:match[0]});
  }
  const accepted=groups.filter(g=>g.approved&&g.windows.length);
  // The body contains only individually corroborated sections. Dates omitted in
  // either pass stay out; the core still applies its own strict date parser.
  const text=accepted.map(g=>[g.text,g.paidText,...g.windows.map(w=>w.kind+'：'+w.text)].filter(Boolean).join('\n')).join('\n');
  return {verified:true,text,partial:rejected>0,verification:'ocr-consensus',accepted:accepted.filter(g=>!g.paidText&&!offer.test(g.title)).length,rejected,candidates,ignored,
    corroborations:accepted.filter(g=>g.corroboration).map(g=>({title:g.title,source:g.corroboration}))};
}
