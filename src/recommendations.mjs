// Presentation policy, deliberately separate from source parsing and dates.
// Context must describe this activity only, not the whole version announcement.
const result=(kind,label,priority,recommended,reason)=>({kind,label,priority,recommended,reason});
const clean=value=>String(value||'').normalize('NFKC').replace(/[「」『』【】“”]/g,'').trim();

export function recommendActivity(item) {
  const title=clean(item.title),category=clean(item.category),context=clean(item.activityContext);
  const heading=category+' '+context.split('\n')[0];
  const own=title+' '+category+' '+context;
  if(item.side==='gacha')return result('gacha','卡池',55,true,'按你选择的卡池内容加入');
  if(item.identity?.startsWith('event|claim|')||/兑换截止|领取截止/.test(title))return result('claim','兑换提醒',65,false,'兑换与活动分别选择');
  if(/offer|礼包|付费|直购|特惠|售卖|补给上架|累计充值/.test(title+' '+heading)||/装束|服装返场|全景返场|衣着风尚|主题荒原|荒原主题|吼吼点唱机|缱绻假日|常驻风格轮替/.test(title+' '+category))return result('shop','装扮与付费',95,false,'装扮、售卖或付费内容按需选择');
  if(/签到|登录活动|登陆活动|登录奖励|登录福利|回归活动|回归奖励|回归福利/.test(title+' '+heading))return result('login','签到与福利',80,false,'签到、登录和回归福利按需选择');
  if(/掉落[率量]?(?:翻倍|提升|加倍)|双倍(?:掉落|奖励|酬劳|产出)|限时双倍/.test(title+' '+heading)||/位面分裂|花藏繁生|异器盈界|双重谐振|锈河汛警/.test(title))return result('bonus','资源加成',85,false,'双倍掉落和资源加成按需选择');
  if(/角色剧情|个人剧情|角色故事|命名日轶事|轶事|逸事|同行任务|传说任务|邀约事件|专属剧情|审查剧情/.test(title+' '+heading))return result('character','角色故事',20,true,'角色个人剧情、轶事或同行任务');
  if(/活动正篇|版本活动剧情|版本剧情|主线剧情|主线故事|主线篇章|开拓任务|开拓续闻/.test(title+' '+heading))return result('story','版本剧情',10,true,'版本剧情或活动正篇');
  if(/主题活动|大型活动|版本主[题推]活动|联动主题活动|限时剧情活动|活动开启[，,][^。\n]{0,12}配套卡池/.test(title+' '+heading)||category==='版本活动')return result('main','主题活动',15,true,'来源明确的版本或主题活动');
  if(/角色试用|角色试炼|禁闭者专属试炼|锋芒崭露/.test(title+' '+heading))return result('trial','角色试用',75,false,'角色试用与剧情分开选择');
  // Some combined events include a login gift or shop alongside real gameplay.
  // A description of that gift must not suppress the entire playable event.
  const playable=/小游戏|趣味玩法|活动玩法|活动剧情和玩法|参与玩法|解谜|完成关卡|战斗挑战|挑战关卡|策略布阵|华彩涂装赛/.test(own);
  if(!playable) {
    if(/限时售卖|限时贩售|付费解锁|购买\d+元/.test(context))return result('shop','装扮与付费',95,false,'装扮、售卖或付费内容按需选择');
    if(/(?:登录|登陆)(?:游戏)?(?:即可|就可|即能)|累计签到|回归玩家/.test(context))return result('login','签到与福利',80,false,'签到、登录和回归福利按需选择');
    if(/掉落[率量]?(?:翻倍|提升|加倍)|双倍(?:掉落|奖励|酬劳|产出)|限时双倍/.test(context))return result('bonus','资源加成',85,false,'双倍掉落和资源加成按需选择');
    if(/^(?:商店|兑换商店|活动商店)$/.test(category)||/兑换商店内的活动奖励|消耗[^。\n]{0,45}兑换(?:商店内|活动商店)/.test(context))return result('claim','兑换提醒',65,false,'兑换与活动分别选择');
  }
  if(/小游戏|趣味玩法|限时趣味|策略布阵|华彩涂装赛|解谜玩法|经营玩法|模拟经营|音游|音律|音乐节奏/.test(own))return result('minigame','趣味玩法',30,true,'小游戏、解谜、经营等玩法');
  if(/鬃毛邮报|UTTU|焦点闪回|破碎防线|数据间隙|虚构叙事|混沌回忆|末日幻影/.test(title+' '+category)||/周期挑战|战斗活动|战斗挑战|限时挑战|极限挑战|挑战玩法|挑战关卡|对战|赛季|战斗玩法/.test(own))return result('combat','战斗挑战',40,true,'战斗挑战或周期玩法');
  if(/剧情活动|故事活动/.test(title+' '+heading))return result('story','剧情活动',18,true,'公告明确的剧情活动');
  if(/活动复刻|复刻活动|主题活动复刻/.test(title+' '+heading))return result('rerun','复刻活动',45,true,'重新开放的活动内容');
  if(category==='常规活动'||playable||/限时趣味|活动玩法|限时玩法|玩法活动|参与玩法|完成关卡|挑战敌人|解谜|通关活动|收集[^。\n]{0,30}解锁[^。\n]{0,30}(?:定制|剧情)/.test(own))return result('gameplay','玩法活动',35,true,'来源明确的活动玩法');
  if(/版本签到|特别福利|好礼|礼赠|登录|签到|重返群星之旅/.test(title))return result('login','签到与福利',80,false,'签到、登录和回归福利按需选择');
  if(/任务奖励|完成[^。\n]{0,30}任务|吼吼狂欢夜/.test(own))return result('task','附加任务',70,false,'附加任务奖励按需选择');
  return result('unknown','待选择',60,false,'类型信息不足，保留供你选择');
}
