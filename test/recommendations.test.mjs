import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendActivity} from '../src/recommendations.mjs';
import {normalizePreferences} from '../src/preferences.mjs';
import {reconcile,selectedItem,itemView,calendarEvents,DAY} from '../src/calendar.mjs';
import {activityIncluded,setActivityIncluded,changeActivitySelection,compareCalendarItems,groupCalendarItems} from '../client/subscription-ui.js';

const now=Date.UTC(2026,11,7),game={id:'r1999',name:'重返未来：1999',altSources:[],eventAltSources:[]};
const classify=(title,category='',activityContext='')=>recommendActivity({title,category,activityContext,side:'event'});
// Names/types from official overviews; explanations are deliberately short
// fixtures to test semantics, not a version-specific whitelist.
test('main stories, character stories, minigames and combat rank above optional content',()=>{
  const samples=[
    ['荒野或仙境','活动正篇','story'],['爱丝琳·浮游','角色剧情活动','character'],
    ['无存之地','命名日轶事','character'],['群星征服战','策略布阵团战玩法','minigame'],
    ['和平角斗场','华彩涂装赛','minigame'],['鬃毛邮报','鉴藏者特版','combat'],
    ['下一版本未见过的名称','角色剧情活动','character'],['主角的新旅程','开拓任务','story'],
    ['代号：重燃','主题活动','main'],['群星终将应答','','main','「群星终将应答」联动主题活动'],
    ['三体假说','','minigame','「三体假说」限时趣味玩法'],['进化算法-极限挑战','','combat'],
    ['冬杉叮当','','minigame','「冬杉叮当」限时趣味玩法'],
    ['「剧场版绒绒号：欢闹厨房」','版本活动','main'],['「星际和平盛典：成名之路」','常规活动','gameplay'],
    ['新联动活动','联动活动','gameplay','登录即可领取折扣券。参与玩法后可获得奖励。'],
    ['未知主题','活动正篇','story','可消耗代币兑换商店内的活动奖励。'],
    ['匿面舞宴','','gameplay','收集信函解锁舞会物品与定制功能。'],
    ['代号：重燃','','main','12月10日更新后，「代号：重燃」活动开启，配套卡池「溯影留声」限时开启。']
  ];
  for(const [title,category,kind,context]of samples){const r=classify(title,category,context);assert.equal(r.kind,kind,title);assert.equal(r.recommended,true,title);assert.ok(r.priority<50,title);}
});
test('same version name never makes a signin into a story; explanatory text disambiguates opaque names',()=>{
  const samples=[
    ['荒野或仙境·上篇','签到活动','','login'],['寻找七角雪','活动介绍','活动期间，玩家每日登录即可领取奖励。','login'],
    ['白岸的誓约','活动介绍','活动期间登录即可免费领取司辰仪表。','login'],
    ['双重谐振','活动介绍','挑战成功可获得固定次数的双倍酬劳。','bonus'],
    ['可食用辉光','说明','活动期间可消耗代币兑换商店内的活动奖励。','claim'],
    ['主题剧情 兑换截止','活动正篇','','claim'],['服装返场','主题活动','','shop'],
    ['「位面分裂」第二十七期','','','bonus'],['「重返群星之旅」第十三期','','','login'],
    ['神秘新活动','活动介绍','','unknown'],['蜡泪所栖','新品上架','主题套装将在银行中上架并限时售卖。','shop'],
    ['疑凶追影','','「疑凶追影」禁闭者专属试炼','trial']
  ];
  for(const [title,category,context,kind]of samples){const r=classify(title,category,context);assert.equal(r.kind,kind,title);assert.equal(r.recommended,false,title);assert.ok(r.priority>=60,title);}
  assert.equal(recommendActivity({title:'普通活动',side:'event',groupTitle:'主线剧情·新版本',raw:'签到活动'}).recommended,false,'Do not classify by whole-post or date-only raw text');
});
test('smart selections and manual overrides agree in UI/API/ICS and survive refresh, rescheduling and old-client saves',()=>{
  const p=normalizePreferences({name:'日历',mode:'range',kinds:['event'],games:[{id:game.id,selection:'recommended'}]},[game]);
  const choice=p.games[0],source={events:[{title:'新版本',category:'活动正篇',startTs:now,endTs:now+DAY},{title:'新版本·上篇',category:'签到活动',startTs:now,endTs:now+DAY}]};
  const items=reconcile([],source,game,now),profiles={[choice.profileKey]:{items,checkedAt:now}};
  assert.equal(items[0].category,'活动正篇');
  const inventory=()=>itemView(choice,profiles,now).items;
  const verify=()=>{for(const item of inventory())assert.equal(activityIncluded(choice,item),selectedItem(choice,items.find(i=>i.uid===item.uid),p));};
  verify();assert.equal(calendarEvents({preferences:p},profiles,now).length,1);
  setActivityIncluded(choice,inventory()[0],false);setActivityIncluded(choice,inventory()[1],true);verify();
  assert.deepEqual(calendarEvents({preferences:p},profiles,now).map(i=>i.title),['新版本·上篇']);
  profiles[choice.profileKey].items=reconcile(items,{events:[{...source.events[0],endTs:now+2*DAY},{...source.events[1],category:'活动正篇'},{title:'未来新角色故事',category:'角色剧情活动',activityContext:'角色剧情活动\n限时开放独立故事。',startTs:now+DAY,endTs:now+3*DAY}]},game,now+1);
  const refreshed=profiles[choice.profileKey].items;assert.equal(refreshed[0].uid,items[0].uid);assert.equal(refreshed[2].activityContext,'角色剧情活动\n限时开放独立故事。');
  for(const item of inventory())assert.equal(activityIncluded(choice,item),selectedItem(choice,refreshed.find(i=>i.uid===item.uid),p));
  assert.deepEqual(calendarEvents({preferences:p},profiles,now).map(i=>i.title),['新版本·上篇','未来新角色故事']);
  const legacy=normalizePreferences({name:p.name,mode:p.mode,kinds:p.kinds,games:[{id:game.id}]},[game],p);assert.deepEqual(legacy.games,p.games);
  choice.kinds=[];assert.equal(calendarEvents({preferences:p},profiles,now).length,0);
});
test('switching to recommendations preserves only known manual intent, all/selected modes still work',()=>{
  const items=[{uid:'main',recommendation:{recommended:true}},{uid:'signin',recommendation:{recommended:false}},{uid:'unknown',recommendation:{recommended:false}}];
  const c={selection:'all',includedItems:[],excludedItems:['main']};
  setActivityIncluded(c,items[1],true);changeActivitySelection(c,items,'recommended');
  assert.deepEqual(items.map(i=>activityIncluded(c,i)),[false,true,false]);
  changeActivitySelection(c,items,'all');assert.deepEqual(items.map(i=>activityIncluded(c,i)),[false,true,true]);
  changeActivitySelection(c,items,'selected');assert.deepEqual(c.includedItems,['signin','unknown']);
  setActivityIncluded(c,items[0],true);assert.ok(!c.excludedItems.includes('main'));
  changeActivitySelection(c,items,'recommended');assert.deepEqual(items.map(i=>activityIncluded(c,i)),[true,true,true]);
  const old={selection:'selected',includedItems:['main'],excludedItems:['main']};changeActivitySelection(old,items,'recommended');assert.equal(activityIncluded(old,items[0]),true);
});
test('priority sorting retains version groups, puts ended content last and offers deadline sorting',()=>{
  const make=(uid,priority,endTs=now+DAY,startTs=now-DAY)=>({uid,startTs,endTs,recommendation:{priority}});
  const items=[make('gift',80,now+1000),make('combat',40),make('story',10),make('ended-story',10,now-1000)];
  assert.deepEqual([...items].sort((a,b)=>compareCalendarItems(a,b,'importance',now)).map(i=>i.uid),['story','combat','gift','ended-story']);
  assert.deepEqual([...items].sort((a,b)=>compareCalendarItems(a,b,'end',now)).map(i=>i.uid),['ended-story','gift','combat','story']);
  const grouped=groupCalendarItems([{...items[0],group:{key:'gift',title:'礼物'}},{...items[2],group:{key:'version',title:'当前版本'}},{...make('future',10,now+3*DAY,now+DAY),group:{key:'future',title:'下个版本'}}],{now});
  assert.deepEqual(grouped.map(g=>g.key),['version','gift','future']);
});
