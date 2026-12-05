export function sourceHealth(record,game,choice,diagnostics=[]) {
  const sides={},issues=[];
  for(const [side,key,label] of [['gacha','gacha','卡池'],['event','events','活动']]) {
    const configured=!!(choice[side+'Source'] || game[side==='gacha'?'source':'eventSource']);
    const fail=record[side+'Fail'],count=record[key]?.length || 0;
    const state=!configured?'unconfigured':fail?.kind==='down'?'down':fail?.kind==='nomatch'?'nomatch':count?'ok':'empty';
    sides[side]={state,count,stale:!!record[side+'Stale'],reason:fail?.reason || ''};
    if(state==='unconfigured')issues.push(label+'未配置');
    else if(state==='down')issues.push(label+'抓取失败'+(fail.reason?'：'+fail.reason:''));
    else if(state==='nomatch'||state==='empty')issues.push(label+'未匹配到有效日程');
  }
  if(diagnostics.some(x=>['image-text-unverified','image-text-partial'].includes(x.code)))issues.push('部分图片信息不明确，已跳过');
  if(diagnostics.some(x=>['image-text-unavailable','image-text-failed'].includes(x.code)))issues.push('部分图片识别失败');
  if(diagnostics.some(x=>x.code==='image-text-budget'))issues.push('公告配图超过本轮识别上限');
  if(diagnostics.some(x=>x.code==='announcement-no-absolute-window'))issues.push('公告尚未包含明确排期');
  if(diagnostics.some(x=>x.code==='announcement-end-unconfirmed'))issues.push('部分活动尚未公布截止时刻');
  if(diagnostics.some(x=>String(x.code).startsWith('taptap-') || x.code==='announcement-detail-failed'))issues.push('部分公告读取失败');
  return {health:issues.join('；') || '已更新',sides,issues};
}
