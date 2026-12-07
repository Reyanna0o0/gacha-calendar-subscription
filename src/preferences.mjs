import { createHash } from 'node:crypto';

const fail = message => Object.assign(new Error(message), {status:400});
const modes = ['range','end','milestones'];
const owns = (value,key) => Object.prototype.hasOwnProperty.call(value,key);
export function normalizePreferences(input, games, previous) {
  if (!input || typeof input !== 'object') throw fail('订阅设置无效');
  const name = String(input.name || '').trim();
  if (!name || name.length > 80) throw fail('日历名称需为 1–80 个字符');
  if (!modes.includes(input.mode)) throw fail('日程显示方式无效');
  const subscriptionMode=owns(input,'subscriptionMode')?input.subscriptionMode:previous?.subscriptionMode??'combined';
  const titleStyle=owns(input,'titleStyle')?input.titleStyle:previous?.titleStyle??'auto';
  if(!['combined','per-game','custom'].includes(subscriptionMode))throw fail('订阅拆分方式无效');
  if(!['auto','activity','game'].includes(titleStyle))throw fail('日程标题方式无效');
  const kinds = (value, allowEmpty=false) => {
    if (!Array.isArray(value) || (!allowEmpty && !value.length) || value.some(x=>!['gacha','event'].includes(x))) throw fail('日程内容无效，请选择卡池或活动');
    return [...new Set(value)].sort();
  };
  const defaultKinds = kinds(input.kinds);
  if (!Array.isArray(input.games) || !input.games.length || input.games.length > 63) throw fail('请选择 1–63 个游戏或区服');
  const byID = new Map(games.map(game=>[game.id,game])), seen = new Set();
  let itemCount = 0;
  const ids = value => {
    if (!Array.isArray(value) || value.length>500 || value.some(x=>typeof x!=='string' || !/^[\w-]{1,100}$/.test(x))) throw fail('活动选择无效或数量过多');
    const result=[...new Set(value)];itemCount+=result.length;
    if(itemCount>2000)throw fail('活动选择最多保存 2000 条');
    return result;
  };
  const choices = input.games.map(choice=>{
    const game=byID.get(choice?.id);
    if (!game || seen.has(game.id)) throw fail('游戏不存在或重复');
    seen.add(game.id);
    const gachaSource=choice.gachaSource || '',eventSource=choice.eventSource || '';
    if(typeof gachaSource!=='string' || (gachaSource && !game.altSources.some(x=>x.value===gachaSource)))throw fail(`${game.name}的卡池来源未登记`);
    if(typeof eventSource!=='string' || (eventSource && !game.eventAltSources.some(x=>x.value===eventSource)))throw fail(`${game.name}的活动来源未登记`);
    const profileKey=createHash('sha256').update(JSON.stringify([game.id,gachaSource,eventSource])).digest('hex').slice(0,32);
    const prior=previous?.games.find(x=>x.id===game.id);
    // Older frontends omit these fields. Preserve existing choices on ordinary
    // saves; explicit inheritance/empty lists from the new UI reset them.
    const setting=(key,fallback)=>owns(choice,key)?choice[key]:prior?.[key]??fallback;
    const mode=setting('mode','inherit'), content=setting('kinds',null);
    if(mode!=='inherit' && !modes.includes(mode))throw fail('游戏的日程显示方式无效');
    const sourceChanged=prior && prior.profileKey!==profileKey;
    const selection=owns(choice,'selection')?choice.selection:sourceChanged?'all':prior?.selection??'all';
    if(!['all','selected','recommended'].includes(selection))throw fail('新增活动的选择方式无效');
    const itemSetting=key=>owns(choice,key)?choice[key]:sourceChanged?[]:prior?.[key]??[];
    return {id:game.id,gachaSource,eventSource,profileKey,mode,kinds:content===null?null:kinds(content,true),selection,
      excludedItems:ids(itemSetting('excludedItems')),includedItems:ids(itemSetting('includedItems'))};
  });
  const explicitGroups=owns(input,'groups'),inputGroups=explicitGroups?input.groups:previous?.groups??[];
  if(!Array.isArray(inputGroups)||inputGroups.length>63)throw fail('最多保存 63 个分组');
  const groupIDs=new Set(),groupNames=new Set(),assigned=new Set();
  const groups=inputGroups.map(group=>{
    if(!group||typeof group.id!=='string'||! /^[\w-]{16,64}$/.test(group.id)||groupIDs.has(group.id))throw fail('分组编号无效或重复');
    groupIDs.add(group.id);
    const groupName=typeof group.name==='string'?group.name.trim():'';
    if(!groupName||groupName.length>80)throw fail('分组名称需为 1–80 个字符');
    if(groupNames.has(groupName))throw fail('分组名称不能重复');groupNames.add(groupName);
    if(!Array.isArray(group.gameIds)||group.gameIds.length>63)throw fail('分组游戏无效');
    const gameIds=[];
    for(const id of group.gameIds){
      if(typeof id!=='string')throw fail('分组游戏无效');
      if(!seen.has(id)){if(explicitGroups)throw fail('请先关注分组中的游戏');continue;}
      if(assigned.has(id))throw fail('每款游戏只能属于一个分组');assigned.add(id);gameIds.push(id);
    }
    return {id:group.id,name:groupName,gameIds};
  });
  return {name,mode:input.mode,kinds:defaultKinds,games:choices,subscriptionMode,titleStyle,groups};
}
