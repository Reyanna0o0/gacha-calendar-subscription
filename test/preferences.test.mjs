import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePreferences} from '../src/preferences.mjs';
import {calendarEvents,reconcile,renderCalendar,itemView,DAY} from '../src/calendar.mjs';

const NOW=Date.UTC(2026,11,5,4);
const games=[{id:'one',name:'示例游戏',altSources:[{value:'https://wiki.example/one'}],eventAltSources:[]},{id:'two',name:'游戏二',altSources:[],eventAltSources:[]}];
const base={name:'我的二游日历',mode:'range',kinds:['event','gacha'],games:[{id:'one'},{id:'two'}]};
const row={title:'活动一',startTs:NOW-DAY,endTs:NOW+DAY};
const source={gacha:[{...row,title:'卡池一'}],events:[row]};
const prefs=normalizePreferences(base,games),items=reconcile([],source,games[0],NOW),profiles={[prefs.games[0].profileKey]:{items,checkedAt:NOW}};
const eventID=items.find(i=>i.side==='event').uid,gachaID=items.find(i=>i.side==='gacha').uid;

test('end-only output uses the exact deadline and preserves the milestone end UID',()=>{
  const sub={preferences:{...prefs,mode:'end'}};
  const events=calendarEvents(sub,profiles,NOW);assert.equal(events.length,2);
  assert.ok(events.every(e=>e.startTs===row.endTs&&e.endTs===row.endTs&&e.suffix==='end'));
  const ics=renderCalendar(sub,profiles,NOW);assert.doesNotMatch(ics,/DTEND:/);assert.match(ics,/DTSTART:20261206T040000Z/);assert.match(ics,/· 结束/);
  const both=calendarEvents({preferences:{...prefs,mode:'milestones'}},profiles,NOW);
  assert.deepEqual(events.map(e=>e.uid+'-'+e.suffix).sort(),both.filter(e=>e.suffix==='end').map(e=>e.uid+'-'+e.suffix).sort());
});

test('per-game modes and content override defaults independently',()=>{
  const p=normalizePreferences({...base,mode:'end',kinds:['event'],games:[{id:'one',mode:'range',kinds:['gacha']},{id:'two',mode:'end',kinds:['event']}]},games);
  const more=reconcile([],{events:[{...row,title:'游戏二活动'}],gacha:[]},games[1],NOW);
  const result=calendarEvents({preferences:p},{...profiles,[p.games[1].profileKey]:{items:more}},NOW);
  assert.equal(result.length,2);assert.equal(result.find(e=>e.gameId==='one').suffix,'range');assert.equal(result.find(e=>e.gameId==='two').suffix,'end');
  p.games[0].kinds=[];assert.equal(calendarEvents({preferences:p},profiles,NOW).length,0);
});

test('individual exclusions survive rescheduling and source failures; future items follow selection policy',()=>{
  const choice={...prefs.games[0],excludedItems:[eventID]},sub={preferences:{...prefs,games:[choice]}};
  const changed=reconcile(items,{...source,events:[{...row,endTs:NOW+2*DAY},{...row,title:'新增活动'}]},games[0],NOW+1);
  const updated={[choice.profileKey]:{items:changed,checkedAt:NOW+1}};
  assert.equal(changed.find(e=>e.title===row.title).uid,eventID);
  assert.deepEqual(calendarEvents(sub,updated,NOW).map(e=>e.title).sort(),['卡池一','新增活动'].sort());
  choice.selection='selected';choice.includedItems=[eventID];
  assert.deepEqual(calendarEvents(sub,updated,NOW).map(e=>e.uid),[eventID]);
  const stale=reconcile(changed,{...source,eventFail:{kind:'down'}},games[0],NOW+2);
  assert.equal(calendarEvents(sub,{[choice.profileKey]:{items:stale}},NOW)[0].stale,true);
  const inventory=itemView(choice,updated,NOW);assert.equal(inventory.items.length,3,'inventory includes hidden entries so users can reselect them');
  assert.ok(inventory.items.every(i=>!('identity'in i)&&!('raw'in i)));
});

test('legacy saves preserve detailed choices, explicit resets work, and changing sources resets old item IDs',()=>{
  const p=normalizePreferences({...base,games:[{id:'one',mode:'end',kinds:['gacha'],selection:'selected',includedItems:[gachaID],excludedItems:[]}]},games);
  const legacy=normalizePreferences({...base,games:[{id:'one'}]},games,p);
  assert.deepEqual(legacy.games,p.games);
  const reset=normalizePreferences({...base,games:[{id:'one',mode:'inherit',kinds:null,selection:'all',includedItems:[],excludedItems:[]}]},games,p);
  assert.equal(reset.games[0].mode,'inherit');assert.equal(reset.games[0].includedItems.length,0);
  const sourceChanged=normalizePreferences({...base,games:[{id:'one',gachaSource:'https://wiki.example/one'}]},games,p);
  assert.equal(sourceChanged.games[0].selection,'all');assert.deepEqual(sourceChanged.games[0].includedItems,[]);assert.equal(sourceChanged.games[0].mode,'end');
  for(const bad of [{mode:'bogus'},{kinds:['bad']},{selection:'bad'},{excludedItems:['../private']},{includedItems:null}])assert.throws(()=>normalizePreferences({...base,games:[{id:'one',...bad}]},games),e=>e.status===400);
});
